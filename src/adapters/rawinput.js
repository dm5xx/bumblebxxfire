'use strict';
// Windows Raw Input: reads every HID device beside Windows itself. Windows opens keyboards exclusively, so WebHID and
// node-hid never get the keys of a macro pad ("top-level collections opened by Windows for system use"); Raw Input does,
// names the device each key came from, works in the background and does not lock other programs out.
//
// Only devices the user added are read. Others are looked at while the "add a pad" window is open (discover), and then
// only the device is reported, not the key.
const { EventEmitter } = require('node:events');
const { KeyboardDecoder, HidDecoder } = require('../core/codes');

const WM_INPUT = 0x00ff;
const WM_DEVICECHANGE = 0x0219;
const RID_INPUT = 0x10000003;
const RIDEV_REMOVE = 0x1;
const RIDEV_INPUTSINK = 0x100;
const TYPE_KEYBOARD = 1;
const TYPE_HID = 2;
const KEYBOARD = 0x00010006;      // usage page 1, usage 6
// no pads: no usage at all; mouse, pointer, system control; touch and pen; sensors
const notAPad = (page, usage) => !page || (page === 1 && [1, 2, 0x80].includes(usage)) || page === 0x0d || page === 0x20;

const WALKS = /^k[0-9a-f]+:(1|f)$/; // Esc and Tab: somebody uses the dialog with the normal keyboard

/** One key for all parts of a real device. Devices built into a computer have no container: same maker and type then. */
const keyOf = (d) => d.container || (d.vid ? `built-in:${d.vid}:${d.pid}` : d.path);

class RawInput extends EventEmitter {
  /** @param {{api:object, every?:number}} io api: the Windows calls (rawinput-api.js), a fake one in tests */
  constructor({ api, every = 5000 }) {
    super();
    Object.assign(this, { api, every });
    this.byHandle = new Map();   // Raw Input handle -> {key, page, usage, decoder}
    this.pads = new Map();       // key of the real device (container) -> {key, vid, pid, name}
    this.registered = new Map();
    this.wanted = new Set();
    this.discovering = false;
    this.signature = '';
  }

  /** @param window a BrowserWindow; its messages are used */
  start(window) {
    this.window = window;
    this.hwnd = window.getNativeWindowHandle();
    window.hookWindowMessage(WM_INPUT, (_w, l) => this.message(l));
    window.hookWindowMessage(WM_DEVICECHANGE, () => this.soon());
    this.scan();
    this.timer = setInterval(() => this.scan(), this.every); // when a message got lost, e.g. after standby
  }
  stop() {
    clearInterval(this.timer);
    clearTimeout(this.pending);
    if (this.window && !this.window.isDestroyed()) { this.window.unhookWindowMessage(WM_INPUT); this.window.unhookWindowMessage(WM_DEVICECHANGE); }
    for (const id of this.registered.keys()) this.register(id, false);
  }
  /** Windows sends several messages for one plug; the device answers a little later. */
  soon() { clearTimeout(this.pending); this.pending = setTimeout(() => this.scan(), 300); }

  listen(keys) { this.wanted = new Set(keys); this.subscribe(); }
  discover(on) { this.discovering = Boolean(on); this.subscribe(); }

  /** Reads the list of devices; tells 'devices' when it changed. */
  scan() {
    let list;
    try { list = this.api.devices(); } catch (error) { this.problem(error); return; }
    const seen = new Map();
    const pads = new Map();
    for (const d of list) {
      if (notAPad(d.page, d.usage)) continue;
      const old = this.byHandle.get(d.handle);
      const same = old && old.path === d.path;
      if (same) old.key = keyOf(d); // the container may be known only now
      seen.set(d.handle, same ? old : { path: d.path, key: keyOf(d), page: d.page, usage: d.usage, decoder: d.page === 1 && d.usage === 6 ? new KeyboardDecoder() : new HidDecoder(d.page) });
      const key = keyOf(d);
      const pad = pads.get(key) || { key, kind: 'hid', container: d.container || '', vid: d.vid, pid: d.pid, name: '', keyboard: false };
      pad.name ||= d.name;
      pad.keyboard ||= d.page === 1 && d.usage === 6;
      pads.set(key, pad);
    }
    this.byHandle = seen;
    this.pads = pads;
    this.subscribe();
    const signature = JSON.stringify([...pads.keys()].sort());
    if (signature !== this.signature) { this.signature = signature; this.emit('devices', [...pads.values()]); }
  }

  /** Windows is asked only for the kinds of input that somebody needs. */
  subscribe() {
    const need = new Set();
    for (const d of this.byHandle.values()) if (this.discovering || this.wanted.has(d.key)) need.add(((d.page << 16) | d.usage) >>> 0);
    for (const id of [...this.registered.keys()]) if (!need.has(id)) this.register(id, false);
    for (const id of need) if (!this.registered.has(id)) this.register(id, true);
  }
  register(id, on) {
    const ok = this.api.register(id >>> 16, id & 0xffff, on ? RIDEV_INPUTSINK : RIDEV_REMOVE, on ? this.hwnd : null);
    if (on && ok) this.registered.set(id, true);
    if (!on) this.registered.delete(id);
    if (on && !ok && id === KEYBOARD) this.problem(new Error('RegisterRawInputDevices failed'));
  }

  message(lParam) {
    try {
      const raw = this.api.read(lParam, RID_INPUT);
      if (raw) this.input(raw);
    } catch (error) { this.problem(error); }
  }

  /** @param {Buffer} raw the RAWINPUT structure (64 bit) */
  input(raw) {
    const type = raw.readUInt32LE(0);
    const handle = String(raw.readBigInt64LE(8));
    let from = this.byHandle.get(handle);
    if (!from && handle !== '0') { this.scan(); from = this.byHandle.get(handle); } // pressed before the plug message came
    if (!from) return;
    const wanted = this.wanted.has(from.key);
    if (!wanted && !this.discovering) return;
    const events = [];
    if (type === TYPE_KEYBOARD) events.push(...from.decoder.push({ make: raw.readUInt16LE(24), flags: raw.readUInt16LE(26), vk: raw.readUInt16LE(30) }));
    else if (type === TYPE_HID) {
      const size = raw.readUInt32LE(24);
      const count = raw.readUInt32LE(28);
      for (let i = 0; i < count && 32 + (i + 1) * size <= raw.length; i++) events.push(...from.decoder.push(raw.subarray(32 + i * size, 32 + (i + 1) * size)));
    }
    if (type === TYPE_KEYBOARD && wanted) this.emit('typed', { key: from.key, events });
    for (const event of events) {
      if (wanted) this.emit('input', { key: from.key, event });
      else if (event.phase === 'down' && !WALKS.test(event.code)) this.emit('found', { key: from.key });
    }
  }

  problem(error) {
    if (this.told === error.message) return;
    this.told = error.message;
    this.emit('problem', error);
  }
}

module.exports = { RawInput };
