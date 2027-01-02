'use strict';
// The way a new user goes: from the empty window to a key that fires.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open, device, until, KEYPAD } = require('./lib');

const ID = 'hid:1189:8890';
const f = (i) => `k0:${(0x64 + i).toString(16)}`;

test('from nothing to a key that fires, without reading anything', async () => {
  const box = await device(() => [200, '{"Status":"OK"}']);
  const a = await open();
  const { page } = a;
  try {
    await page.click('#first');
    await a.plug(KEYPAD);
    await a.found('pad-a');
    await page.locator('[data-layout=keys-12] .b.ok').waitFor(); // the likely one is marked and comes first
    assert.equal(await page.locator('.pics .pic').first().getAttribute('data-layout'), 'keys-12');
    await page.click('[data-layout=keys-3-knob]');
    await page.getByText('Press the key that lights up here').waitFor();
    assert.match(await page.locator('.maker').innerText(), /MINI KEYBOARD[\s\S]*sikaicase\.com/);
    await a.press(f(0)); await a.press(f(0));
    await page.getByText('We had that one already').waitFor();
    await a.press(f(1)); await a.press(f(2));
    await page.getByText('Turn this knob to the left').waitFor();
    await a.press(f(3)); await a.press(f(4)); await a.press(f(5));
    await page.click('#add-first');
    await page.click('[data-what=caesar]');
    await page.fill('[data-f=address]', box.base.replace('http://', ''));
    await page.fill('[data-f="v pin"]', '3');
    assert.equal(await page.locator('#ready-url').innerText(), `${box.base}/set0/3/1`);
    await page.click('#ready-use');
    await page.click('#test');
    await until('the call', () => box.calls.length === 1);
    assert.equal(box.calls[0].url, '/set0/3/1');
    await a.press(f(0));
    assert.equal(box.calls.length, 1, 'while setting up a press only chooses');
    await page.click('#ready');
    await a.press(f(0));
    await until('the call of the real key', () => box.calls.length === 2);
    await page.locator('#history .good').first().waitFor();
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); await box.close(); }
});

test('own picture, leaving a key out, going on later, other ways into the assistant', async () => {
  const a = await open();
  const { page } = a;
  try {
    await a.plug({ ...KEYPAD, name: '' });
    await page.click('#first');
    await page.click('#add-list');
    await page.click('[data-f="found pad-a"]');
    await page.click('#add-back');
    await a.found('pad-a');
    await page.click('[data-layout=custom]');
    await page.click('[data-f="cols -"]');
    await page.click('[data-f="knobs +"]');
    await page.click('#own-done');
    await page.click('#learn-skip');
    await a.press(f(0));
    await page.click('#learn-stop');
    await page.getByText('11 keys are still missing').waitFor();
    await page.click('#add-later');
    const [d] = (await a.config()).devices;
    assert.deepEqual([d.custom, Object.keys(d.bindings).length], [{ cols: 3, rows: 3, knobs: 1 }, 1]);
    assert.equal(await page.locator('.key.unlearned').count(), 11);
    await page.locator('[data-tile=k0]').click();
    await page.click('#learn');
    await a.press(f(5), 'F18');
    await page.locator('.b.ok', { hasText: 'F18' }).waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('a pad that types letters: big warning while learning and beside the key, gone with F13', async () => {
  const a = await open();
  const { page } = a;
  try {
    await a.plug(KEYPAD);
    await page.click('#first');
    await page.locator('.first', { hasText: 'set up the pad first' }).waitFor();
    await a.found('pad-a');
    await page.click('[data-layout=keys-12]');
    await a.press(f(0));
    assert.equal(await page.locator('.loud').count(), 0);
    await a.press('k0:1e', 'A');
    await page.locator('dialog .loud', { hasText: 'Your pad sends: A' }).waitFor();
    await page.click('#learn-stop');
    await page.locator('dialog .loud').waitFor();
    await page.click('#add-later');
    await page.locator('[data-tile=k1]').click();
    await page.locator('#editor .loud', { hasText: 'A' }).waitFor();
    await page.click('#learn');
    await a.press(f(1), 'F14');
    await page.locator('#editor .b.ok', { hasText: 'F14' }).waitFor();
    assert.equal(await page.locator('.loud').count(), 0);
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('the same pad in another socket, a second one of the same kind, unplugged', async () => {
  const a = await open();
  const { page } = a;
  try {
    await a.plug(KEYPAD);
    await a.change('addDevice', 'pad-a', { layoutId: 'keys-12', name: 'Left' });
    const b = { ...KEYPAD, key: 'pad-b', container: 'pad-b' }, c = { ...KEYPAD, key: 'pad-c', container: 'pad-c' };
    await a.plug(KEYPAD, b);
    await page.click('#add'); await a.found('pad-b');
    await page.click('[data-layout=keys-12]');
    await page.click('#learn-stop'); await page.click('#add-later');
    await a.plug(c);
    await page.getByText('0 of 2 pads').waitFor();
    assert.equal(await page.locator('.bank.offline').count(), 2);
    await page.click('#add'); await a.found('pad-c');
    await page.click(`[data-twin="${ID}"]`);
    await page.getByText('1 of 2 pads').waitFor();
    assert.equal((await a.config()).devices[0].container, 'pad-c');
    await a.plug();
    await page.getByText('0 of 2 pads').waitFor();
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});
