'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/core/model');
const layouts = require('../src/core/layouts');
const launchpad = require('../src/core/launchpad');

const PAD = { kind: 'hid', container: 'c1', vid: 0x1189, pid: 0x8890, name: 'Pad' };
const ID = 'hid:1189:8890';
const fresh = (layoutId = 'keys-12') => { const c = model.empty(); model.addDevice(c, PAD, { layoutId }); return c; };
const refuses = (fn, text) => assert.throws(fn, (e) => e instanceof model.ModelError && (!text || text.test(e.message)));

test('every layout: unique ids and places inside the grid, knobs complete', () => {
  assert.equal(new Set(layouts.LAYOUTS.map((l) => l.id)).size, layouts.LAYOUTS.length);
  for (const l of [...layouts.LAYOUTS, layouts.custom({ cols: 2, rows: 1, knobs: 5 })]) {
    assert.equal(new Set(l.tiles.map((t) => t.id)).size, l.tiles.length, l.id);
    const c = model.load({ schemaVersion: 3, devices: [{ id: 'hid:0001:0001', layoutId: l.id, custom: { cols: 2, rows: 1, knobs: 5 } }] });
    for (const t of l.tiles) {
      assert.ok(t.x >= 0 && t.x < l.cols && t.y >= 0 && t.y < l.rows, `${l.id} ${t.id}`);
      model.setKey(c, 'hid:0001:0001', t.id, { label: 'x' });
      assert.equal(model.keyOf(model.load(c), 'hid:0001:0001', t.id).label, 'x', `${l.id} ${t.id} survives saving`);
    }
    const places = l.tiles.map((t) => `${t.x}:${t.y}:${t.part === 'left' || t.part === 'push' || t.part === 'right' ? t.part : ''}`);
    assert.equal(new Set(places).size, places.length, l.id);
  }
});
test('suggested layout: USB ids, names, never a guess for a plain "Keyboard"', () => {
  const s = (d) => layouts.suggest({ kind: 'hid', ...d });
  assert.equal(s({ vid: 0x8089, pid: 9 }), 'sayo-o3c');
  assert.equal(s({ vid: 0x6602, pid: 0x1000 }), 'stream-dock-n3');
  assert.equal(s({ name: '16 Key Knob Macro Pad' }), 'keys-16-knobs');
  assert.equal(s({ name: '16-Key' }), 'keys-16');
  assert.equal(s({ name: 'USB Keyboard' }), 'custom');
  assert.equal(s({}), 'custom');
  assert.equal(layouts.suggest({ kind: 'midi', name: 'MIDIIN2 (LPMiniMK3 MIDI)' }), 'launchpad-mk3');
  assert.equal(layouts.suggest({ kind: 'midi', name: 'Launchpad Mini' }), 'launchpad-mk1');
  assert.equal(layouts.suggest({ kind: 'midi', name: 'nanoKONTROL' }), 'custom');
  assert.equal(layouts.suggest(), 'custom');
});
test('pads: same kind twice, other socket, two that cannot be told apart', () => {
  const c = fresh();
  const second = { ...PAD, container: 'c2' };
  assert.equal(model.match(c, second, new Set([ID])), null, 'the first one is plugged in');
  assert.equal(model.match(c, second).id, ID, 'the only free one moved');
  assert.equal(model.addDevice(c, second), `${ID}#2`);
  assert.equal(model.match(c, second).id, `${ID}#2`);
  assert.equal(model.match(c, { ...PAD, container: 'c3' }), null, 'both are free: the user decides');
  assert.equal(model.match(c, { kind: 'midi', port: 'X' }), null);
  model.addDevice(c, { kind: 'midi', port: 'X', name: 'X' });
  assert.equal(model.match(c, { kind: 'midi', port: 'X' }).id, 'midi:X');
  refuses(() => model.addDevice(c, { kind: 'midi', port: 'X', name: 'X' }), /already/);
  while (c.devices.length < model.LIMITS.devices) model.addDevice(c, PAD);
  refuses(() => model.addDevice(c, PAD), /No more/);
});
test('a Launchpad knows its 80 keys at once; the codes are those of the manuals', () => {
  for (const [name, id] of [['LPMiniMK3', 'launchpad-mk3'], ['Launchpad Mini', 'launchpad-mk1']]) {
    const c = model.empty();
    const d = model.device(c, model.addDevice(c, { kind: 'midi', port: name, name }));
    assert.equal(d.layoutId, id);
    assert.equal(new Set(Object.values(d.bindings).map((b) => b.tile)).size, 80);
  }
  const mk3 = launchpad.bindings('mk3'), mk1 = launchpad.bindings('mk1');
  assert.deepEqual([mk3['m0:11'], mk3['m0:81'], mk3['m0:18'], mk3['c0:91']], ['k56', 'k0', 'k63', 't0']);
  assert.deepEqual([mk1['m0:0'], mk1['m0:8'], mk1['m0:119'], mk1['c0:104']], ['k0', 's0', 'k63', 't0']);
});
test('Launchpad lights', () => {
  assert.deepEqual(launchpad.led('mk3', 'm0:11', 'red'), [0xf0, 0, 0x20, 0x29, 2, 0x0d, 3, 3, 11, 127, 29, 29, 0xf7]);
  assert.deepEqual(launchpad.led('mk1', 'm0:0', 'red'), [0x90, 0, 15]);
  assert.deepEqual(launchpad.led('mk1', 'c0:104', 'lime'), [0xb0, 104, 60]);
  assert.deepEqual(launchpad.led('mk1', 'm0:0', undefined), [0x90, 0, 12]);
  assert.equal(launchpad.led('mk3', 'k0:1e', 'red'), null);
  assert.equal(launchpad.led('mk3', null, 'red'), null);
  for (const m of ['mk1', 'mk3']) for (const msg of [...launchpad.open(m), ...launchpad.close(m), ...Object.keys(launchpad.COLORS).map((c) => launchpad.led(m, 'm0:5', c))]) for (const b of msg.slice(1, msg[0] === 0xf0 ? -1 : undefined)) assert.ok(b >= 0 && b < 128);
});
test('learning: one code per key, one key per code, unknown keys and codes refused', () => {
  const c = fresh();
  assert.equal(model.bind(c, ID, 'k0', 'k0:64', 'F13'), null);
  assert.equal(model.bind(c, ID, 'k1', 'k0:64'), 'k0');
  model.bind(c, ID, 'k1', 'k0:65');
  assert.deepEqual(model.device(c, ID).bindings, { 'k0:65': { tile: 'k1', text: 'F14' } });
  assert.equal(model.codeOf(model.device(c, ID), 'k1'), 'k0:65');
  refuses(() => model.bind(c, ID, 'k12', 'k0:66'), /does not exist/);
  refuses(() => model.bind(c, ID, 'k0', 'nonsense'), /cannot be learned/);
  refuses(() => model.bind(c, 'hid:0:0', 'k0', 'k0:66'), /no longer/);
  model.unbind(c, ID, 'k1');
  assert.deepEqual(model.device(c, ID).bindings, {});
});
test('keys: only known fields and values are stored, an empty key is none', () => {
  const c = fresh();
  model.setKey(c, ID, 'k0', { label: ` a\n${'x'.repeat(99)}`, url: ' http://x ', mode: 'evil', method: 'DELETE', color: 'constructor', guard: 7, confirm: 'yes', trigger: 'x', extra: 1, body: 5 });
  assert.deepEqual(model.keyOf(c, ID, 'k0'), { label: `a ${'x'.repeat(38)}`, url: 'http://x', body: '5' });
  const full = { label: 'l', mode: 'open', url: 'http://x', method: 'POST', body: 'b', profile: 'p', color: 'red', pushColor: 'blue', trigger: 'value', guard: 0, confirm: true };
  const { trigger, ...rest } = full;
  assert.deepEqual(model.cleanKey(full), rest, 'a page or a second press does not go with "while turned"');
  assert.equal(model.cleanKey({ url: 'http://x', trigger }).trigger, 'value');
  model.swapKeys(c, ID, 'k0', 'k1');
  assert.equal(model.keyOf(c, ID, 'k0'), null);
  assert.equal(model.keyOf(c, ID, 'k1').url, 'http://x');
  model.setColor(c, ID, ['k1', 'k2'], 'color', 'red');
  assert.deepEqual([model.keyOf(c, ID, 'k1').color, model.keyOf(c, ID, 'k2').color], ['red', 'red']);
  model.setColor(c, ID, ['k2'], 'color', '');
  assert.equal(model.keyOf(c, ID, 'k2'), null);
  refuses(() => model.setColor(c, ID, ['k1'], 'url', 'x'));
  for (const bad of [null, 1, [], 'x']) assert.equal(model.cleanKey(bad), null);
});
test('a smaller layout keeps the commands for later', () => {
  const c = fresh('keys-16');
  model.setKey(c, ID, 'k15', { url: 'http://x' });
  model.updateDevice(c, ID, { layoutId: 'custom', custom: { cols: 99, rows: -1, knobs: 'x' }, name: '', container: 'c9' });
  const d = model.device(c, ID);
  assert.deepEqual([d.custom, d.name, d.container], [{ cols: 16, rows: 1, knobs: 0 }, 'Pad', 'c9']);
  model.updateDevice(c, ID, { layoutId: 'keys-16' });
  assert.equal(model.keyOf(model.load(c), ID, 'k15').url, 'http://x');
  refuses(() => model.updateDevice(c, ID, { layoutId: 'nope' }), /Unknown/);
  model.removeDevice(c, ID);
  assert.deepEqual([c.devices, c.profiles[0].keys], [[], {}]);
});
test('profiles: copy, empty, rename with the keys that point to it, delete, names', () => {
  const c = fresh();
  model.setKey(c, ID, 'k0', { url: 'http://a' });
  model.addProfile(c, ' Contest ');
  model.setKey(c, ID, 'k0', { mode: 'profile', profile: 'Standard' });
  model.renameProfile(c, 'Standard', 'Home');
  assert.equal(model.keyOf(c, ID, 'k0').profile, 'Home');
  model.renameProfile(c, 'Contest', 'Contest');
  model.addProfile(c, '__proto__', false);
  assert.deepEqual([c.activeProfile, model.activeProfile(c).keys], ['__proto__', {}]);
  assert.equal(model.load(c).activeProfile, '__proto__');
  refuses(() => model.addProfile(c, 'Home'), /taken/);
  refuses(() => model.addProfile(c, '  '), /enter a name/);
  refuses(() => model.renameProfile(c, 'x', 'y'), /no profile/);
  refuses(() => model.switchProfile(c, 'x'), /no profile/);
  refuses(() => model.removeProfile(c, 'x'), /no profile/);
  model.removeProfile(c, '__proto__');
  assert.equal(c.activeProfile, 'Home');
  model.switchProfile(c, 'Contest');
  model.removeProfile(c, 'Home');
  refuses(() => model.removeProfile(c, 'Contest'), /last/);
  while (c.profiles.length < model.LIMITS.profiles) model.addProfile(c, `p${c.profiles.length}`, false);
  refuses(() => model.addProfile(c, 'one more'), /No more/);
});
test('load: garbage in every place gives a valid configuration; newer and foreign files are refused', () => {
  for (const bad of [null, [], 'x', 5]) refuses(() => model.load(bad));
  refuses(() => model.load({ schemaVersion: 4 }), /newer/);
  const c = model.load({ schemaVersion: 3, activeProfile: 'x', settings: 5, devices: [null, 5, { id: 'evil' }, { id: ID, vid: 'x', pid: 1e9, bindings: { 'k0:1e': { tile: 'k0' }, bad: { tile: 'k0' }, 'k0:1f': { tile: '__proto__' } } }, { id: ID }],
    profiles: [null, {}, { name: 'A', keys: 5 }, { name: 'A' }, { name: 'B', keys: { evil: {}, [ID]: { k0: { url: 'http://x' }, '../x': { url: 'y' } } } }] });
  assert.deepEqual(c.devices.map((d) => [d.id, d.vid, d.pid, Object.keys(d.bindings)]), [[ID, 0, 0, ['k0:1e']]]);
  assert.deepEqual([c.profiles.map((p) => p.name), c.activeProfile, c.profiles[1].keys], [['A', 'B'], 'A', { [ID]: { k0: { url: 'http://x' } } }]);
  assert.deepEqual(model.load(structuredClone(c)), c, 'loading what was saved changes nothing');
  assert.deepEqual(c.settings, { language: null, tray: true, autostart: false, sound: false, notify: true });
});
test('schema 1 and 2: commands stay, MIDI keys stay learned, different key orders of profiles are brought together', () => {
  const v1 = model.load({ version: 1, devices: { '1189:8890:My_Pad': { layoutId: 'keypad-12', bindings: { 'k0:4': 0 }, keys: { 0: { label: 'A', url: 'http://a', method: 'POST', body: 'b', mode: 'open' }, 99: null } } } });
  assert.deepEqual([v1.devices[0].id, v1.devices[0].name, v1.devices[0].layoutId, v1.devices[0].bindings], [ID, 'My Pad', 'keys-12', {}]);
  assert.deepEqual(model.keyOf(v1, ID, 'k0'), { label: 'A', url: 'http://a', method: 'POST', body: 'b', mode: 'open' });
  const pad = (bindings, keys) => ({ devices: { 'ffff:0001:Launchpad_Mini': { layoutId: 'launchpad-mini', bindings, keys } } });
  const v2 = model.load({ version: 2, activeProfile: 'B', profiles: { A: pad({ 'm0:1': 5, 'c0:104': 64 }, { 5: { url: 'http://five', color: 5 }, 64: { url: 'http://top' } }), B: pad({ 'm0:1': 7 }, { 7: { url: 'http://seven' } }) } });
  assert.deepEqual(v2.profiles.map((p) => p.name), ['A', 'B']);
  const id = 'midi:Launchpad_Mini';
  assert.deepEqual(Object.fromEntries(Object.entries(v2.devices[0].bindings).map(([c, b]) => [c, b.tile])), { 'm0:1': 'k7', 'c0:104': 't0' });
  assert.deepEqual(v2.profiles[0].keys[id], { k7: { url: 'http://five', color: 'red' }, t0: { url: 'http://top' } });
  assert.equal(v2.profiles[1].keys[id].k7.url, 'http://seven');
  assert.equal(model.load({}).activeProfile, 'Standard');
  assert.equal(model.load({ version: 2, activeProfile: 'x', profiles: { K: { devices: { 'a:b': 5, '0001:0002:k': { layoutId: 'macropad-3knob', keys: { 3: { url: 'http://k' } } } } } } }).profiles[0].keys['hid:0001:0002'].n0p.url, 'http://k');
});
test('profile files: to another computer and back, old format, name made unique, refused ones change nothing', () => {
  const c = fresh();
  model.setKey(c, ID, 'k0', { url: 'http://a' });
  model.bind(c, ID, 'k0', 'k0:64', 'F13');
  const file = JSON.parse(JSON.stringify(model.exportProfile(c, 'Standard')));
  assert.equal(file.devices[0].container, '');
  const other = model.empty();
  assert.equal(model.importProfile(other, file), 'Standard-2');
  assert.deepEqual([other.activeProfile, other.devices.length, model.keyOf(other, ID, 'k0').url], ['Standard-2', 1, 'http://a']);
  assert.equal(model.importProfile(other, file), 'Standard-3');
  assert.equal(other.devices.length, 1);
  assert.equal(model.importProfile(other, { bumblebxxfire: 1, profile: 'Old', data: { devices: { '0001:0002:x': { layoutId: 'keypad-16', keys: { 1: { url: 'http://o' } } } } } }), 'Old');
  const before = JSON.stringify(other);
  for (const bad of [null, {}, { bumblebxxfire: 1 }, { bumblebxxfire: 9 }]) refuses(() => model.importProfile(other, bad), /not a profile/);
  refuses(() => model.importProfile(other, { ...file, schemaVersion: 99 }), /newer/);
  refuses(() => model.exportProfile(c, 'x'), /no profile/);
  assert.equal(JSON.stringify(other), before);
});
test('the other Launchpad picture brings its own keys, the commands stay', () => {
  const c = model.empty();
  const id = model.addDevice(c, { kind: 'midi', port: 'Launchpad', name: 'Launchpad' }, { layoutId: 'launchpad-mk1' });
  model.setKey(c, id, 'k0', { url: 'http://x' });
  model.updateDevice(c, id, { layoutId: 'launchpad-mk3' });
  const d = model.device(c, id);
  assert.deepEqual([model.codeOf(d, 'k0'), model.codeOf(d, 't0'), Object.keys(d.bindings).length, model.keyOf(c, id, 'k0').url], ['m0:81', 'c0:91', 80, 'http://x']);
  for (const layoutId of ['launchpad-mk1', 'custom', 'launchpad-mk3']) model.updateDevice(c, id, { layoutId });
  assert.equal(model.codeOf(d, 'k0'), 'm0:81', 'also with another picture in between');
  model.bind(c, id, 'k0', 'm0:5');
  model.updateDevice(c, id, { layoutId: 'launchpad-mk3', name: 'New' });
  assert.equal(model.codeOf(d, 'k0'), 'm0:5', 'the same picture keeps what was learned');
});
test('a profile file without its version is refused, a made up socket is forgotten', () => {
  const c = fresh();
  const file = model.exportProfile(c, 'Standard');
  delete file.schemaVersion;
  refuses(() => model.importProfile(c, file), /not a profile/);
  c.devices[0].container = 'built-in:1:2';
  assert.equal(model.load(c).devices[0].container, '');
});
