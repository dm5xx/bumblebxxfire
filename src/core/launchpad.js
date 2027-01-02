'use strict';
// LEDs and key numbers of the Novation Launchpad Mini. Sources: "Launchpad Mini [MK3] Programmer's reference manual"
// (programmer mode F0 00 20 29 02 0D 0E <0|1> F7, RGB message 03 03 <led> r g b) and "Launchpad Programmer's Reference"
// (key = 16 x row + column, top row CC 104..111, colour = 16 x green + red + 12). Keys can be learned anew at any time.

const SYSEX = [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0d];

// name -> screen colour, and brightness 0..3 of the red and the green LED of the older pads
const COLORS = {
  red: ['#ff3b3b', 3, 0], orange: ['#ff9a2e', 3, 2], yellow: ['#ffe14d', 2, 3], lime: ['#32cd32', 0, 3], cyan: ['#2ad4d4', 0, 2],
  blue: ['#3d7bff', 0, 1], purple: ['#a05cff', 1, 0], pink: ['#ff5ec4', 2, 0], white: ['#f4f5f7', 3, 3],
};
const isColor = (name) => Object.hasOwn(COLORS, name);

/** code of every tile, as the pad sends it */
function bindings(model) {
  const out = {};
  for (let i = 0; i < 8; i++) {
    out[`${model === 'mk3' ? `c0:${91 + i}` : `c0:${104 + i}`}`] = `t${i}`;
    out[model === 'mk3' ? `c0:${10 * (8 - i) + 9}` : `m0:${16 * i + 8}`] = `s${i}`;
    for (let c = 0; c < 8; c++) out[`m0:${model === 'mk3' ? 10 * (8 - i) + c + 1 : 16 * i + c}`] = `k${8 * i + c}`;
  }
  return out;
}

/** Messages that prepare a pad / give it back. */
const open = (model) => (model === 'mk3' ? [[...SYSEX, 0x0e, 1, 0xf7]] : [[0xb0, 0, 0]]);
const close = (model) => (model === 'mk3' ? [[...SYSEX, 0x0e, 0, 0xf7]] : [[0xb0, 0, 0]]);

/** Message that lights the key with this code, or null when the code has no LED. */
function led(model, code, color) {
  const m = /^([mc])(\d+):(\d+)/.exec(code || '');
  if (!m) return null;
  const number = Number(m[3]);
  const [screen, red, green] = isColor(color) ? COLORS[color] : ['#000000', 0, 0];
  if (model === 'mk3') {
    const rgb = [1, 3, 5].map((i) => parseInt(screen.slice(i, i + 2), 16) >> 1);
    return [...SYSEX, 0x03, 0x03, number & 0x7f, ...rgb, 0xf7];
  }
  return [(m[1] === 'c' ? 0xb0 : 0x90) | (Number(m[2]) & 0x0f), number & 0x7f, 16 * green + red + 12];
}

module.exports = { COLORS, isColor, bindings, open, close, led };
