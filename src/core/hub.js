'use strict';
// Brings the parts together: pads that come and go, their signals, the configuration, LEDs, and what the page shows.
// Everything outside (files, Windows, MIDI, windows) is reached through `io`, so all of it runs in tests.
const model = require('./model');
const layouts = require('./layouts');
const { COLORS } = require('./launchpad');
const { PLACEHOLDERS } = require('./actions');
const { decodeMidi, reachesOthers } = require('./codes');
const { Engine } = require('./engine');
const { Leds } = require('./leds');
const { Session } = require('./session');

// what the page may change, and whether "undo" takes it back
const CHANGES = {
  addDevice: true, updateDevice: true, removeDevice: true, unbind: true, setKey: true, patchKey: true, swapKeys: true, setColor: true,
  addProfile: true, renameProfile: true, removeProfile: true, switchProfile: false, setSettings: false,
};
const LED_CHANGES = ['setKey', 'patchKey', 'swapKeys', 'setColor', 'switchProfile', 'unbind', 'addProfile', 'removeProfile', 'updateDevice'];

class Hub {
  /**
   * @param {object} io
   * @param {object} io.config              the loaded configuration
   * @param {(config)=>void} io.save
   * @param {(key, vars)=>Promise} io.run   runs a command (actions.js)
   * @param {(port, messages)=>void} io.midi
   * @param {(keys:string[])=>void} io.listen      HID pads to read
   * @param {(on:boolean)=>void} io.discover       look at all HID devices
   * @param {(name, data)=>void} io.publish        to the page
   */
  constructor(io) {
    this.io = io;
    this.session = new Session(io.config, io.save);
    const config = () => this.session.config;
    this.present = [];          // everything plugged in: {key, kind, name, vid, pid, container} / {key, kind, name, port}
    this.hid = [];
    this.ports = [];
    this.idOf = new Map();      // key of a plugged in device -> id in the configuration
    this.discovering = false;
    this.leds = new Leds({ config, send: (id, messages) => { const d = model.device(config(), id); if (d) io.midi(d.port, messages); }, later: io.later });
    this.engine = new Engine({ config, run: io.run, now: io.now, clock: io.clock, wait: io.wait, bind: (id, tile, code, text) => this.learned(id, tile, code, text) });
    this.engine.on('input', (e) => io.publish('input', e));
    this.engine.on('pick', (e) => io.publish('pick', e));
    this.engine.on('learn', (e) => io.publish('learn', e));
    this.engine.on('state', (e) => { this.leds.state(e); io.publish('state', e); });
    this.engine.on('profile', ({ id, tile, name }) => {
      try { this.change('switchProfile', [name]); this.engine.say(id, tile, 'ok', { profile: name }); } catch (error) { this.engine.say(id, tile, 'failed', { error: error.message, values: error.values }); }
    });
  }

  get config() { return this.session.config; }

  // ---- pads come and go ----
  hidDevices(list) { this.hid = list; this.assign(); }
  midiPorts(list) { this.ports = list.map((p) => ({ key: `port:${p.name}`, kind: 'midi', name: p.name, port: p.name })); this.prepare('midi', () => this.assign()); }
  /** Pads that stay plugged in get their lights again: after standby or with another layout they have forgotten them. */
  prepare(kind, change) {
    const before = new Set(this.leds.online);
    change();
    for (const id of before) if (this.leds.online.has(id) && (!kind || model.device(this.config, id).kind === kind)) this.leds.connected(id);
  }

  assign() {
    this.present = [...this.hid, ...this.ports];
    const held = this.idOf;
    const before = new Set(held.values());
    const now = new Map();
    const taken = new Set();
    const moved = [];
    const claim = (d, found) => { now.set(d.key, found.id); taken.add(found.id); };
    // a pad in its own socket first, so that a second one of the same kind cannot take its place
    for (const d of this.hid) { const own = this.config.devices.find((c) => c.kind === 'hid' && c.vid === d.vid && c.pid === d.pid && c.container && c.container === d.container); if (own) claim(d, own); }
    // then the one that is in use already; another one only when there is no doubt which pad it is
    for (const d of this.hid) { const mine = !now.has(d.key) && model.device(this.config, held.get(d.key)); if (mine && !taken.has(mine.id)) claim(d, mine); }
    const open = this.present.filter((d) => !now.has(d.key));
    for (const d of open) {
      if (d.kind === 'hid' && open.filter((x) => x.kind === 'hid' && x.vid === d.vid && x.pid === d.pid).length > 1) continue;
      const found = model.match(this.config, d, taken);
      if (!found || taken.has(found.id)) continue;
      claim(d, found);
      // its own socket is remembered only once: a pad that stands in for it must not keep the place
      if (d.kind === 'hid' && !found.container && d.container) moved.push([found.id, d.container]);
    }
    this.idOf = now;
    for (const [id, container] of moved) {
      // only remembers the socket for next time: a full disk must not stop the keys
      try { this.session.change('updateDevice', [id, { container }], false); } catch { /* tried again at the next plug */ }
    }
    this.io.listen(this.hid.filter((d) => now.has(d.key)).map((d) => d.key));
    const online = new Set(now.values());
    for (const id of before) if (!online.has(id)) { this.leds.offline(id); this.engine.offline(id); }
    for (const id of online) if (!before.has(id)) this.leds.connected(id);
    this.publish();
  }

  discover(on) { this.discovering = Boolean(on); if (on) this.engine.calm(); this.io.discover(this.discovering); this.publish(); }

  // ---- signals ----
  hidInput({ key, event }) { const id = this.idOf.get(key); if (id) this.known(id, key, event); }
  /** While a new pad is being looked for, a known one fires nothing: the user only tries out keys. */
  known(id, key, event) {
    if (!this.discovering || this.engine.learning) { this.engine.input(id, event); return; }
    if (event.phase === 'value') this.engine.rises(id, event); // a button that is let go now must work at the next press
    if (event.phase === 'down' || event.value) this.io.publish('found', { key, id });
  }
  found({ key }) { if (this.discovering && !this.idOf.has(key)) this.io.publish('found', { key }); }
  midiInput(port, bytes) {
    const event = decodeMidi(bytes);
    if (!event) return;
    const key = `port:${port}`;
    const id = this.idOf.get(key);
    if (id) this.known(id, key, event);
    else if (event.phase !== 'up') this.found({ key });
  }
  /** Is this typing meant for a key of ours? Then the page must not get it as well. */
  swallows(key, events) {
    const id = this.idOf.get(key);
    if (!id) return false;
    const l = this.engine.learning;
    if (l && l.id === id) return true;
    const dev = model.device(this.config, id);
    return events.some((e) => model.bindingOf(dev, e.code));
  }

  // ---- changes ----
  bind(id, tile, code, text) {
    const before = this.session.change('bind', [id, tile, code, text]);
    this.leds.refresh(id);
    this.publish();
    this.io.publish('learned', { id, tile, before });
  }
  learned(id, tile, code, text) {
    try { this.bind(id, tile, code, text); } catch (error) {
      this.engine.stopLearning();
      this.io.publish('notice', { text: 'The key could not be saved: {error}', values: { error: error.message }, bad: true });
    }
  }

  change(name, args = []) {
    if (!Object.hasOwn(CHANGES, name) || !Array.isArray(args)) throw new model.ModelError('Not allowed');
    let result;
    if (name === 'addDevice') {
      const found = this.present.find((d) => d.key === args[0]);
      if (!found) throw new model.ModelError('The pad was unplugged');
      if (this.idOf.has(found.key)) throw new model.ModelError('This pad is already in the list');
      result = this.session.change(name, [found, args[1]]);
    } else result = this.session.change(name, args, CHANGES[name]);
    this.changed(name);
    return result;
  }
  /** A pad that is plugged in is one of the known ones (moved to another socket, two of the same kind). */
  replug(key, id) {
    const found = this.present.find((d) => d.key === key);
    const dev = model.device(this.config, id);
    if (!found || !dev || dev.kind !== 'hid' || found.vid !== dev.vid || found.pid !== dev.pid) throw new model.ModelError('The pad was unplugged');
    if (found.container) this.session.change('updateDevice', [id, { container: found.container }], false);
    this.idOf.set(key, id);
    this.assign();
  }
  changed(name) {
    if (name === 'switchProfile' || name === 'addProfile' || name === 'removeProfile') this.engine.calm();
    if (name === 'addDevice' || name === 'removeDevice') this.assign();
    else {
      if (name === 'updateDevice') this.prepare(null, () => {});
      else if (LED_CHANGES.includes(name)) this.leds.refreshAll();
      this.publish();
    }
  }
  undo() {
    const done = this.session.undo();
    if (done) this.replaced();
    return done;
  }
  /** Much may be different now: nothing stays armed, pads are looked up again, lights follow. */
  replaced() { this.engine.calm(); this.assign(); this.leds.refreshAll(); }
  exportProfile(name) { return model.exportProfile(this.config, name); }
  importProfile(doc) { const name = this.session.change('importProfile', [doc]); this.replaced(); return name; }
  /** Takes over a whole configuration (backup). */
  restore(doc) { model.checkBackup(doc); this.session.replace({ ...model.load(doc), settings: this.config.settings }); this.replaced(); }

  setMode(mode) { this.engine.setMode(mode); this.publish(); }
  setPaused(on) { this.engine.setPaused(on); this.publish(); }

  // ---- what the page shows ----
  snapshot() {
    const online = new Set(this.idOf.values());
    const c = this.config;
    return {
      devices: c.devices.map((d) => ({ ...d, online: online.has(d.id), loud: loudKeys(d), layout: plain(layouts.layoutOf(d)) })),
      profiles: c.profiles.map((p) => p.name), activeProfile: c.activeProfile, keys: model.activeProfile(c).keys,
      settings: c.settings, mode: this.engine.mode, paused: this.engine.paused, canUndo: this.session.past.length > 0,
      present: this.present.map((d) => ({ key: d.key, kind: d.kind, name: d.name, vid: d.vid, pid: d.pid, keyboard: Boolean(d.keyboard), id: this.idOf.get(d.key) || null, suggestion: layouts.suggest(d),
        twins: d.kind === 'hid' && !this.idOf.has(d.key) ? c.devices.filter((x) => x.vid === d.vid && x.pid === d.pid && x.kind === 'hid' && !online.has(x.id)).map((x) => x.id) : [] })),
      midiAll: this.discovering,
      midi: this.discovering || c.devices.some((d) => d.kind === 'midi'),
    };
  }
  publish() { this.io.publish('snapshot', this.snapshot()); }

  /** Things that never change while the program runs. */
  static facts() {
    return { layouts: layouts.LAYOUTS.map(plain), colors: Object.fromEntries(Object.entries(COLORS).map(([n, c]) => [n, c[0]])), placeholders: PLACEHOLDERS, limits: model.LIMITS, guards: model.GUARDS,
      size: { cols: layouts.MAX_COLS, rows: layouts.MAX_ROWS, knobs: layouts.MAX_KNOBS } };
  }
}

/** Learned keys that the program in front gets as well: {tile, text}. */
const loudKeys = (d) => Object.entries(d.bindings).filter(([code]) => reachesOthers(code) && model.bindingOf(d, code)).map(([, b]) => ({ tile: b.tile, text: b.text }));
const plain = ({ id, name, cols, rows, tiles, lcd, midi, leds, setup, hint }) => ({ id, name, cols, rows, tiles, lcd: lcd || null, midi: Boolean(midi), leds: Boolean(leds), setup: setup || null, hint: hint || null });

module.exports = { Hub };
