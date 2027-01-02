'use strict';
// Names of keys for the screen. By scan code (set 1, the same on every keyboard language); letters and digits are
// named by the virtual key when it is known, because Y and Z change places between the languages.
const SCAN = {
  0x01: 'Esc', 0x0e: 'Backspace', 0x0f: 'Tab', 0x1c: 'Enter', 0x39: 'Space', 0x3a: 'Caps Lock', 0x46: 'Scroll Lock', 0x45: 'Num Lock',
  0x1d: 'Ctrl', 0xe01d: 'Ctrl', 0x2a: 'Shift', 0x36: 'Shift', 0x38: 'Alt', 0xe038: 'Alt', 0xe05b: 'Win', 0xe05c: 'Win', 0xe05d: 'Menu',
  0x57: 'F11', 0x58: 'F12', 0x76: 'F24', 0xe047: 'Home', 0xe048: 'Up', 0xe049: 'Page Up', 0xe04b: 'Left', 0xe04d: 'Right', 0xe04f: 'End', 0xe050: 'Down',
  0xe051: 'Page Down', 0xe052: 'Insert', 0xe053: 'Delete', 0xe037: 'Print', 0xe11d: 'Pause', 0xe01c: 'Num Enter', 0xe035: 'Num /', 0x37: 'Num *',
  0x4a: 'Num -', 0x4e: 'Num +', 0x53: 'Num ,', 0xe020: 'Mute', 0xe02e: 'Volume down', 0xe030: 'Volume up', 0xe022: 'Play/Pause', 0xe024: 'Stop',
  0xe019: 'Next track', 0xe010: 'Previous track',
};
for (let i = 1; i <= 10; i++) SCAN[0x3a + i] = `F${i}`;
for (let i = 13; i <= 23; i++) SCAN[0x64 + i - 13] = `F${i}`;
'789'.split('').forEach((c, i) => { SCAN[0x47 + i] = `Num ${c}`; });
'456'.split('').forEach((c, i) => { SCAN[0x4b + i] = `Num ${c}`; });
'123'.split('').forEach((c, i) => { SCAN[0x4f + i] = `Num ${c}`; });
SCAN[0x52] = 'Num 0';
[[0x02, '1234567890'], [0x10, 'QWERTYUIOP'], [0x1e, 'ASDFGHJKL'], [0x2c, 'ZXCVBNM']].forEach(([from, text]) => text.split('').forEach((c, i) => { SCAN[from + i] = c; }));
const VK = { 0xad: 'Mute', 0xae: 'Volume down', 0xaf: 'Volume up', 0xb0: 'Next track', 0xb1: 'Previous track', 0xb2: 'Stop', 0xb3: 'Play/Pause' };
for (let i = 1; i <= 24; i++) VK[0x6f + i] = `F${i}`;

function keyName(vk, scan) {
  if (vk >= 0x30 && vk <= 0x5a && /[0-9A-Z]/.test(String.fromCharCode(vk)) && scan < 0x80) return String.fromCharCode(vk);
  const virtual = scan >= 0x10000 ? scan & 0xff : vk;
  return SCAN[scan] || VK[virtual] || `Key ${scan.toString(16)}`;
}

module.exports = { keyName };
