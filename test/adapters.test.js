'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const model = require('../src/core/model');
const { Store, writeFile } = require('../src/adapters/store');
const { RawInput } = require('../src/adapters/rawinput');
const { instanceId, propertyKey } = require('../src/adapters/rawinput-api');

function folder(t) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bxxf-store-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; }
const named = (name) => { const c = model.empty(); model.addProfile(c, name); return c; };

test('store: first start, save, load, backup of the change before', (t) => {
  const file = path.join(folder(t), 'sub', 'config.json');
  const s = new Store(file);
  assert.deepEqual(s.load(), { config: model.empty(), notice: null });
  s.save(named('A')); s.save(named('B')); s.save(named('B'));
  assert.equal(new Store(file).load().config.activeProfile, 'B');
  assert.equal(JSON.parse(fs.readFileSync(`${file}.bak`)).activeProfile, 'A');
  assert.ok(!fs.existsSync(`${file}.part`));
});
test('store: damaged or missing file -> backup, both damaged -> empty; nothing is thrown away', (t) => {
  const dir = folder(t), file = path.join(dir, 'config.json');
  const s = new Store(file); s.load(); s.save(named('A')); s.save(named('B'));
  fs.writeFileSync(file, '{"schemaVersion":3,"prof');
  const r = new Store(file).load();
  assert.equal(r.config.activeProfile, 'A');
  assert.match(r.notice, /damaged.*backup/);
  assert.equal(fs.readdirSync(dir).filter((f) => f.includes('damaged')).length, 1);
  fs.rmSync(file);
  assert.match(new Store(file).load().notice, /missing/);
  fs.writeFileSync(file, '[]'); fs.writeFileSync(`${file}.bak`, '');
  const e = new Store(file).load();
  assert.deepEqual(e.config, model.empty());
  assert.match(e.notice, /put aside/);
});
test('store: old file is taken over and kept, a newer one stops the start untouched', (t) => {
  const dir = folder(t), file = path.join(dir, 'config.json');
  fs.writeFileSync(file, '\uFEFF{"version":2,"activeProfile":"X","profiles":{"X":{"devices":{}}}}');
  const s = new Store(file), r = s.load();
  assert.equal(r.config.activeProfile, 'X');
  assert.match(r.notice, /older version/);
  s.save(r.config);
  assert.equal(new Store(file).load().notice, null);
  assert.equal(fs.readdirSync(dir).filter((f) => f.includes('before-update')).length, 1);
  fs.writeFileSync(file, '{"schemaVersion":99}');
  assert.throws(() => new Store(file).load(), /newer/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"schemaVersion":99}');
});
test('store: a virus scanner holds the file, a full disk, a file that cannot be read', (t) => {
  const file = path.join(folder(t), 'c.json');
  let n = 0;
  const busy = { ...fs, renameSync: (a, b) => { if (n++ < 2) throw Object.assign(new Error('x'), { code: 'EPERM' }); fs.renameSync(a, b); } };
  writeFile(file, 'new', busy);
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
  assert.throws(() => writeFile(file, 'x', { ...fs, writeFileSync: () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); } }), /full/);
  assert.throws(() => writeFile(file, 'x', { ...fs, renameSync: () => { throw Object.assign(new Error('no'), { code: 'EXDEV' }); } }), /no/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
  assert.throws(() => new Store(file, { io: { ...fs, readFileSync: () => { throw Object.assign(new Error('locked'), { code: 'EBUSY' }); } } }).load(), /locked/, 'never start empty over a file that is only locked');
});

const keyboard = (handle, container, extra = {}) => ({ handle, path: `p${handle}`, container, name: 'Pad', vid: 1, pid: 2, page: 1, usage: 6, ...extra });
function typed(handle, make, flags = 0, vk = 0x7c) {
  const b = Buffer.alloc(40);
  b.writeUInt32LE(1, 0); b.writeBigInt64LE(BigInt(handle), 8); b.writeUInt16LE(make, 24); b.writeUInt16LE(flags, 26); b.writeUInt16LE(vk, 30);
  return b;
}
function report(handle, ...reports) {
  const b = Buffer.alloc(32 + reports.length * reports[0].length);
  b.writeUInt32LE(2, 0); b.writeBigInt64LE(BigInt(handle), 8); b.writeUInt32LE(reports[0].length, 24); b.writeUInt32LE(reports.length, 28);
  reports.forEach((r, i) => Buffer.from(r).copy(b, 32 + i * r.length));
  return b;
}
function raw(t, list) {
  const r = { list, log: [], got: [], lists: [], hooks: {}, next: null, ok: true };
  const api = { devices: () => { if (r.list instanceof Error) throw r.list; return r.list; }, register: (p, u, f) => { r.log.push(`${f === 1 ? '-' : '+'}${p.toString(16)}:${u}`); return r.ok; }, read: () => r.next };
  r.raw = new RawInput({ api, every: 1e6 });
  r.raw.on('devices', (d) => r.lists.push(d)); r.raw.on('input', (e) => r.got.push(`${e.key} ${e.event.code} ${e.event.phase}`)); r.raw.on('found', (e) => r.got.push(`found ${e.key}`)); r.raw.on('problem', (e) => r.got.push(`problem ${e.message}`));
  r.raw.start({ getNativeWindowHandle: () => Buffer.alloc(8), hookWindowMessage: (m, f) => { r.hooks[m] = f; }, unhookWindowMessage: (m) => { delete r.hooks[m]; }, isDestroyed: () => false });
  t.after(() => r.raw.stop());
  r.message = (buffer) => { r.next = buffer; r.hooks[0xff](null, Buffer.alloc(8)); };
  return r;
}
test('raw input: only pads from the list are read, Windows is asked only for what is needed', (t) => {
  const r = raw(t, [keyboard('1', 'pad'), keyboard('2', 'home'), { ...keyboard('3', 'pad'), page: 0x0c, usage: 1 }, keyboard('4', 'mouse', { page: 1, usage: 2 }), keyboard('5', 'touch', { page: 0x0d, usage: 5 })]);
  assert.deepEqual(r.lists[0].map((d) => d.key), ['pad', 'home']);
  assert.deepEqual(r.log, []);
  r.message(typed(1, 0x64));
  r.raw.listen(['pad']);
  assert.deepEqual(r.log, ['+1:6', '+c:1']);
  r.message(typed(2, 0x1e)); r.message(typed(1, 0x64)); r.message(typed(1, 0x64, 1));
  r.message(report(3, [1, 0xe9, 0], [1, 0, 0]));
  r.message(typed(0, 0x1e)); r.message(null);
  assert.deepEqual(r.got, ['pad k0:64 down', 'pad k0:64 up', 'pad hc:01 e9 down', 'pad hc:01 e9 up']);
  r.raw.listen([]);
  assert.deepEqual(r.log.slice(2), ['-1:6', '-c:1']);
});
test('raw input: looking for a pad names the device and nothing else', (t) => {
  const r = raw(t, [keyboard('1', 'pad'), keyboard('2', 'home')]);
  r.raw.discover(true);
  r.message(typed(2, 0x0f)); r.message(typed(2, 0x01)); // Tab and Esc belong to the dialog
  assert.deepEqual(r.got, []);
  r.message(typed(2, 0x1e)); r.message(typed(2, 0x1e, 1));
  r.raw.discover(false); r.message(typed(2, 0x1e));
  assert.deepEqual(r.got, ['found home']);
});
test('raw input: plugged in later, same handle for another device, key before the plug message', (t) => {
  const r = raw(t, []);
  r.raw.listen(['pad']);
  r.list = [keyboard('7', 'pad')];
  r.message(typed(7, 0x64));
  assert.deepEqual(r.got, ['pad k0:64 down']);
  r.list = [{ ...keyboard('7', 'other'), path: 'else' }];
  r.raw.scan();
  r.message(typed(7, 0x65));
  assert.equal(r.got.length, 1);
  assert.equal(r.lists.length, 3);
  r.raw.scan();
  assert.equal(r.lists.length, 3, 'nothing new, nothing told');
});
test('raw input: errors are told once and the program goes on', (t) => {
  const r = raw(t, new Error('list failed'));
  r.raw.scan(); r.raw.scan();
  assert.deepEqual(r.got, ['problem list failed']);
  r.list = [keyboard('1', 'pad')]; r.ok = false; r.raw.scan(); r.raw.listen(['pad']);
  assert.match(r.got.at(-1), /RegisterRawInputDevices/);
  r.ok = true; r.raw.scan();
  r.message(Buffer.alloc(3));
  r.message(typed(1, 0x64));
  assert.equal(r.got.at(-1), 'pad k0:64 down');
  r.hooks[0x219](); r.raw.soon();
});
test('raw input: the parts of a built-in keyboard are one device, no usage is no pad', (t) => {
  const r = raw(t, [keyboard('1', ''), { ...keyboard('2', ''), page: 0x0c, usage: 1 }, keyboard('3', '', { vid: 0, pid: 0 }), { ...keyboard('4', ''), page: 0, usage: 0 }]);
  assert.deepEqual(r.lists[0].map((d) => d.key), ['built-in:1:2', 'p3']);
});
test('device paths and property keys', () => {
  assert.equal(instanceId('\\\\?\\HID#VID_1189&PID_8890&MI_00#7&39d9cfc&0&0000#{884b96c3-56ef-11d1-bc8c-00a0c91405dd}'), 'HID\\VID_1189&PID_8890&MI_00\\7&39d9cfc&0&0000');
  assert.equal(propertyKey('{8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c}', 2).toString('hex'), '06d27e8c8a3f2748b3abae9e1faefc6c02000000');
});
test('this computer: devices have paths, and the parts of one device share a container', { skip: process.platform !== 'win32' }, () => {
  const api = require('../src/adapters/rawinput-api').create();
  const list = api.devices();
  assert.ok(list.every((d) => d.path), JSON.stringify(list));
  for (const d of list) assert.match(d.container, /^([0-9a-f]{32})?$/);
  for (const d of list.filter((x) => /VID_/i.test(x.path))) assert.ok(d.vid > 0, d.path);
  if (process.env.BXXF_SHOW) console.log(list);
});
test('a file that another program holds for a moment is read a little later', (t) => {
  let n = 0;
  const io = { ...fs, readFileSync: (...x) => { if (n++ < 2) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fs.readFileSync(...x); } };
  const file = path.join(folder(t), 'config.json');
  new Store(file).save(model.empty());
  assert.equal(new Store(file, { io }).load().notice, null);
});
test('raw input: Windows tells the socket of a pad late, its keys arrive all the same', (t) => {
  const r = raw(t, [keyboard('1', '')]);
  assert.deepEqual([r.lists[0][0].key, r.lists[0][0].container], ['built-in:1:2', ''], 'a made up key is no socket');
  r.list = [keyboard('1', 'pad')];
  r.raw.scan(); r.raw.listen(['pad']);
  r.message(typed(1, 0x64));
  assert.deepEqual(r.got, ['pad k0:64 down']);
});
