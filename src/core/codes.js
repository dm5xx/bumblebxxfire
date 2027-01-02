'use strict';
// Turns what a device sends into events {code, phase, text}. The code is the name of a physical key in the bindings:
//   k<mods>:<scan code>   keyboard key with the modifiers held on the same device, e.g. k5:1e (Ctrl+Alt+A)
//   h<page>:<bytes>       any other HID report (media keys, vendor reports)
//   m<ch>:<note>  c<ch>:<controller>  p<ch>:<program>  b<ch>:0   MIDI note, controller, program change, pitch bend
// phase: 'down', 'up' or 'value' (MIDI controller with value 0..127).
const { keyName } = require('./keynames');

const MODS = { 0x1d: 1, 0xe01d: 1, 0x2a: 2, 0x36: 2, 0x38: 4, 0xe038: 4, 0xe05b: 8, 0xe05c: 8 };
const MOD_NAMES = [[1, 'Ctrl'], [2, 'Shift'], [4, 'Alt'], [8, 'Win']];
const STALE_MS = 1500;      // the longest first repeat of Windows is 1 s: a later "down" is a new press whose "up" was lost
const HID_CODE_BYTES = 16;

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
const modText = (mods) => MOD_NAMES.filter(([bit]) => mods & bit).map(([, n]) => n);

/** Keys of one keyboard device. Holds which keys are down, so auto-repeat does not look like new presses. */
class KeyboardDecoder {
  constructor(now = () => performance.now()) { this.now = now; this.reset(); }
  reset() { this.held = new Map(); this.mods = new Map(); this.alone = null; }

  /** @param {{make:number, flags:number, vk:number}} raw fields of RAWKEYBOARD */
  push({ make, flags, vk }) {
    if (make === 0xff || vk >= 0xff) return []; // key overrun, and the fake shifts round arrow keys
    const scan = make ? (flags & 2 ? 0xe000 : flags & 4 ? 0xe100 : 0) | (make & 0x7f) : 0x10000 | vk; // media keys may have no scan code
    const up = Boolean(flags & 1);
    const at = this.now();
    for (const [s, t] of this.mods) if (at - t > 60000) this.mods.delete(s); // a lost "up" must not stick for ever
    if (MODS[scan]) {
      if (!up) {
        if (!this.mods.has(scan)) this.alone = scan;
        this.mods.set(scan, at);
        return [];
      }
      this.mods.delete(scan);
      const alone = this.alone === scan;
      if (alone) this.alone = null;
      return alone ? [this.event(0, scan, vk, 'down'), this.event(0, scan, vk, 'up')] : []; // a pad key that sends only "Ctrl"
    }
    if (up) {
      const was = this.held.get(scan);
      this.held.delete(scan);
      return was ? [{ ...was.event, phase: 'up' }] : [];
    }
    this.alone = null;
    const was = this.held.get(scan);
    if (was && at - was.at < STALE_MS) { was.at = at; return []; }
    let mods = 0;
    for (const s of this.mods.keys()) mods |= MODS[s];
    const event = this.event(mods, scan, vk, 'down');
    this.held.set(scan, { at, event });
    return [event];
  }

  event(mods, scan, vk, phase) {
    return { code: `k${mods.toString(16)}:${scan.toString(16)}`, phase, text: [...modText(mods), keyName(vk, scan)].join('+') };
  }
}

/** Any other HID report. An empty one (only the report id) releases what was down. */
class HidDecoder {
  constructor(page) { this.page = page; this.reset(); }
  reset() {
    this.last = null;
    this.held = new Set();
    this.releases = this.page === 0x0c; // does this device tell when nothing is pressed any more? Media keys always do
    this.since = new Set();             // codes since the last such report: still held, or held again after another key was let go
  }

  /**
   * Mirabox / Ajazz Stream Dock: "ACK" .. "OK" .., the key in byte 9, in byte 10 whether it is down. Older models send
   * no release and nothing useful in byte 10, newer ones do (github.com/4ndv/mirajazz, src/state.rs: protocol 2 and 3).
   * So "not down" is a release only when the same key was down before.
   */
  streamDock(bytes) {
    const key = bytes[9];
    const event = (n, phase) => { const body = hex([0x41, 0x43, 0x4b, n]); return { code: `h${this.page.toString(16)}:${body}`, phase, text: body }; };
    if (!key) { const all = [...this.held].map((n) => event(n, 'up')); this.held.clear(); return all; }
    if (bytes[10]) { this.held.add(key); return [event(key, 'down')]; }
    return [event(key, this.held.delete(key) ? 'up' : 'down')];
  }

  push(bytes) {
    const ack = bytes.indexOf('ACK'); // behind the report id, if there is one
    if ((ack === 0 || ack === 1) && bytes.length > ack + 10) return this.streamDock(bytes.subarray(ack));
    const out = [];
    const release = () => { if (this.last) out.push({ ...this.last, phase: 'up' }); this.last = null; };
    if (!bytes.length || bytes.subarray(1).every((b) => b === 0)) { release(); this.releases = true; this.since.clear(); return out; }
    let end = Math.min(bytes.length, HID_CODE_BYTES);
    while (end > 1 && bytes[end - 1] === 0) end--;
    const body = hex(bytes.subarray(0, end));
    const code = `h${this.page.toString(16)}:${body}`;
    if (this.last && this.last.code !== code) release();
    if (this.releases && this.since.has(code)) return out;
    this.since.add(code);
    this.last = { code, phase: 'down', text: (this.page === 0x0c && mediaName(bytes)) || body };
    out.push(this.last);
    return out;
  }
}

// HID Usage Tables, Consumer Page (0x0C)
const MEDIA = { 0xb5: 'Next track', 0xb6: 'Previous track', 0xb7: 'Stop', 0xcd: 'Play/Pause', 0xe2: 'Mute', 0xe9: 'Volume up', 0xea: 'Volume down' };
const mediaName = (b) => (b.length === 3 || b.length === 2 ? MEDIA[b[1] | ((b[2] || 0) << 8)] : null);

/** MIDI channel message -> event or null. Clock, SysEx and so on are ignored. */
function decodeMidi(bytes) {
  if (!bytes || bytes.length < 2) return null;
  const type = bytes[0] & 0xf0;
  const ch = bytes[0] & 0x0f;
  const a = bytes[1] & 0x7f;
  const v = (bytes[2] || 0) & 0x7f;
  if ((type === 0x90 || type === 0x80) && bytes.length >= 3) return { code: `m${ch}:${a}`, phase: type === 0x90 && v > 0 ? 'down' : 'up', value: v, text: `Note ${a}` };
  if (type === 0xb0 && bytes.length >= 3) return { code: `c${ch}:${a}`, phase: 'value', value: v, text: `CC ${a} = ${v}` };
  if (type === 0xc0) return { code: `p${ch}:${a}`, phase: 'down', value: 127, text: `Program ${a}` };
  if (type === 0xe0 && bytes.length >= 3) return { code: `b${ch}:0`, phase: 'value', value: v, text: `Pitch ${v}` };
  return null;
}

/** Readable name of a stored code. */
function codeText(code) {
  const k = /^k([0-9a-f]+):([0-9a-f]+)$/.exec(code);
  if (k) return [...modText(parseInt(k[1], 16)), keyName(null, parseInt(k[2], 16))].join('+');
  const m = /^([mcpb])(\d+):(\d+)(?:=(\d+))?$/.exec(code);
  if (m) return `${{ m: 'Note', c: 'CC', p: 'Program', b: 'Pitch' }[m[1]]} ${m[3]}${m[4] ? ` = ${m[4]}` : ''}${m[2] === '0' ? '' : ` (Ch ${Number(m[2]) + 1})`}`;
  const h = /^hc:(.*)$/.exec(code);
  const media = h && mediaName(h[1].split(' ').map((x) => parseInt(x, 16)).concat(0).slice(0, 3));
  return media || String(code).replace(/^h[0-9a-f]+:/, 'HID ');
}

/**
 * Does the program in front react to this code as well? Keys and media keys do, for Windows the pad is a keyboard.
 * Only F13..F24 and Ctrl+Shift+Alt with a key are so rare that hardly any program uses them.
 */
function reachesOthers(code) {
  const k = /^k([0-9a-f]+):([0-9a-f]+)$/.exec(code);
  if (!k) return /^hc:/.test(code);
  return (parseInt(k[1], 16) & 7) !== 7 && !/^F(1[3-9]|2[0-4])$/.test(keyName(null, parseInt(k[2], 16)));
}

const CODE = /^(k[0-9a-f]{1,2}:[0-9a-f]{1,5}|h[0-9a-f]{1,4}:[0-9a-f]{2}( [0-9a-f]{2}){0,15}|[mcpb]\d{1,2}:\d{1,3}(=\d{1,3})?)$/;
const validCode = (code) => typeof code === 'string' && CODE.test(code);

module.exports = { KeyboardDecoder, HidDecoder, decodeMidi, codeText, reachesOthers, validCode, hex };
