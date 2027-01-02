'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Hub } = require('../src/core/hub');
const model = require('../src/core/model');

const PAD = { key: 'a', kind: 'hid', container: 'a', vid: 0x1189, pid: 0x8890, name: 'Pad' };
const ID = 'hid:1189:8890';
const tick = () => new Promise((r) => setImmediate(r));

/** A hub with a clock, calls and a page that the test holds in its hands. */
function rig({ layoutId = 'keys-3-knob', pad = PAD, config = model.empty(), save = () => {} } = {}) {
  const r = { now: 1000, calls: [], out: [], midi: [], waits: [], later: [], heard: [] };
  r.hub = new Hub({
    config, save, now: () => r.wall ?? r.now, clock: () => r.now, wait: (ms) => new Promise((done) => r.waits.push({ ms, done })), later: (fn, ms) => r.later.push({ fn, ms }),
    run: (key, vars) => new Promise((done, fail) => r.calls.push({ key, vars, done: (x = {}) => done({ ok: true, url: key.url, status: 200, error: null, ms: 1, ...x }), fail })),
    midi: (port, messages) => r.midi.push([port, messages]), listen: (keys) => { r.heard = keys; }, discover: (on) => { r.looking = on; }, publish: (name, data) => r.out.push([name, data]),
  });
  r.states = () => r.out.filter(([n]) => n === 'state').map(([, e]) => `${e.tile} ${e.state}`);
  r.last = (name) => (r.out.findLast(([n]) => n === name) || [])[1];
  if (pad) { if (pad.kind === 'midi') r.hub.midiPorts([{ name: pad.name }]); else r.hub.hidDevices([pad]); r.id = r.hub.change('addDevice', [pad.key, { layoutId }]); }
  r.press = (code, key = 'a') => { for (const phase of ['down', 'up']) r.hub.hidInput({ key, event: { code, phase, text: code } }); };
  r.key = (tile, k, code) => { r.hub.change('setKey', [r.id, tile, k]); if (code) r.hub.bind(r.id, tile, code, code); };
  return r;
}

test('one press is one call, with its values; the answer colours the key', async () => {
  const r = rig();
  r.key('k0', { url: 'http://x', label: 'Beam' }, 'k0:64');
  r.press('k0:64');
  assert.equal(r.calls.length, 1);
  assert.deepEqual([r.calls[0].vars.key, r.calls[0].vars.device, r.calls[0].vars.label, r.calls[0].vars.count, r.calls[0].vars.percent], ['k0', 'Pad', 'Beam', 1, 100]);
  r.calls[0].done(); await tick();
  r.now += 500; r.press('k0:64');
  r.calls[1].done({ ok: false, error: 'HTTP 404' }); await tick();
  assert.deepEqual(r.states(), ['k0 running', 'k0 ok', 'k0 running', 'k0 failed']);
  assert.equal(r.last('state').count, 2);
});
test('bouncing switches, own guard time, and knobs that may turn fast', () => {
  const r = rig();
  r.key('k0', { url: 'http://x' }, 'k0:64'); r.key('k1', { url: 'http://x', guard: 1000 }, 'k0:65'); r.key('n0r', { url: 'http://x' }, 'k0:66');
  r.press('k0:64'); r.now += 20; r.press('k0:64'); r.now += 200; r.press('k0:64');
  assert.equal(r.calls.length, 2);
  r.press('k0:65'); r.now += 900; r.press('k0:65'); r.now += 200; r.press('k0:65');
  assert.equal(r.calls.length, 4);
  r.press('k0:66'); r.press('k0:66'); r.press('k0:66');
  assert.equal(r.calls.length, 7);
});
test('a hanging device: presses are refused, never queued; other keys go on', async () => {
  const r = rig();
  r.key('n0r', { url: 'http://x' }, 'k0:66'); r.key('k0', { url: 'http://y' }, 'k0:64');
  for (let i = 0; i < 9; i++) r.press('k0:66');
  assert.equal(r.calls.length, 4);
  assert.equal(r.states().filter((s) => s === 'n0r busy').length, 5);
  r.press('k0:64');
  assert.equal(r.calls.length, 5);
  for (const c of r.calls) c.fail(new Error('boom'));
  await tick();
  assert.deepEqual([r.hub.engine.total, r.hub.engine.running.size], [0, 0]);
  assert.equal(r.last('state').error, 'boom');
  r.press('k0:66');
  assert.equal(r.calls.length, 6);
});
test('locked, no command, unknown signal, unknown pad: nothing fires', () => {
  const r = rig();
  r.key('k0', { url: 'http://x' }, 'k0:64'); r.key('k1', { label: 'only a name' }, 'k0:65');
  r.hub.setPaused(true); r.press('k0:64'); r.hub.setPaused(false);
  r.press('k0:65'); r.press('k0:70'); r.press('k0:64', 'someone else');
  assert.equal(r.calls.length, 0);
  assert.deepEqual(r.states(), ['k0 paused', 'k1 empty']);
  assert.equal(r.last('snapshot').paused, false);
});
test('dangerous key: second press within 3 s fires, later it only arms again, locking disarms', async () => {
  const r = rig();
  r.key('k0', { url: 'http://x', confirm: true }, 'k0:64');
  r.press('k0:64'); r.now += 2000; r.press('k0:64');
  assert.equal(r.calls.length, 1);
  r.now += 1000; r.press('k0:64');
  r.waits.shift().done(); await tick();
  assert.ok(r.hub.engine.armed.size, 'the end of the first wait does not disarm the second');
  r.now += 3500; r.waits.shift().done(); await tick();
  assert.equal(r.states().at(-1), 'k0 idle');
  r.press('k0:64');
  assert.equal(r.calls.length, 1);
  r.hub.setPaused(true); r.hub.setPaused(false); r.now += 500; r.press('k0:64');
  assert.equal(r.calls.length, 1);
});
test('set up: a press chooses the key and fires nothing', () => {
  const r = rig();
  r.key('k0', { url: 'http://x' }, 'k0:64');
  r.hub.setMode('edit'); r.press('k0:64');
  assert.deepEqual([r.calls.length, r.last('pick')], [0, { id: ID, tile: 'k0' }]);
  r.hub.setMode('live'); r.press('k0:64');
  assert.equal(r.calls.length, 1);
});
test('learning a whole pad: in order, the same key twice, skip, other pads do not disturb', () => {
  const r = rig();
  r.key('k0', { url: 'http://x' }, 'k0:10');
  r.hub.engine.startLearning(ID, ['k0', 'k1', 'nope', 'n0l', 'n0p']);
  assert.deepEqual([r.last('learn').tile, r.last('learn').of], ['k0', 4]);
  r.press('k0:64', 'someone else'); r.press('k0:64'); r.now += 300; r.press('k0:64');
  assert.deepEqual([r.last('learn').tile, r.last('learn').twice], ['k1', true]);
  assert.equal(r.hub.swallows('a', []), true);
  r.hub.engine.skipLearning(); r.now += 300; r.press('k0:65'); r.now += 300; r.press('k0:66');
  assert.equal(r.last('learn'), null);
  const b = r.hub.config.devices[0].bindings;
  assert.deepEqual(Object.entries(b).map(([c, x]) => `${c} ${x.tile}`), ['k0:64 k0', 'k0:65 n0l', 'k0:66 n0p']);
  assert.equal(r.calls.length, 0);
  assert.equal(r.hub.swallows('a', [{ code: 'k0:64' }]), true);
  assert.equal(r.hub.swallows('a', [{ code: 'k0:1e' }]), false, 'keys without a command may be typed');
  assert.equal(r.hub.swallows('x', [{ code: 'k0:64' }]), false);
  r.hub.engine.startLearning(ID, []); r.hub.engine.startLearning('hid:0:0', ['k0']);
  assert.equal(r.hub.engine.learning, null);
  r.hub.engine.startLearning(ID, ['k0']); r.hub.hidDevices([]);
  assert.equal(r.hub.engine.learning, null, 'unplugged');
});
test('learning tells which keys were heard, the snapshot which ones other programs get too', () => {
  const r = rig();
  r.hub.engine.startLearning(ID, ['k0', 'k1', 'k2']);
  r.press('k0:1e'); r.now += 300; r.press('k0:64');
  assert.deepEqual(r.last('learn').heard, ['k0', 'k1']);
  assert.deepEqual(r.hub.snapshot().devices[0].loud.map((x) => x.tile), ['k0']);
  r.hub.engine.startLearning(ID, ['k0']);
  assert.deepEqual(r.last('learn').heard, [], 'a new round starts empty');
});
test('MIDI: buttons fire on press only, a controller sends its newest value', async () => {
  const r = rig({ pad: { key: 'port:M', kind: 'midi', name: 'M' }, layoutId: 'custom' });
  const send = (...b) => r.hub.midiInput('M', b);
  r.key('k0', { url: 'http://n' }, 'm0:1'); r.key('k1', { url: 'http://c' }, 'c0:5'); r.key('k2', { url: 'http://v', trigger: 'value' }, 'c0:7');
  send(0x90, 1, 99); send(0x90, 1, 0); send(0xb0, 5, 127); send(0xb0, 5, 0); send(0xf8);
  assert.deepEqual(r.calls.map((c) => c.key.url), ['http://n', 'http://c']);
  for (const v of [10, 20, 30, 64]) send(0xb0, 7, v);
  assert.equal(r.calls.length, 3);
  r.calls[2].done(); await tick();
  r.waits.shift().done(); await tick();
  assert.deepEqual(r.calls.slice(2).map((c) => c.vars.value), [10, 64]);
  assert.equal(r.calls[3].vars.percent, 50);
  r.hub.setPaused(true); send(0xb0, 7, 1);
  assert.equal(r.states().at(-1), 'k2 paused');
});
test('endless MIDI knob: left and right are learned by their values', () => {
  const r = rig({ pad: { key: 'port:M', kind: 'midi', name: 'M' }, layoutId: 'custom' });
  r.hub.change('updateDevice', [r.id, { custom: { cols: 1, rows: 1, knobs: 1 } }]);
  r.hub.engine.startLearning(r.id, ['n0l', 'n0r']);
  r.hub.midiInput('M', [0xb0, 9, 127]); r.now += 300; r.hub.midiInput('M', [0xb0, 9, 1]);
  assert.deepEqual(Object.keys(r.hub.config.devices[0].bindings), ['c0:9=127', 'c0:9=1']);
  r.hub.change('setKey', [r.id, 'n0l', { url: 'http://left' }]); r.hub.change('setKey', [r.id, 'n0r', { url: 'http://right' }]);
  for (const v of [127, 127, 1]) r.hub.midiInput('M', [0xb0, 9, v]);
  assert.deepEqual(r.calls.map((c) => c.key.url), ['http://left', 'http://left', 'http://right']);
});
test('a key changes the profile; a profile that is gone fails visibly', () => {
  const r = rig();
  r.key('k0', { mode: 'profile', profile: 'B' }, 'k0:64');
  r.press('k0:64');
  assert.equal(r.last('state').state, 'failed');
  r.hub.change('addProfile', ['B']); r.hub.change('switchProfile', ['Standard']);
  r.now += 1000; r.press('k0:64');
  assert.deepEqual([r.hub.config.activeProfile, r.last('state').state], ['B', 'ok']);
});
test('pads come and go: found by the other socket, twins, unplugged while adding, replug', () => {
  const r = rig();
  assert.deepEqual(r.heard, ['a']);
  r.hub.hidDevices([]);
  assert.equal(r.last('snapshot').devices[0].online, false);
  r.hub.hidDevices([{ ...PAD, key: 'b', container: 'b' }]);
  assert.deepEqual([r.heard, r.hub.config.devices[0].container], [['b'], 'a'], 'used, but its own socket is not forgotten');
  r.hub.hidDevices([{ ...PAD, key: 'x', container: 'x' }, { ...PAD, key: 'b', container: 'b' }]);
  assert.equal(r.hub.idOf.get('b'), ID, 'the one that is in use stays, whatever comes first');
  assert.equal(r.hub.idOf.has('x'), false);
  r.hub.change('addDevice', ['x', {}]);
  assert.equal(r.hub.config.devices.length, 2);
  r.hub.hidDevices([{ ...PAD, key: 'y', container: 'y' }]);
  assert.deepEqual(r.last('snapshot').present[0].twins.length, 2);
  r.hub.replug('y', ID);
  assert.equal(r.hub.idOf.get('y'), ID);
  assert.throws(() => r.hub.replug('zz', ID), /unplugged/);
  assert.throws(() => r.hub.change('addDevice', ['zz', {}]), /unplugged/);
  assert.throws(() => r.hub.change('addDevice', ['y', {}]), /already/);
});
test('looking for a pad tells the device, never the key', () => {
  const r = rig();
  r.hub.found({ key: 'n' });
  assert.equal(r.last('found'), undefined);
  r.hub.discover(true); r.hub.found({ key: 'a' });
  assert.equal(r.last('found'), undefined, 'it is in the list already');
  r.hub.found({ key: 'n' }); r.hub.midiInput('New', [0x90, 1, 0]);
  assert.deepEqual([r.last('found'), r.looking], [{ key: 'n' }, true]);
  r.hub.midiInput('New', [0x90, 1, 5]);
  assert.deepEqual(r.last('found'), { key: 'port:New' });
});
test('undo, and changes that cannot be saved are not made', () => {
  let full = false;
  const r = rig({ save: () => { if (full) throw Object.assign(new Error('no space'), { code: 'ENOSPC' }); } });
  r.key('k0', { url: 'http://1' }); r.key('k0', { url: 'http://2' });
  r.hub.change('setSettings', [{ language: 'de' }]);
  assert.equal(r.hub.undo(), true);
  assert.deepEqual([model.keyOf(r.hub.config, ID, 'k0').url, r.hub.config.settings.language], ['http://1', 'de']);
  full = true;
  assert.throws(() => r.hub.change('setKey', [ID, 'k0', null]), /no space/);
  assert.equal(model.keyOf(r.hub.config, ID, 'k0').url, 'http://1');
  r.hub.engine.startLearning(ID, ['k0']); r.press('k0:64');
  assert.match(r.last('notice').text, /could not be saved/);
  r.hub.hidDevices([{ ...PAD, key: 'q', container: 'q' }]);
  assert.equal(r.hub.idOf.get('q'), ID, 'the keys work although the socket could not be noted');
  full = false;
  while (r.hub.undo());
  assert.equal(r.hub.config.devices.length, 0);
});
test('only listed changes are possible from the page', () => {
  const r = rig();
  for (const name of ['load', 'constructor', '__proto__', 'bind', 'importProfile']) assert.throws(() => r.hub.change(name, []), /Not allowed/);
  assert.throws(() => r.hub.change('setKey', 'x'), /Not allowed/);
});
test('backup and profile files go through the hub', () => {
  const r = rig();
  r.key('k0', { url: 'http://1' });
  const file = r.hub.exportProfile('Standard'), all = structuredClone(r.hub.config);
  assert.equal(r.hub.importProfile(file), 'Standard-2');
  r.hub.restore(all);
  assert.deepEqual(r.hub.config.profiles.map((p) => p.name), ['Standard']);
  assert.throws(() => r.hub.restore({ schemaVersion: 99 }), /newer/);
  const f = Hub.facts();
  assert.ok(f.layouts.length > 8 && f.colors.red && f.guards.length);
});
test('lights: prepared, rest, pressed, failed, newer light wins, given back at the end', async () => {
  const r = rig({ pad: { key: 'port:LPMiniMK3', kind: 'midi', name: 'LPMiniMK3' }, layoutId: 'launchpad-mk3' });
  assert.deepEqual(r.midi[0], ['LPMiniMK3', [[0xf0, 0, 0x20, 0x29, 2, 0x0d, 0x0e, 1, 0xf7]]]);
  assert.equal(r.midi[1][1].length, 80);
  r.key('k56', { url: 'http://x', color: 'blue', pushColor: 'yellow' });
  const rgb = () => r.midi.at(-1)[1][0].slice(8, 12);
  const press = () => { r.now += 1000; r.hub.midiInput('LPMiniMK3', [0x90, 11, 127]); };
  press(); assert.deepEqual(rgb(), [11, 127, 112, 38]);
  r.calls[0].done({ ok: false, error: 'x' }); await tick();
  assert.deepEqual(rgb(), [11, 127, 29, 29]);
  press();
  const before = r.midi.length;
  r.later.shift().fn();
  assert.equal(r.midi.length, before, 'the key runs again: its light stays');
  r.calls[1].done(); await tick(); r.later.shift().fn();
  assert.deepEqual(rgb(), [11, 30, 61, 127]);
  r.hub.leds.close();
  assert.deepEqual(r.midi.at(-1)[1], [[0xf0, 0, 0x20, 0x29, 2, 0x0d, 0x0e, 0, 0xf7]]);
});
test('looking for a new pad: keys of the known ones fire nothing, and the page hears which pad it was', () => {
  const r = rig();
  r.key('k0', { url: 'http://x' }, 'k0:64'); r.key('k1', { url: 'http://x', confirm: true }, 'k0:65');
  r.press('k0:65');
  r.hub.discover(true);
  assert.equal(r.hub.engine.armed.size, 0, 'nothing stays armed');
  r.press('k0:64');
  assert.equal(r.calls.length, 0);
  assert.deepEqual(r.last('found'), { key: 'a', id: r.id });
  r.hub.discover(false);
  r.now += 1000; r.press('k0:64');
  assert.equal(r.calls.length, 1);
});
test('the clock of the computer is set back: keys go on, a dangerous one does not stay armed', async () => {
  const r = rig();
  r.key('k0', { url: 'http://x' }, 'k0:64'); r.key('k1', { url: 'http://x', confirm: true }, 'k0:65');
  r.wall = 9e12; r.press('k0:64'); r.press('k0:65');
  r.wall -= 3600000; r.now += 2999; r.waits.shift().done(); await tick(); // a timer may end a little early
  assert.equal(r.states().at(-1), 'k1 idle');
  r.press('k0:64'); r.press('k0:65');
  assert.equal(r.calls.length, 2);
});
test('"while turned" gives way to the second press, a page and a missing address', () => {
  const r = rig({ pad: { key: 'port:M', kind: 'midi', name: 'M' }, layoutId: 'custom' });
  const turn = (v) => r.hub.midiInput('M', [0xb0, 7, v]);
  r.key('k0', { url: 'http://v', trigger: 'value', confirm: true }, 'c0:7');
  turn(10);
  assert.deepEqual([r.calls.length, r.states().at(-1)], [0, 'k0 armed']);
  r.now += 5000; turn(0); r.key('k0', { url: 'http://v', trigger: 'value', mode: 'open' }); turn(10);
  assert.equal(r.calls.length, 1);
  r.now += 5000; turn(0); r.key('k0', { label: 'x', trigger: 'value' }); turn(10);
  assert.equal(r.states().at(-1), 'k0 empty');
});
test('a pad of the same kind takes the place only until the right one is back', () => {
  const r = rig();
  const b = { ...PAD, key: 'b', container: 'b' }, c = { ...PAD, key: 'c', container: 'c' };
  r.hub.hidDevices([b]);
  assert.equal(r.hub.idOf.get('b'), ID);
  r.hub.hidDevices([b, PAD]);
  assert.deepEqual([...r.hub.idOf], [['a', ID]]);
  r.hub.hidDevices([]); r.hub.hidDevices([b, c]);
  assert.equal(r.hub.idOf.size, 0, 'two strangers: the user decides');
});
test('learning: what comes with one press teaches one key only; a knob that goes on turning is no push', () => {
  const r = rig();
  r.hub.engine.startLearning(ID, ['k0', 'k1']);
  r.press('k0:64'); r.now += 20; r.press('k0:65'); r.now += 200; r.press('k0:66');
  assert.equal(r.last('learn').tile, 'k1');
  r.now += 300; r.press('k0:67');
  assert.deepEqual(Object.keys(r.hub.config.devices[0].bindings), ['k0:64', 'k0:67']);
  const m = rig({ pad: { key: 'port:M', kind: 'midi', name: 'M' }, layoutId: 'custom' });
  m.hub.change('updateDevice', [m.id, { custom: { cols: 1, rows: 1, knobs: 1 } }]);
  m.hub.engine.startLearning(m.id, ['n0l', 'n0p', 'n0r']);
  for (let i = 0; i < 3; i++) { m.hub.midiInput('M', [0xb0, 9, 127]); m.now += 400; }
  assert.deepEqual([m.last('learn').tile, m.last('learn').twice], ['n0p', true]);
  m.hub.midiInput('M', [0x90, 9, 127]); m.now += 400; m.hub.midiInput('M', [0xb0, 9, 1]);
  assert.deepEqual(Object.keys(m.hub.config.devices[0].bindings), ['c0:9=127', 'm0:9', 'c0:9=1']);
});
test('undo takes back the edit only: the profile in use and the sockets stay', () => {
  const r = rig();
  r.hub.change('addProfile', ['B']); r.hub.change('switchProfile', ['Standard']);
  r.key('k0', { url: 'http://x' });
  r.hub.change('switchProfile', ['B']);
  r.hub.hidDevices([{ ...PAD, key: 'y', container: 'y' }]); r.hub.replug('y', ID);
  assert.equal(r.hub.undo(), 'Standard', 'tells which other profile changed');
  assert.deepEqual([r.hub.config.activeProfile, r.hub.config.devices[0].container, r.hub.config.profiles[0].keys[ID]], ['B', 'y', undefined]);
});
test('a loaded profile finds no armed key', () => {
  const r = rig();
  r.key('k0', { url: 'http://x', confirm: true }, 'k0:64');
  const doc = r.hub.exportProfile('Standard');
  r.press('k0:64'); r.hub.importProfile(doc);
  assert.equal(r.hub.engine.armed.size, 0);
});
test('a MIDI pad that was gone for a moment, or got another layout, is prepared again', () => {
  const r = rig({ pad: { key: 'port:M', kind: 'midi', name: 'M' }, layoutId: 'launchpad-mk3' });
  const opened = () => r.midi.filter(([, m]) => m.some((x) => x[0] === 0xf0 && x.at(-3) === 0x0e)).length;
  const before = opened();
  r.hub.midiPorts([{ name: 'M' }]);
  assert.equal(opened(), before + 1);
  r.hub.change('updateDevice', [r.id, { layoutId: 'launchpad-mk1' }]); r.hub.change('updateDevice', [r.id, { layoutId: 'launchpad-mk3' }]);
  assert.equal(opened(), before + 2);
});
const raw = (r, phase, code = 'k0:64') => r.hub.hidInput({ key: 'a', event: { code, phase, text: code } });
test('a worn switch that closes again while it is let go is one press, also on a dangerous key', () => {
  const r = rig();
  r.key('k0', { url: 'http://x' }, 'k0:64'); r.key('k1', { url: 'http://y', confirm: true }, 'k0:65'); r.key('n0r', { url: 'http://z' }, 'k0:66');
  for (const code of ['k0:64', 'k0:65']) {
    raw(r, 'down', code); r.now += 700; raw(r, 'up', code); r.now += 5; raw(r, 'down', code); r.now += 2; raw(r, 'up', code);
  }
  assert.deepEqual(r.calls.map((c) => c.key.url), ['http://x']);
  r.now += 40; raw(r, 'down', 'k0:64');
  assert.equal(r.calls.length, 2, 'a real press soon after still counts');
  r.calls[0].done();
  for (let i = 0; i < 3; i++) { r.press('k0:66'); r.now += 5; }
  assert.equal(r.calls.length, 5, 'a knob may turn fast');
});
test('dangerous key: a double click or a knob that goes on turning does not confirm', () => {
  const r = rig();
  r.key('k0', { url: 'http://x', confirm: true }, 'k0:64'); r.key('n0r', { url: 'http://z', confirm: true }, 'k0:66');
  r.press('k0:64'); r.now += 150; r.press('k0:64'); r.now += 500; r.press('k0:64');
  for (let i = 0; i < 40; i++) { r.press('k0:66'); r.now += 50; }
  assert.equal(r.calls.length, 0, 'every press that came too early starts the pause again');
  r.now += 600; r.press('k0:66');
  assert.equal(r.calls.length, 1);
});
test('dangerous key with a guard time of its own: a refused press starts the pause again, too', () => {
  for (const [guard, ...gaps] of [[1000, 900, 150], [2000, 1900, 150]]) {
    const r = rig();
    r.key('k0', { url: 'http://x', confirm: true, guard }, 'k0:64');
    r.press('k0:64');
    for (const gap of gaps) { r.now += gap; r.press('k0:64'); }
    assert.equal(r.calls.length, 0, `guard ${guard}`);
  }
});
test('keys that the chosen picture does not have fire nothing and are not kept from the page', () => {
  const r = rig({ layoutId: 'keys-12' });
  r.key('k11', { url: 'http://x' }, 'k0:1e');
  r.hub.change('updateDevice', [r.id, { layoutId: 'keys-3-knob' }]);
  r.press('k0:1e');
  assert.equal(r.calls.length, 0);
  assert.equal(r.last('input').tile, null);
  assert.equal(r.hub.swallows('a', [{ code: 'k0:1e' }]), false);
  assert.deepEqual(r.last('snapshot').devices[0].loud, []);
  r.hub.change('updateDevice', [r.id, { layoutId: 'keys-12' }]); r.now += 500; r.press('k0:1e');
  assert.equal(r.calls.length, 1, 'the old picture brings the key back');
});
test('only a real backup replaces everything', () => {
  const r = rig();
  r.key('k0', { url: 'http://1' });
  const before = JSON.stringify(r.hub.config);
  assert.throws(() => r.hub.restore(r.hub.exportProfile('Standard')), /only one profile/);
  for (const bad of [{}, { name: 'package', version: '1.0.0' }, { schemaVersion: 3 }, { version: 3, profiles: {} }, { version: '4', name: 'x' }, { version: 3.5 }, { version: 2, profiles: {} }]) assert.throws(() => r.hub.restore(bad), /not a backup/, JSON.stringify(bad));
  assert.equal(JSON.stringify(r.hub.config), before);
  r.hub.restore({ version: 2, activeProfile: 'K', profiles: { K: { devices: {} } } });
  assert.deepEqual(r.hub.config.profiles.map((p) => p.name), ['K']);
  r.hub.restore({ version: 1, devices: {} });
});
test('a pad without a known socket is used, and the socket is learned when Windows tells it', () => {
  const r = rig({ pad: { ...PAD, key: 'built-in:1:2', container: '' } });
  assert.equal(r.hub.config.devices[0].container, '');
  r.hub.hidDevices([{ ...PAD, key: 'real', container: 'real' }]);
  assert.deepEqual([r.heard, r.hub.config.devices[0].container], [['real'], 'real']);
  r.hub.hidDevices([{ ...PAD, key: 'built-in:1:2', container: '' }]);
  r.hub.replug('built-in:1:2', ID);
  assert.deepEqual([r.heard, r.hub.config.devices[0].container], [['built-in:1:2'], 'real'], 'an unknown socket does not wipe out the known one');
});
test('replug works for one of two pads although Windows does not tell the socket', () => {
  const r = rig();
  r.hub.hidDevices([PAD, { ...PAD, key: 'b', container: 'b' }]);
  r.hub.change('addDevice', ['b', {}]);
  r.hub.hidDevices([{ ...PAD, key: 'built-in:1:2', container: '' }]);
  assert.deepEqual(r.heard, []);
  r.hub.replug('built-in:1:2', `${ID}#2`);
  assert.equal(r.hub.idOf.get('built-in:1:2'), `${ID}#2`);
});
test('a button of a controller that is let go while a pad is looked for works at the next press', () => {
  const r = rig({ pad: { key: 'port:X', kind: 'midi', name: 'X' } });
  r.key('k0', { url: 'http://x' }, 'c0:7');
  const cc = (v) => r.hub.midiInput('X', [0xb0, 7, v]);
  cc(127); r.hub.discover(true); cc(0); r.hub.discover(false); r.now += 500; cc(127);
  assert.equal(r.calls.length, 2);
});
test('one field of a key is changed without touching the others', () => {
  const r = rig();
  r.key('k0', { url: 'http://x', label: 'old' });
  r.hub.change('patchKey', [r.id, 'k0', { label: 'new' }]);
  r.hub.change('patchKey', [r.id, 'k0', { color: 'red' }]);
  assert.deepEqual(model.keyOf(r.hub.config, r.id, 'k0'), { label: 'new', url: 'http://x', color: 'red' });
});
