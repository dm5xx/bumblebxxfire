/* Keyboard layouts of the macro pads the DM5XX station owns.
 *
 * Every pad is a USB HID device.  A tile in the UI is one physical key; what the pad sends
 * when it is pressed is learned at run time (see ui/app.js, "learn" mode), because the
 * firmware of these pads is free to send any HID keyboard usage code per key.
 *
 * Units: x/y/w/h are grid cells (1 = one key), origin top left.
 */

const KEYS = (count) => Array.from({ length: count }, (_, i) => i);

function grid(cols, rows, startX = 0, startY = 0) {
  const keys = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) keys.push({ x: startX + c, y: startY + r });
  }
  return keys;
}

/* Novation Launchpad Mini: 8x8 grid + 8 buttons in the top row (MIDI, not HID).
 * y = 0 is the top row of buttons, y = 1..8 the play grid. */
function launchpad() {
  return { cols: 8, rows: 9, keys: grid(8, 8, 0, 1), knobs: Array.from({ length: 8 }, (_, i) => ({ id: `top-${i}`, x: i, y: 0 })) };
}

const DEVICES = [
  {
    id: 'sayodevice-o3c',
    name: 'SayoDevice O3C (osu! keypad, Hall switches)',
    kind: 'keypad',
    match: { vid: 0x8089, pid: 0x0009, name: /sayo/i },
    cols: 3,
    rows: 1,
    keys: grid(3, 1),
    knobs: [],
    notes: 'VID 8089h / PID 0009h, vendor HID page 0xFF00 (v1) or 0xFF11/0xFF12 (v2, 8 kHz). Config protocol: report id 0x02 / command 0x10 Key, 0x14 MagneticTrigger.',
  },
  {
    id: 'macropad-3knob',
    name: 'Macropad 3 keys + 1 knob (energy fort)',
    kind: 'keypad',
    match: { name: /macro|keypad|knob/i },
    cols: 4,
    rows: 1,
    keys: grid(3, 1),
    knobs: [{ id: 'knob-0', x: 3, y: 0 }],
  },
  {
    id: 'keypad-12',
    name: '12-key one-hand keypad (BTXETUEL)',
    kind: 'keypad',
    match: { name: /12.?key|gaming|one.?hand/i },
    cols: 4,
    rows: 3,
    keys: grid(4, 3),
    knobs: [],
  },
  {
    id: 'keypad-16',
    name: '16-key macro pad (USB, RGB)',
    kind: 'keypad',
    match: { name: /16.?key|mini|mechanical/i },
    cols: 4,
    rows: 4,
    keys: grid(4, 4),
    knobs: [],
  },
  {
    id: 'keypad-16-3knob',
    name: '16 keys + 3 knobs (transparent)',
    kind: 'keypad',
    match: { name: /16.?key.*knob|knob.*16/i },
    cols: 4,
    rows: 5,
    keys: grid(4, 4, 0, 1),
    knobs: [
      { id: 'knob-0', x: 0, y: 0 },
      { id: 'knob-1', x: 1, y: 0 },
      { id: 'knob-2', x: 2, y: 0 },
    ],
  },
  {
    id: 'keypad-24',
    name: '24-key mechanical keypad',
    kind: 'keypad',
    match: { name: /24.?key/i },
    cols: 6,
    rows: 4,
    keys: grid(6, 4),
    knobs: [],
  },
  {
    id: 'lcd-keypad-8',
    name: '8 keys + 3.5" LCD (programmable macro pad)',
    kind: 'keypad',
    match: { name: /lcd|3\.5/i },
    cols: 4,
    rows: 5,
    keys: grid(4, 2, 0, 3),
    knobs: [],
    lcd: { x: 0, y: 0, w: 4, h: 3, label: '3.5" LCD' },
  },
  {
    id: 'mirabox-streamdock-n3',
    name: 'Mirabox Stream Dock N3 / Ajazz AKP03 (6 LCD keys + 3 knobs)',
    kind: 'streamdeck',
    match: {
      name: /mirabox|stream ?dock|\bn3\b|akp0?3|soomfon|skyrider/i,
      pairs: [
        [0x0300, 0x1001], [0x0300, 0x1002], [0x0300, 0x1003],
        [0x0300, 0x3002], [0x0300, 0x3003],
        [0x6602, 0x1000], [0x6602, 0x1002], [0x6603, 0x1002], [0x6603, 0x1003],
        [0x1500, 0x3001], [0x0b00, 0x1001], [0x5548, 0x1001], [0x0200, 0x2000],
      ],
    },
    cols: 3,
    rows: 3,
    keys: grid(3, 2),
    knobs: [
      { id: 'knob-0', x: 0, y: 2 },
      { id: 'knob-1', x: 1, y: 2 },
      { id: 'knob-2', x: 2, y: 2 },
    ],
    lcd: { x: 0, y: 0, w: 3, h: 2, label: '6 LCD keys' },
  },
  {
    id: 'launchpad-mini-mk3',
    name: 'Novation Launchpad Mini MK3 (8×8 + 8, MIDI, RGB)',
    kind: 'midi',
    midi: true,
    match: { name: /launchpad.*mk3|mk3.*launchpad|launchpad mini 3/i },
    ...launchpad(),
    notes: 'MIDI: Note-On = Key, Note-On an das Gerät = LED (Velocity 0–127 = Farbe der 128er-Palette, 0 = aus). MK3 zusätzlich RGB per SysEx.',
  },
  {
    id: 'launchpad-mini',
    name: 'Novation Launchpad Mini MK1/MK2 (8×8 + 8, MIDI)',
    kind: 'midi',
    midi: true,
    match: { name: /launchpad/i },
    ...launchpad(),
    notes: 'MIDI: Note-On = Key, Note-On an das Gerät = LED-Farbe (Velocity 0–127, 0 = aus). Noten werden beim Drücken gelernt.',
  },
  {
    id: 'keyboard-3mode',
    name: '2.4G / Bluetooth / USB 3-mode mechanical keyboard',
    kind: 'keyboard',
    match: { name: /2\.4g|bluetooth|3.?mode|keyboard/i },
    cols: 16,
    rows: 5,
    keys: grid(16, 5),
    knobs: [],
  },
];

/* Fallback for any other HID keypad: 4x4 grid, keys get bound by learning. */
const GENERIC = {
  id: 'generic-keypad',
  name: 'Unbekanntes Keypad (4x4 Raster)',
  kind: 'keypad',
  match: { name: /./i },
  cols: 4,
  rows: 4,
  keys: grid(4, 4),
  knobs: [],
};

function byId(id) {
  return DEVICES.find((d) => d.id === id) || null;
}

/** Device entry for a HID device {vendorId, productId, productName}. */
/* Most specific name pattern first – "16 Key Knob Macro Pad" must not land on the 3-key pad. */
const PRIORITY = [
  'sayodevice-o3c', 'mirabox-streamdock-n3', 'launchpad-mini-mk3', 'launchpad-mini',
  'keypad-16-3knob', 'keypad-24', 'lcd-keypad-8', 'keypad-12', 'keypad-16',
  'keyboard-3mode', 'macropad-3knob',
];

function pick(device) {
  const name = String((device && (device.productName || device.name)) || '');
  const vid = device && device.vendorId;
  const pid = device && device.productId;
  const exact = vid !== undefined && pid !== undefined
    ? DEVICES.find((d) => d.match.vid === vid && d.match.pid === pid)
    : null;
  if (exact) return exact;
  if (vid !== undefined && pid !== undefined) {
    const pair = DEVICES.find(
      (d) => Array.isArray(d.match.pairs) && d.match.pairs.some(([v, p]) => v === vid && p === pid)
    );
    if (pair) return pair;
  }
  for (const id of PRIORITY) {
    const d = DEVICES.find((x) => x.id === id);
    if (d && d.match.name && d.match.name.test(name)) return d;
  }
  const byName = DEVICES.find((d) => d.match.name && d.match.name.test(name));
  return byName || GENERIC;
}

/** Number of tiles (keys incl. knobs) of a layout. */
function tileCount(layout) {
  return layout.keys.length + (layout.knobs ? layout.knobs.length : 0);
}

module.exports = { DEVICES, GENERIC, byId, pick, tileCount, KEYS };
