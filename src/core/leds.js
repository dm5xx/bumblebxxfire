'use strict';
// Lights of pads with LEDs: the colour of the key at rest, its push colour while the command runs, red for a moment when it failed.
const model = require('./model');
const layouts = require('./layouts');
const launchpad = require('./launchpad');

const FLASH_MS = 700;

class Leds {
  /** @param {{config:()=>object, send:(id:string, messages:number[][])=>void, later?:Function}} io */
  constructor({ config, send, later = setTimeout }) {
    Object.assign(this, { config, send, later });
    this.online = new Set();
    this.turn = new Map();
  }
  lit(id) { const d = model.device(this.config(), id); return d && this.online.has(id) ? { dev: d, model: layouts.layoutOf(d).leds } : {}; }

  connected(id) {
    this.online.add(id);
    const { model: m } = this.lit(id);
    if (m) this.send(id, launchpad.open(m));
    this.refresh(id);
  }
  offline(id) { this.online.delete(id); }
  /** Gives the pads back to their own programs. */
  close() {
    for (const id of this.online) { const { model: m } = this.lit(id); if (m) this.send(id, launchpad.close(m)); }
    this.online.clear();
  }

  refresh(id) {
    const { dev, model: m } = this.lit(id);
    if (!m) return;
    const messages = layouts.layoutOf(dev).tiles.map((t) => launchpad.led(m, model.codeOf(dev, t.id), (model.keyOf(this.config(), id, t.id) || {}).color));
    this.send(id, messages.filter(Boolean));
  }
  refreshAll() { for (const id of this.online) this.refresh(id); }

  show(id, tile, color) {
    const { dev, model: m } = this.lit(id);
    const message = m && launchpad.led(m, model.codeOf(dev, tile), color);
    if (message) this.send(id, [message]);
  }

  /** A 'state' event of the engine. */
  state({ id, tile, state }) {
    const key = model.keyOf(this.config(), id, tile) || {};
    const colors = { running: key.pushColor || 'white', failed: 'red', armed: 'orange', ok: key.pushColor || 'white', idle: key.color };
    if (!(state in colors)) return;
    this.show(id, tile, colors[state]);
    const k = `${id}|${tile}`;
    const turn = (this.turn.get(k) || 0) + 1; // a newer light wins over the end of an older one
    this.turn.set(k, turn);
    if (state !== 'ok' && state !== 'failed') return;
    this.later(() => { if (this.turn.get(k) === turn) this.show(id, tile, (model.keyOf(this.config(), id, tile) || {}).color); }, state === 'ok' ? 250 : FLASH_MS);
  }
}

module.exports = { Leds };
