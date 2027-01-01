/* Novation Launchpad Mini (MK1 / MK2 / MK3) – MIDI side.
 *
 * A Launchpad is a MIDI device, not a HID device:
 *   - keys send Note-On (velocity > 0 = press, 0 = release) or CC for the top row,
 *   - LEDs are set with Note-On sent *to* the pad (velocity = colour of the 128-colour palette,
 *     0 = off) or, on the MK3, with a RGB SysEx message.
 * Which note belongs to which key is learned at run time (the pads differ between MK1 and MK3),
 * so nothing here assumes a note map.
 */

/** MIDI status byte -> { kind: 'note'|'cc', channel (0-based), number, value } or null. */
function decode(bytes) {
  if (!bytes || bytes.length < 3) return null;
  const status = bytes[0] & 0xf0;
  const channel = bytes[0] & 0x0f;
  const number = bytes[1];
  const value = bytes[2];
  if (status === 0x90 && value > 0) return { kind: 'note', channel, number, value };
  if (status === 0xb0) return { kind: 'cc', channel, number, value };
  if (status === 0x80 || (status === 0x90 && value === 0)) return null; // release
  return null;
}

/** Stable code for a key: "m<channel>:<note>" for notes, "c<channel>:<cc>" for CC keys. */
function padCode(event) {
  if (!event) return null;
  return `${event.kind === 'note' ? 'm' : 'c'}${event.channel}:${event.number}`;
}

/** Colour value for the Launchpad 128-colour palette (0 = off). Clamped. */
function clampColor(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(127, Math.round(n)));
}

/** Note-On to the pad = LED of that key in the palette colour. */
function setLed(note, color, channel = 0) {
  return [(0x90 | (channel & 0x0f)) & 0xff, note & 0x7f, clampColor(color)];
}

/** MK3 RGB SysEx (Novation "Programmer's Reference": 0xF0 0x00 0x20 0x29 0x02 0x0D 0x03 …).
 *  Not verified on hardware – the velocity palette works on MK1/MK2 (and MK3 programmer mode). */
function mk3Rgb(pad, r, g, b) {
  const c = (v) => Math.max(0, Math.min(127, Math.round(Number(v) || 0)));
  return [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0d, 0x03, 0x03, pad & 0x7f, c(r), c(g), c(b), 0xf7];
}

function launchpadLayout(cols, rows, topButtons) {
  const keys = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) keys.push({ x: c, y: r + 1 });
  }
  const knobs = [];
  for (let i = 0; i < topButtons; i++) knobs.push({ id: `top-${i}`, x: i, y: 0 });
  return { keys, knobs, cols, rows: rows + 1 };
}

module.exports = { decode, padCode, clampColor, setLed, mk3Rgb, launchpadLayout };
