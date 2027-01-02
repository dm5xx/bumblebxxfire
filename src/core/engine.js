'use strict';
// From a key press to its command. Gets decoded events (codes.js), knows what is being learned, what may fire and what
// is running, and tells the rest of the program about it. No I/O: the call itself (`run`) and the clock are given to it.
//
// Events: 'input' every signal of a pad; 'state' {id, tile, state, ...} what a key is doing; 'pick' a real key chose its tile
// (edit mode); 'learn' progress of learning; 'profile' a key wants another profile.
const { EventEmitter } = require('node:events');
const model = require('./model');
const layouts = require('./layouts');

const CONFIRM_MS = 3000;
const CONFIRM_PAUSE_MS = 600; // a double click or a knob that goes on turning must not confirm
const BOUNCE_MS = 100;       // a worn switch closes twice within a few ms
const RELEASE_MS = 30;       // ... and once more while it is let go
const VALUE_GAP_MS = 50;     // a turned controller sends hundreds of values: only the newest one goes out
const QUIET_MS = 250;        // learning: what a pad sends right after a key still belongs to that press (macros, two collections)
const PER_KEY = 4;           // calls of one key at the same time; more are refused, never queued: a late switch command is dangerous
const TOTAL = 32;

class Engine extends EventEmitter {
  /**
   * @param {{config:()=>object, run:(key, vars)=>Promise<object>, bind:(id, tile, code, text)=>void, now?:Function, clock?:Function, wait?:(ms)=>Promise}} io
   *        now: date and time; clock: milliseconds that only ever go forward, whatever happens to the date
   */
  constructor({ config, run, bind, now = Date.now, clock = () => performance.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    super();
    Object.assign(this, { config, run, bind, now, clock, wait });
    this.mode = 'live';
    this.paused = false;
    this.learning = null;
    this.running = new Map();
    this.total = 0;
    this.lastFire = new Map();
    this.armed = new Map();
    this.released = new Map(); // when a key was let go
    this.values = new Map();   // controllers: last value per pad and code
    this.streams = new Map();  // keys with trigger "value": newest value that waits
    this.counts = new Map();
  }

  setMode(mode) {
    this.mode = mode === 'edit' ? 'edit' : 'live';
    if (this.mode === 'live') this.stopLearning();
    this.calm();
  }
  setPaused(on) { this.paused = Boolean(on); this.calm(); }
  /** Forgets everything that would still fire later. */
  calm() {
    for (const k of this.armed.keys()) this.say(...split(k), 'idle');
    this.armed.clear();
    this.streams.clear();
  }

  /** Learns the keys of `tiles` one after the other. */
  startLearning(id, tiles) {
    const dev = model.device(this.config(), id);
    const known = dev ? new Set(layouts.layoutOf(dev).tiles.map((t) => t.id)) : new Set();
    const list = (tiles || []).filter((t) => known.has(t));
    if (!list.length) return;
    this.learning = { id, tiles: list, at: 0, codes: new Set(), heard: [], quiet: -Infinity };
    this.tellLearning();
  }
  skipLearning() { if (this.learning) this.nextToLearn(); }
  stopLearning() { if (this.learning) { this.learning = null; this.emit('learn', null); } }
  nextToLearn() { if (++this.learning.at >= this.learning.tiles.length) this.stopLearning(); else this.tellLearning(); }
  tellLearning(extra = {}) { const l = this.learning; this.emit('learn', { id: l.id, tile: l.tiles[l.at], at: l.at, of: l.tiles.length, heard: [...l.heard], ...extra }); }

  offline(id) { if (this.learning && this.learning.id === id) this.stopLearning(); for (const k of this.values.keys()) if (k.startsWith(`${id}|`)) this.values.delete(k); }

  /** One decoded signal {code, phase, text, value} of a pad. */
  input(id, event) {
    const dev = model.device(this.config(), id);
    if (!dev) return;
    const exact = event.phase === 'value' ? model.bindingOf(dev, `${event.code}=${event.value}`) : null;
    const bound = exact || model.bindingOf(dev, event.code);
    this.emit('input', { id, ...event, tile: bound ? bound.tile : null });
    const rising = event.phase === 'down' || (event.phase === 'value' && this.rises(id, event));
    if (this.learning) { if (this.learning.id === id) this.learn(dev, event); return; }
    if (!bound) return;
    if (this.mode === 'edit') { if (rising || exact) this.emit('pick', { id, tile: bound.tile }); return; }
    const k = `${id}|${bound.tile}`;
    if (event.phase === 'up') { this.released.set(k, this.clock()); return; }
    if (event.phase === 'down' && !turns(bound.tile) && this.clock() - (this.released.get(k) ?? -Infinity) < RELEASE_MS) return;
    const key = model.keyOf(this.config(), id, bound.tile);
    if (event.phase === 'value' && !exact && key && key.url && key.trigger === 'value') this.stream(id, bound.tile, event.value);
    else if (rising || exact) this.fire(id, bound.tile, { value: event.value });
  }

  /** A button that sends controllers: 127 pressed, 0 released. */
  rises(id, event) {
    const k = `${id}|${event.code}`;
    const before = this.values.get(k) || 0;
    this.values.set(k, event.value);
    return before === 0 && event.value > 0;
  }

  learn(dev, event) {
    const l = this.learning;
    const at = this.clock();
    if (at < l.quiet) { l.quiet = at + QUIET_MS; return; }
    if (event.phase === 'up' || (event.phase === 'value' && !event.value)) return;
    const tile = l.tiles[l.at];
    const { part } = layouts.layoutOf(dev).tiles.find((t) => t.id === tile) || {};
    const turned = event.phase === 'value' && (part === 'left' || part === 'right'); // an endless knob tells the direction by the value
    const code = turned ? `${event.code}=${event.value}` : event.code;
    const turnedOn = [...l.codes].some((c) => c.startsWith(`${code}=`)); // the knob goes on turning, it was not pushed
    if (l.codes.has(code) || turnedOn) { this.tellLearning({ twice: true }); return; } // the key before, still held or pressed again
    l.codes.add(code);
    l.heard.push(tile);
    l.quiet = at + QUIET_MS;
    this.bind(l.id, tile, code, event.text);
    if (this.learning === l) this.nextToLearn();
  }

  guardOf(id, tile, key) {
    if (key.guard !== undefined) return key.guard;
    return turns(tile) ? 0 : BOUNCE_MS;
  }

  /** Fires a key. The promise ends when the call has ended; it never rejects. */
  async fire(id, tile, { value } = {}) {
    const key = model.keyOf(this.config(), id, tile);
    const k = `${id}|${tile}`;
    if (this.paused) return this.say(id, tile, 'paused', { label: (key || {}).label });
    if (!key || (key.mode === 'profile' ? !key.profile : !key.url)) return this.say(id, tile, 'empty');
    const at = this.clock();
    const armed = key.confirm && this.armed.get(k);
    if (armed && at <= armed.until && at < armed.ready) { armed.ready = at + CONFIRM_PAUSE_MS; return this.say(id, tile, 'guarded'); }
    if (at - (this.lastFire.get(k) ?? -Infinity) < this.guardOf(id, tile, key)) {
      if (armed) armed.ready = at + CONFIRM_PAUSE_MS;
      return this.say(id, tile, 'guarded');
    }
    this.lastFire.set(k, at);
    if (key.confirm) {
      if (!armed || armed.until < at) {
        const mine = { until: at + CONFIRM_MS, ready: at + CONFIRM_PAUSE_MS };
        this.armed.set(k, mine);
        this.say(id, tile, 'armed', { label: key.label });
        await this.wait(CONFIRM_MS);
        if (this.armed.get(k) === mine) { this.armed.delete(k); this.say(id, tile, 'idle'); }
        return undefined;
      }
      this.armed.delete(k);
    }
    if (key.mode === 'profile') { this.emit('profile', { id, tile, name: key.profile }); return undefined; }
    return this.call(id, tile, key, value);
  }

  async call(id, tile, key, value) {
    const k = `${id}|${tile}`;
    if ((this.running.get(k) || 0) >= PER_KEY || this.total >= TOTAL) return this.say(id, tile, 'busy');
    this.running.set(k, (this.running.get(k) || 0) + 1);
    this.total++;
    const profile = this.config().activeProfile;
    const count = (this.counts.get(k) || 0) + 1;
    this.counts.set(k, count);
    this.say(id, tile, 'running', { count, of: profile });
    let result;
    try {
      result = await this.run(key, {
        key: tile, device: (model.device(this.config(), id) || {}).name, profile, label: key.label, time: new Date(this.now()).toISOString(), count,
        value: value ?? 127, percent: Math.round(((value ?? 127) * 100) / 127),
      });
    } catch (error) {
      result = { ok: false, url: '', status: 0, error: String(error && error.message), ms: 0 };
    }
    this.total--;
    const left = this.running.get(k) - 1;
    if (left) this.running.set(k, left); else this.running.delete(k);
    return this.say(id, tile, result.ok ? 'ok' : 'failed', { ...result, count, label: key.label, left, of: profile });
  }

  /** Controller that is being turned: one call at a time, and after it the newest value. */
  async stream(id, tile, value) {
    if (this.paused) { this.say(id, tile, 'paused'); return; }
    const k = `${id}|${tile}`;
    const waiting = this.streams.get(k);
    if (waiting) { waiting.next = value; return; }
    const s = { next: value };
    this.streams.set(k, s);
    while (s.next !== undefined && this.streams.get(k) === s) {
      const v = s.next;
      s.next = undefined;
      const key = model.keyOf(this.config(), id, tile);
      if (!key || !key.url || key.mode) break;
      await this.call(id, tile, key, v);
      await this.wait(VALUE_GAP_MS);
    }
    if (this.streams.get(k) === s) this.streams.delete(k);
  }

  say(id, tile, state, more = {}) {
    const event = { id, tile, state, ...more };
    this.emit('state', event);
    return event;
  }
}

/** Turning a knob sends many signals, all of them are meant. */
const turns = (tile) => /^n\d[lr]$/.test(tile);
const split = (k) => { const i = k.lastIndexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };

module.exports = { Engine, CONFIRM_MS, PER_KEY };
