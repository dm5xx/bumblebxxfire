'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const actions = require('../src/core/actions');
const { device } = require('./ui/lib');

const io = { openExternal: async () => {} };
async function withDevice(answer, fn) { const d = await device(answer); try { await fn(d); } finally { await d.close(); } }

test('GET and POST arrive once, with placeholders made safe for their place', () => withDevice(undefined, async (d) => {
  const get = await actions.run({ url: `${d.base}/a?l={label}&c={count}&x={nope}` }, { label: 'a&b ä', count: 3 }, io);
  assert.deepEqual([get.ok, get.status, get.error], [true, 200, null]);
  assert.equal(d.calls[0].url, '/a?l=a%26b%20%C3%A4&c=3&x={nope}');
  await actions.run({ url: `${d.base}/b`, method: 'POST', body: '{"l":"{label}"}' }, { label: 'say "hi"\n' }, io);
  assert.deepEqual(JSON.parse(d.calls[1].body), { l: 'say "hi"\n' });
  assert.equal(d.calls[1].headers['content-type'], 'application/json');
  await actions.run({ url: `${d.base}/c`, method: 'POST', body: 'on {value}' }, { value: 5 }, io);
  assert.deepEqual([d.calls[2].body, d.calls[2].headers['content-type']], ['on 5', 'text/plain; charset=utf-8']);
  assert.equal(d.calls.length, 3);
}));
test('a login in the address goes into the header and never into the result', () => withDevice(undefined, async (d) => {
  const r = await actions.run({ url: `${d.base.replace('://', '://me:p%40ss@')}/x?token=abc&a=1` }, {}, io);
  assert.equal(r.ok, true);
  assert.equal(d.calls[0].headers.authorization, `Basic ${Buffer.from('me:p@ss').toString('base64')}`);
  assert.ok(!/me:|p%40ss|abc/.test(r.url), r.url);
}));
test('a refusal with HTTP 200 is a failure (caesar, ok:false); other answers are fine', async () => {
  for (const [text, ok] of [['{"Status": "Rejected"}', false], ['{"ok":false}', false], ['{"B0":4}', true], ['{broken', true], ['', true], ['<html>', true], ['x'.repeat(300000), true]]) {
    await withDevice(() => [200, text], async (d) => assert.equal((await actions.run({ url: d.base }, {}, io)).ok, ok, text.slice(0, 20)));
  }
});
test('404, closed connection, nobody there, silence: a reason, no exception, no second try', async () => {
  await withDevice(() => [404, '{}'], async (d) => { const r = await actions.run({ url: d.base }, {}, io); assert.deepEqual([r.ok, r.status, r.error, d.calls.length], [false, 404, 'HTTP 404', 1]); });
  await withDevice(() => [0], async (d) => { const r = await actions.run({ url: d.base }, {}, io); assert.deepEqual([r.ok, r.error, d.calls.length], [false, 'The device closed the connection', 1]); });
  await withDevice(() => new Promise((r) => setTimeout(() => r([200, '']), 600)), async (d) => { const r = await actions.run({ url: d.base }, {}, { ...io, timeout: 80 }); assert.deepEqual([r.ok, r.error], [false, 'No answer within 5 seconds']); });
  const gone = await device(); await gone.close();
  assert.match((await actions.run({ url: gone.base }, {}, io)).error, /Nobody answers/);
  const fail = (e) => actions.run({ url: 'http://x' }, {}, { ...io, fetch: async () => { throw e; } });
  assert.equal((await fail(new Error('x'))).error, 'The call failed');
  assert.equal((await fail(Object.assign(new Error('x'), { cause: { code: 'EODD' } }))).error, 'Error EODD');
});
test('open hands the address to the browser, other protocols never', async () => {
  const seen = [];
  const browser = { openExternal: async (u) => { seen.push(u); } };
  assert.equal((await actions.run({ mode: 'open', url: 'https://example.org/a b' }, {}, browser)).ok, true);
  for (const url of ['file:///c:/x', 'javascript:alert(1)', 'ms-settings:', 'http://', 'http://%zz', '', undefined, 'http://a:%zz@b/']) assert.equal((await actions.run({ mode: 'open', url }, {}, browser)).ok, false, String(url));
  assert.equal(seen.length, 1);
  assert.equal((await actions.run({ mode: 'open', url: 'https://a.b' }, {}, { openExternal: async () => { throw new Error('no browser'); } })).ok, false);
  assert.match((await actions.run({ mode: 'open', url: 'https://a.b' }, {}, { openExternal: () => new Promise(() => {}), timeout: 20 })).error, /No answer/);
});
test('a password with an @ is hidden completely', () => {
  assert.equal(require('../src/core/actions').maskUrl('http://user:p@ss@host/a?x=b@c'), 'http://***@host/a?x=b@c');
});
