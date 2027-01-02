'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { KeyboardDecoder, HidDecoder, decodeMidi, codeText, reachesOthers, validCode } = require('../src/core/codes');
const { keyName } = require('../src/core/keynames');

const key = (make, up = false, { vk = 0x41, e0 = false } = {}) => ({ make, flags: (up ? 1 : 0) | (e0 ? 2 : 0), vk });
const brief = (events) => events.map((e) => `${e.code} ${e.phase}`);

test('a key with modifiers is one code, released with the same code', () => {
  const d = new KeyboardDecoder(() => 0);
  assert.deepEqual(d.push(key(0x1d, false, { vk: 0x11 })), []);
  assert.deepEqual(d.push(key(0x38, false, { vk: 0x12 })), []);
  const [down] = d.push(key(0x1e));
  assert.deepEqual([down.code, down.phase, down.text], ['k5:1e', 'down', 'Ctrl+Alt+A']);
  d.push(key(0x1d, true, { vk: 0x11 }));
  assert.deepEqual(brief(d.push(key(0x1e, true))), ['k5:1e up'], 'the modifier went up first');
  assert.deepEqual(brief(d.push(key(0x1e))), ['k4:1e down']);
});
test('keys the program in front gets as well', () => {
  for (const c of ['k0:1e', 'k2:1e', 'k0:2', 'k0:3b', 'k0:1c', 'k1:2e', 'k5:10', 'k4:1e', 'k8:26', 'k0:e030', 'k0:100af', 'k0:1d', 'hc:02 e9']) assert.equal(reachesOthers(c), true, c);
  for (const c of ['k0:64', 'k2:6e', 'k0:76', 'k0:1007c', 'k7:1e', 'kf:1e', 'hff00:01 02', 'm0:60', 'c0:7=1']) assert.equal(reachesOthers(c), false, c);
});
test('the example pad of the films sends what the help recommends', () => {
  const { SENDS } = require('../tools/record/scenes');
  assert.equal(new Set(SENDS.map(([c]) => c)).size, SENDS.length);
  for (const [c, text] of SENDS) assert.deepEqual([codeText(c), reachesOthers(c)], [text, false]);
});
test('auto-repeat is no new press, a lost release is', () => {
  let now = 0;
  const d = new KeyboardDecoder(() => now);
  assert.equal(d.push(key(0x64)).length, 1);
  for (now = 1000; now < 6000; now += 33) assert.equal(d.push(key(0x64)).length, 0);
  now += 2000;
  assert.equal(d.push(key(0x64)).length, 1);
});
test('a key that sends only a modifier fires once, a modifier used in a combination does not', () => {
  const d = new KeyboardDecoder(() => 0);
  d.push(key(0x1d, false, { vk: 0x11 }));
  assert.deepEqual(brief(d.push(key(0x1d, true, { vk: 0x11 }))), ['k0:1d down', 'k0:1d up']);
  d.push(key(0x1d, false, { vk: 0x11 }));
  d.push(key(0x1e)); d.push(key(0x1e, true));
  assert.deepEqual(d.push(key(0x1d, true, { vk: 0x11 })), []);
});
test('a modifier whose release got lost is forgotten after a minute', () => {
  let now = 0;
  const d = new KeyboardDecoder(() => now);
  d.push(key(0x1d, false, { vk: 0x11 }));
  now = 61000;
  assert.equal(d.push(key(0x1e))[0].code, 'k0:1e');
});
test('fake shifts and key overrun are no keys; extended and media keys have codes of their own', () => {
  const d = new KeyboardDecoder(() => 0);
  assert.deepEqual(d.push({ make: 0x2a, flags: 2, vk: 0xff }), []);
  assert.deepEqual(d.push({ make: 0xff, flags: 0, vk: 0x41 }), []);
  assert.deepEqual(d.push(key(0x1e, true)), [], 'a release without a press');
  assert.equal(d.push(key(0x48, false, { vk: 0x26, e0: true }))[0].text, 'Up');
  assert.equal(d.push(key(0x48, false, { vk: 0x26 }))[0].text, 'Num 8');
  const media = d.push({ make: 0, flags: 0, vk: 0xaf })[0];
  assert.deepEqual([media.code, media.text, validCode(media.code)], ['k0:100af', 'Volume up', true]);
  d.reset();
  assert.equal(d.held.size, 0);
});
test('key names: letters by language, F13 to F24, unknown', () => {
  assert.equal(keyName(0x59, 0x2c), 'Y');
  assert.equal(keyName(null, 0x2c), 'Z');
  assert.deepEqual([0x64, 0x6e, 0x76, 0x3b, 0x57].map((s) => keyName(null, s)), ['F13', 'F23', 'F24', 'F1', 'F11']);
  assert.equal(keyName(0x87, 0x10087), 'F24');
  assert.equal(keyName(null, 0x7e), 'Key 7e');
});
test('HID reports: press, release by an empty report, change without one, media names', () => {
  const d = new HidDecoder(0x0c);
  const [up] = d.push(Buffer.from([1, 0xe9, 0]));
  assert.deepEqual([up.code, up.text, up.phase], ['hc:01 e9', 'Volume up', 'down']);
  assert.deepEqual(brief(d.push(Buffer.from([1, 0xea, 0]))), ['hc:01 e9 up', 'hc:01 ea down']);
  assert.deepEqual(brief(d.push(Buffer.from([1, 0, 0]))), ['hc:01 ea up']);
  assert.deepEqual(d.push(Buffer.from([1, 0, 0])), []);
  assert.deepEqual(d.push(Buffer.alloc(0)), []);
  d.reset();
});
const dock = (key, state = 0, id = []) => { const b = Buffer.alloc(512); b.write('ACK', 0); b.write('OK', 5); b[9] = key; b[10] = state; return Buffer.concat([Buffer.from(id), b]); };
test('Stream Dock without releases: every report is a press, whatever byte 10 says', () => {
  for (const state of [0, 1]) {
    const d = new HidDecoder(0xffa0);
    const all = [1, 1, 2, 0x90, 0x90].flatMap((k) => d.push(dock(k, state)));
    assert.deepEqual(brief(all), ['01', '01', '02', '90', '90'].map((k) => `hffa0:41 43 4b ${k} down`));
    assert.ok(all.every((e) => validCode(e.code)));
  }
});
test('Stream Dock with releases: one press is one key, also while others are held', () => {
  const d = new HidDecoder(0xffa0);
  const all = [[1, 1], [2, 1], [1, 0], [0x90, 0], [0x90, 0], [0, 0], [1, 1]].flatMap(([k, s]) => d.push(dock(k, s, [0])));
  assert.deepEqual(brief(all).map((x) => x.slice(15)), ['01 down', '02 down', '01 up', '90 down', '90 down', '02 up', '01 down']);
});
test('MIDI messages', () => {
  assert.deepEqual(decodeMidi([0x90, 11, 127]), { code: 'm0:11', phase: 'down', value: 127, text: 'Note 11' });
  assert.equal(decodeMidi([0x90, 11, 0]).phase, 'up');
  assert.equal(decodeMidi([0x80, 11, 64]).phase, 'up');
  assert.deepEqual(decodeMidi([0xb1, 104, 0]), { code: 'c1:104', phase: 'value', value: 0, text: 'CC 104 = 0' });
  assert.equal(decodeMidi([0xc2, 5]).code, 'p2:5');
  assert.equal(decodeMidi([0xe0, 0, 64]).code, 'b0:0');
  for (const bad of [null, [], [0xf8], [0xf0, 1, 2], [0x90, 1], [0xa0, 1, 2]]) assert.equal(decodeMidi(bad), null);
});
test('stored codes: names and check', () => {
  assert.equal(codeText('k5:1e'), 'Ctrl+Alt+A');
  assert.equal(codeText('m0:11'), 'Note 11');
  assert.equal(codeText('c1:20=65'), 'CC 20 = 65 (Ch 2)');
  assert.equal(codeText('hc:01 e9'), 'Volume up');
  assert.equal(codeText('hff00:02 11'), 'HID 02 11');
  for (const bad of ['', 'x', 'k0', 'm0:1111', '__proto__', null, `hff00:${'00 '.repeat(20)}00`]) assert.equal(validCode(bad), false);
});
test('HID reports with releases: a key that is still held is no new press', () => {
  const vendor = new HidDecoder(0xff00);
  const push = (...b) => brief(vendor.push(Buffer.from(b))).filter((x) => x.endsWith('down'));
  push(0, 1); push(0, 0); // from here on the pad is known to send releases
  assert.deepEqual([push(0, 1), push(0, 3), push(0, 1), push(0, 1)], [['hff00:00 01 down'], ['hff00:00 03 down'], [], []]);
  push(0, 0);
  assert.equal(push(0, 1).length, 1);
  const media = new HidDecoder(0x0c);
  assert.equal(media.push(Buffer.from([1, 0xe9, 0])).length, 1);
  assert.deepEqual(media.push(Buffer.from([1, 0xe9, 0])), []);
  const silent = new HidDecoder(0xff00);
  for (let i = 0; i < 2; i++) assert.equal(brief(silent.push(Buffer.from([0, 5]))).length, 1, 'a pad that never sends a release');
});
