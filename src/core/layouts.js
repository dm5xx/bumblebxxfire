'use strict';
// Pictures of the pads: which tiles a device has and where they lie. What a key SENDS is never written here, it is
// learned from the device (bindings). Tile ids are stable names, so a tile keeps its command when a layout changes:
//   k0..kN keys, t0..t7 top row, s0..s7 right column, n0l / n0p / n0r knob 0 turned left / pressed / turned right.

const MAX_COLS = 16;
const MAX_ROWS = 10;
const MAX_KNOBS = 8;

const keys = (cols, rows, x0 = 0, y0 = 0) => Array.from({ length: cols * rows },
  (_, i) => ({ id: `k${i}`, x: x0 + (i % cols), y: y0 + Math.floor(i / cols), part: 'key' }));
const knob = (n, x, y) => [['l', 'left'], ['p', 'push'], ['r', 'right']].map(([s, part]) => ({ id: `n${n}${s}`, x, y, part, knob: n }));
const bigKnob = (n, x, y) => knob(n, x, y).map((t) => ({ ...t, big: true }));
const knobs = (count, x0, y) => Array.from({ length: count }, (_, n) => knob(n, x0 + n, y)).flat();

// 8 x 8 pads, a top row and a right column of round buttons (Novation: "Launchpad comprises eighty buttons").
function launchpad() {
  const round = (id, x, y) => ({ id, x, y, part: 'round' });
  return {
    cols: 9, rows: 9,
    tiles: [...Array.from({ length: 8 }, (_, i) => round(`t${i}`, i, 0)), ...keys(8, 8, 0, 1), ...Array.from({ length: 8 }, (_, i) => round(`s${i}`, 8, i + 1))],
  };
}

// Keypads that are set up with "MINI KEYBOARD" (manual of the 16 + 3 pad; the same program on the page of SikaiCase).
const MINI = {
  setup: 'https://sikaicase.com/blogs/support/setting-for-software',
  hint: 'Set it up with the program "MINI KEYBOARD" and a USB cable, also when the pad is wireless. Give every key something different. The pad has three layers: stay on the one you teach here.',
};

// setup: page of the maker. hint: what has to be done there. big: a large knob, may lie between two cells.
const LAYOUTS = [
  { id: 'keys-3-knob', name: '3 keys + 1 knob', cols: 4, rows: 1, tiles: [...keys(3, 1), ...knobs(1, 3, 0)], match: /3.?key.*knob/i, ...MINI },
  { id: 'keys-12', name: '12 keys', cols: 4, rows: 3, tiles: keys(4, 3), match: /12.?key/i },
  { id: 'keys-16', name: '16 keys', cols: 4, rows: 4, tiles: keys(4, 4), match: /16.?key/i },
  { id: 'keys-16-knobs', name: '16 keys + 3 knobs', cols: 5, rows: 4, tiles: [...keys(4, 4), ...knob(0, 4, 0), ...knob(1, 4, 1), ...bigKnob(2, 4, 2.5)], match: /16.?key.*knob|knob.*16.?key/i, ...MINI },
  { id: 'keys-24', name: '24 keys', cols: 6, rows: 4, tiles: keys(6, 4), match: /24.?key/i },
  {
    id: 'keys-8-lcd', name: '8 keys + display (EezBotFun)', cols: 4, rows: 4, tiles: keys(4, 2, 0, 2), lcd: { x: 0, y: 0, w: 4, h: 2 }, match: /eez|lcd|3\.5/i,
    setup: 'https://www.eezbotfun.com/en/config-app',
    hint: 'Set it up with the program of the maker: switch on "HID mode" for each key and give every key something different. Without "HID mode" a key only works with that program.',
  },
  { id: 'sayo-o3c', name: 'SayoDevice O3C', cols: 3, rows: 1, tiles: keys(3, 1), usb: [[0x8089, 0x0009]], match: /sayo/i, setup: 'https://sayodevice.com' },
  {
    id: 'stream-dock-n3', name: 'Mirabox Stream Dock N3 / Ajazz AKP03', cols: 5, rows: 3,
    // 6 display keys, 3 round buttons below them; a small knob left and right, the large one above (github.com/4ndv/opendeck-akp03, src/inputs.rs)
    tiles: [...keys(3, 3).map((k) => (k.y < 2 ? { ...k, screen: true } : { ...k, part: 'round' })), ...knob(0, 3, 2), ...bigKnob(1, 3.5, 0.5), ...knob(2, 4, 2)],
    setup: 'https://mirabox.net/pages/download', hint: 'Nothing arrives when you press? Then install the program of the maker and start it.',
    usb: [[0x0300, 0x1001], [0x0300, 0x1002], [0x0300, 0x1003], [0x0300, 0x3002], [0x0300, 0x3003], [0x6602, 0x1000], [0x6602, 0x1002],
      [0x6603, 0x1002], [0x6603, 0x1003], [0x1500, 0x3001], [0x0b00, 0x1001], [0x5548, 0x1001], [0x0200, 0x2000]],
    match: /mirabox|mira box|stream ?dock|akp0?3|soomfon|skyrider/i,
  },
  { id: 'launchpad-mk3', name: 'Novation Launchpad Mini MK3', ...launchpad(), midi: true, leds: 'mk3', match: /LPMiniMK3|launchpad.*mk3/i },
  { id: 'launchpad-mk1', name: 'Novation Launchpad Mini MK1 / MK2', ...launchpad(), midi: true, leds: 'mk1', match: /launchpad/i },
  { id: 'keyboard', name: 'Keyboard (16 x 5)', cols: 16, rows: 5, tiles: keys(16, 5), match: /keyboard/i },
];

const clamp = (v, min, max, fallback) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback);

/** Size of an own layout, brought into range. */
function customSize(c) {
  const o = c && typeof c === 'object' ? c : {};
  const cols = clamp(o.cols, 1, MAX_COLS, 4);
  return { cols, rows: clamp(o.rows, 1, MAX_ROWS, 4), knobs: clamp(o.knobs, 0, Math.min(MAX_KNOBS, MAX_COLS), 0) };
}

/** Own layout: knobs in the first row, the keys below. */
function custom(size) {
  const c = customSize(size);
  const top = c.knobs ? 1 : 0;
  return { id: 'custom', name: 'Own layout', cols: Math.max(c.cols, c.knobs), rows: c.rows + top, tiles: [...knobs(c.knobs, 0, 0), ...keys(c.cols, c.rows, 0, top)] };
}

const byId = (id) => LAYOUTS.find((l) => l.id === id) || null;
/** Layout of a configured device {layoutId, custom}. */
const layoutOf = (device) => byId(device && device.layoutId) || custom(device && device.custom);

/** Best guess for a new device {kind, vid, pid, name}; the user can choose another one. */
function suggest({ kind, vid, pid, name } = {}) {
  const wanted = LAYOUTS.filter((l) => Boolean(l.midi) === (kind === 'midi'));
  const exact = wanted.find((l) => l.usb && l.usb.some(([v, p]) => v === vid && p === pid));
  if (exact) return exact.id;
  // "16 keys + 3 knobs" before "16 keys"
  const order = [...wanted].sort((a, b) => Number(/knob/.test(b.id)) - Number(/knob/.test(a.id)));
  const found = order.find((l) => l.match.test(String(name || '')) && l.id !== 'keyboard'); // cheap pads call themselves "Keyboard", too
  return found ? found.id : 'custom';
}

module.exports = { LAYOUTS, MAX_COLS, MAX_ROWS, MAX_KNOBS, byId, layoutOf, custom, customSize, suggest };
