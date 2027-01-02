'use strict';
// Changing a key must keep what it does, and nothing may go wrong silently.
const test = require('node:test');
const assert = require('node:assert/strict');
const { device, until, sleep } = require('./lib');
const { ID, ready, tile } = require('./ready');

test('"Change" shows the command the key has; a missing or wrong address is told', async () => {
  const a = await ready();
  const { page } = a;
  const value = (f) => page.locator(`[data-f="${f}"]`).inputValue();
  const change = async (app) => { await page.click('#what'); await page.click(`[data-what=${app}]`); };
  try {
    await a.change('setKey', ID, 'k0', { label: 'Beam', url: 'http://10.0.0.7:59/set2/5/0' });
    await a.change('setKey', ID, 'k1', { label: 'Other', url: 'http://10.0.0.9/toggle' });
    await a.change('setKey', ID, 'k2', { label: '40 m', url: 'http://10.0.0.8:3000/execute?command=40%20m' });
    await a.mode('edit');
    await tile(a, 'k0').click();
    await change('caesar');
    assert.deepEqual([await value('address'), await value('v bank'), await value('v pin'), await value('ready-name')], ['10.0.0.7:59', '2', '5', 'Beam']);
    assert.equal(await page.locator('[data-kind=off]').getAttribute('aria-checked'), 'true');
    for (const bad of ['', '   ', '192.168.1', 'my box', 'mypi:99999', 'mypi:']) {
      await page.fill('[data-f=address]', bad);
      assert.ok(await page.locator('#ready-use').isDisabled(), `"${bad}"`);
      await page.getByText('This address is not complete').waitFor();
    }
    await page.fill('[data-f=address]', 'mypi:59');
    await page.click('#ready-use');
    await until('saved', async () => (await a.key('k0')).url === 'http://mypi:59/set2/5/0');

    await tile(a, 'k2').click();
    await change('ssa');
    assert.deepEqual([await value('address'), await value('v button')], ['10.0.0.8:3000', '40 m']);
    await page.keyboard.press('Escape');

    await tile(a, 'k1').click(); // a command that is none of the ready-made ones
    await change('caesar');
    assert.deepEqual([await value('v bank'), await value('v pin')], ['', '']);
    assert.ok(await page.locator('#ready-use').isDisabled());
    await page.keyboard.press('Escape');

    await tile(a, 'k3').click(); // a new key
    await change('caesar');
    assert.deepEqual([await value('address'), await value('v bank'), await value('v pin')], ['mypi:59', '0', '']);
    assert.ok(await page.locator('#ready-use').isDisabled());
    await page.keyboard.press('Escape');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('an address without http:// is completed, a wrong one is told', async () => {
  const a = await ready();
  const { page } = a;
  try {
    await a.mode('edit'); await tile(a, 'k0').click();
    await page.click('#what'); await page.click('[data-what=http]');
    await page.fill('[data-f="web-url"]', 'ftp://x');
    assert.ok(await page.locator('#web-use').isDisabled());
    await page.locator('dialog .msg', { hasText: 'must start with http' }).waitFor();
    await page.fill('[data-f="web-url"]', 'localhost:3000/on');
    await page.click('#web-use');
    await until('saved', async () => (await a.key('k0'))?.url === 'http://localhost:3000/on');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('the first click after typing counts, and text that is taken over by a new drawing is saved', async () => {
  const box = await device();
  const a = await ready();
  const { page } = a;
  try {
    await a.change('setKey', ID, 'k0', { label: 'old', url: `${box.base}/x` });
    await a.mode('edit'); await tile(a, 'k0').click();
    await page.locator('[data-f=label]').fill('Beam');
    const b = await page.locator('#test').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down(); await sleep(250); await page.mouse.up(); // as slow as a hand
    await until('the call', () => box.calls.length === 1);
    await until('the name', async () => (await a.key('k0')).label === 'Beam');
    await page.locator('[data-tile=k0]', { hasText: 'Beam' }).waitFor(); // drawn after the click

    await page.locator('[data-f=label]').fill('Loop');
    await a.change('setKey', ID, 'k5', { label: 'elsewhere', url: 'http://x' });
    await page.locator('[data-tile=k5]', { hasText: 'elsewhere' }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.f), 'label', 'the cursor stays');
    await page.keyboard.type('s');
    await a.change('setKey', ID, 'k5', { label: 'again', url: 'http://x' });
    await page.locator('[data-tile=k5]', { hasText: 'again' }).waitFor();
    await page.locator('[data-f=label]').blur();
    await until('the text', async () => (await a.key('k0')).label === 'Loops');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); await box.close(); }
});

test('a click fires only what was on the screen, and an open list does not stop the drawing', async () => {
  const box = await device();
  const a = await ready();
  const { page } = a;
  try {
    await a.change('setKey', ID, 'k0', { label: 'One', url: `${box.base}/one` });
    await a.change('addProfile', 'Second');
    await a.change('setKey', ID, 'k0', { label: 'Two', url: `${box.base}/two` });
    await page.locator('[data-tile=k0]', { hasText: 'Two' }).waitFor();
    await tile(a, 'k0').hover();
    await page.mouse.down();
    await a.change('switchProfile', 'Standard');
    await sleep(150); await page.mouse.up();
    await page.locator('.toast', { hasText: 'The profile has just changed' }).waitFor();
    assert.equal(box.calls.length, 0);
    await tile(a, 'k0').click();
    await until('the call', () => box.calls.length === 1);
    assert.equal(box.calls[0].url, '/one');

    await page.evaluate(() => dispatchEvent(new PointerEvent('pointerdown'))); // a list of Windows keeps the "up" for itself
    await a.change('setKey', ID, 'k4', { label: 'Fresh', url: 'http://x' });
    await page.mouse.move(20, 300); await page.mouse.move(30, 310);
    await page.locator('[data-tile=k4]', { hasText: 'Fresh' }).waitFor({ timeout: 3000 });
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); await box.close(); }
});

test('nothing fires silently in the background, a failure is told on the pads page, and it does not stick to another command', async () => {
  const box = await device(() => [500, 'no']);
  const a = await ready();
  const { page } = a;
  const told = () => a.app.evaluate(() => global.told);
  try {
    await a.app.evaluate(({ Notification, BrowserWindow }) => { global.told = []; Notification.prototype.show = function show() { global.told.push([this.title, this.body]); }; BrowserWindow.getAllWindows()[0].isFocused = () => false; });
    await a.change('setKey', ID, 'k0', { label: 'PA', url: `${box.base}/x`, confirm: true });
    await a.change('setKey', ID, 'k1', { label: 'Beam', url: `${box.base}/y`, guard: 0 });
    await a.bind('k0', 'k0:64'); await a.bind('k1', 'k0:65');
    await a.press('k0:64');
    await until('armed', async () => (await told()).length === 1);
    assert.match((await told())[0].join(' '), /PA.*Press again/);
    await page.click('#lock');
    await page.locator('#lock', { hasText: 'click to unlock' }).waitFor();
    await a.press('k0:65');
    await until('locked', async () => (await told()).length === 2);
    assert.match((await told())[1].join(' '), /Beam.*locked/);
    await page.click('#lock');
    await page.locator('#lock:not(.locked)').waitFor();
    for (let i = 0; i < 3; i++) { await a.press('k0:65'); await until('call', () => box.calls.length === i + 1); await sleep(60); }
    await page.locator('.toast.err', { hasText: 'Beam' }).waitFor();
    assert.equal(await page.locator('.toast.err').count(), 1, 'the same failure is told once');
    await page.locator('[data-tile=k1].err').waitFor();
    await a.change('setKey', ID, 'k1', { label: 'New', url: `${box.base}/z` });
    await page.locator('[data-tile=k1]:not(.err)', { hasText: 'New' }).waitFor();
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); await box.close(); }
});

test('small window: a chosen key brings its form into view', async () => {
  const a = await ready({ size: [744, 560] });
  const { page } = a;
  try {
    await a.mode('edit');
    await tile(a, 'k1').click();
    await until('the form', async () => { const b = await page.locator('#editor h2').boundingBox(); return b.y > 0 && b.y < 500; });
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});
