'use strict';
// What must not happen by accident or without being seen.
const test = require('node:test');
const assert = require('node:assert/strict');
const { device, open, until, sleep, KEYPAD } = require('./lib');
const { ID, ready, tile } = require('./ready');

/** Collects the messages of Windows instead of showing them. */
const listen = (a) => a.app.evaluate(({ Notification }) => { global.told = []; Notification.prototype.show = function show() { global.told.push([this.title, this.body]); }; });
const told = (a) => a.app.evaluate(() => global.told);
const focus = (a, on) => a.app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows()[0].isFocused = () => x; }, on);

test('a command that fails is seen: as a message of Windows in the background, as a toast on other pages', async () => {
  const box = await device(() => [500, 'no']);
  const a = await ready();
  const { page } = a;
  try {
    await listen(a);
    await a.change('setKey', ID, 'k0', { label: 'Beam', url: `${box.base}/x` });
    await a.bind('k0', 'k0:64');
    await focus(a, false);
    await a.press('k0:64');
    await until('message', async () => (await told(a)).length === 1);
    assert.match((await told(a))[0].join(' '), /Beam.*500/);
    await focus(a, true);
    await page.click('[data-f="tab help"]');
    await a.press('k0:64');
    await page.locator('.toast.err', { hasText: 'Beam' }).waitFor();
    assert.equal((await told(a)).length, 1);
    await sleep(150); // the guard of the key
    await a.change('setSettings', { notify: false });
    await focus(a, false);
    await a.press('k0:64');
    await until('third call', () => box.calls.length === 3);
    await sleep(150);
    assert.equal((await told(a)).length, 1);
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); await box.close(); }
});

test('"Set up" cannot stay on unseen', async () => {
  const a = await ready();
  const { page } = a;
  try {
    await listen(a);
    await a.bind('k0', 'k0:64');
    await a.mode('edit');
    await page.click('[data-f="tab help"]');
    await page.locator('#ready').waitFor();
    await focus(a, false);
    await a.press('k0:64');
    await until('message', async () => (await told(a)).length === 1);
    await a.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].emit('minimize'); });
    await until('live', () => a.app.evaluate(() => global.bxxfTest.hub.engine.mode === 'live'));
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('a real key pressed while typing: the text stays with the key it was typed for', async () => {
  const a = await ready();
  const { page } = a;
  try {
    for (const t of ['k0', 'k1']) await a.change('setKey', ID, t, { label: t, url: 'http://192.168.1.50/x' });
    await a.bind('k1', 'k0:65');
    await a.mode('edit');
    await tile(a, 'k0').click();
    await page.locator('[data-f=label]').fill('Beam');
    await a.press('k0:65');
    await until('saved', async () => (await a.key('k0')).label === 'Beam');
    assert.equal(await page.locator('[data-f=label]').inputValue(), 'k1');
    await tile(a, 'k2').click();
    await sleep(150);
    assert.equal((await a.key('k1')).label, 'k1');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('ready-made command: only digits count, the name is shown and follows', async () => {
  const a = await ready();
  const { page } = a;
  try {
    await a.mode('edit'); await tile(a, 'k0').click();
    const use = async () => { await page.click('#what'); await page.click('[data-what=caesar]'); };
    await use();
    await page.fill('[data-f="v pin"]', '1a');
    await page.getByText('Only digits here').waitFor();
    assert.ok(await page.locator('#ready-use').isDisabled());
    await page.fill('[data-f="v pin"]', '3');
    await page.click('#ready-use');
    await until('on', async () => (await a.key('k0'))?.label === 'Switch an output on');
    await use();
    await page.click('[data-kind=off]');
    assert.equal(await page.locator('[data-f=ready-name]').inputValue(), 'Switch an output off');
    await page.fill('[data-f=ready-name]', 'Beam off');
    await page.click('#ready-use');
    await until('off', async () => (await a.key('k0')).label === 'Beam off');
    await use();
    await page.click('[data-kind=on]');
    assert.equal(await page.locator('[data-f=ready-name]').inputValue(), 'Beam off');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('assistant: a known pad says so; unplugged while learning it is not "ready" and can go on', async () => {
  const a = await ready();
  const { page } = a;
  const b = { ...KEYPAD, key: 'pad-b', container: 'pad-b', pid: 0x8891 };
  try {
    await a.bind('k0', 'k0:64');
    await page.click('#add');
    assert.equal(await page.locator('dialog').getAttribute('aria-label'), 'Press any key on your pad');
    await a.press('k0:64');
    await page.getByText('"Shack" is already in the list').waitFor();
    await a.plug(KEYPAD, b); await a.found('pad-b');
    await page.click('[data-layout=keys-3-knob]');
    await a.press('k0:70', 'F1', 'pad-b');
    await a.plug(KEYPAD);
    await page.getByText('5 keys are still missing').waitFor();
    assert.ok(await page.locator('#learn-more').isDisabled());
    await a.plug(KEYPAD, b);
    await page.click('#learn-more');
    for (let i = 1; i < 6; i++) await a.press(`k0:7${i}`, `F${i + 1}`, 'pad-b');
    await page.getByText('Your pad is ready!').waitFor();
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('small window: the message "Set up" stays below the top bar', async () => {
  const a = await ready({ size: [744, 560], language: 'de' });
  const { page } = a;
  try {
    await a.mode('edit');
    await page.locator('#ready').waitFor();
    await page.evaluate(() => scrollTo(0, 400));
    await sleep(100);
    const head = await page.locator('header').boundingBox(), note = await page.locator('#banner').boundingBox();
    assert.ok(note.y >= head.y + head.height - 1, `${note.y} ${head.y + head.height}`);
  } finally { await a.close(); }
});

test('holding Enter on a dangerous key does not confirm it', async () => {
  const box = await device();
  const a = await ready();
  const { page } = a;
  try {
    await a.change('setKey', ID, 'k0', { url: `${box.base}/danger`, confirm: true });
    await tile(a, 'k0').focus();
    for (let i = 0; i < 12; i++) { await page.keyboard.down('Enter'); await sleep(40); } // without "up" these are repeats
    await page.keyboard.up('Enter');
    await tile(a, 'k0').getByText('Press again').waitFor();
    assert.equal(box.calls.length, 0);
    await sleep(700);
    await page.keyboard.press('Enter');
    await until('second press', () => box.calls.length === 1);
  } finally { await a.close(); await box.close(); }
});

test('the picture of an own pad is the same in the page and in the program', async () => {
  const a = await open();
  try {
    const { custom } = require('../../src/core/layouts');
    for (const size of [{ cols: 1, rows: 1, knobs: 0 }, { cols: 2, rows: 3, knobs: 4 }, { cols: 8, rows: 4, knobs: 1 }]) assert.deepEqual(await a.page.evaluate((s) => JSON.parse(JSON.stringify(BX.ownLayout(s))), size), JSON.parse(JSON.stringify(custom(size))));
  } finally { await a.close(); }
});
