'use strict';
// MIDI, damaged files, what a pad types into this window, both languages, narrow window, the real Raw Input.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open, device, until, KEYPAD, sleep } = require('./lib');

test('Launchpad: known at once, 80 keys, fires, lights', async () => {
  const box = await device();
  const a = await open();
  const { page } = a;
  try {
    await a.ports('LPMiniMK3 MIDI');
    await page.click('#first');
    await a.midi('LPMiniMK3 MIDI', 0x90, 11, 100);
    await page.click('[data-layout=launchpad-mk3]');
    await page.getByText('Your pad is ready!').waitFor();
    await page.click('#add-later');
    await until('dialog closed', () => a.app.evaluate(() => !global.bxxfTest.hub.discovering)); // before that a key only tells which pad it is
    assert.equal(await page.locator('.key').count(), 80);
    await a.change('setKey', (await a.config()).devices[0].id, 'k56', { url: `${box.base}/n`, color: 'lime' });
    await a.mode('live');
    await a.midi('LPMiniMK3 MIDI', 0x90, 11, 100); await a.midi('LPMiniMK3 MIDI', 0x90, 11, 0);
    await until('call', () => box.calls.length === 1);
    await sleep(150);
    assert.equal(box.calls.length, 1);
    await page.setViewportSize({ width: 760, height: 560 }).catch(() => {});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out of a narrow window');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); await box.close(); }
});

test('a damaged file is told and put aside, text from files is never run as HTML', async () => {
  const a = await open({ config: '{"schemaVersion":3,' });
  try { await a.page.getByText(/damaged/).waitFor(); assert.deepEqual(a.errors, []); } finally { await a.close(); }
  const evil = '<img src=x onerror=window.hacked=1>';
  const b = await open({ config: { schemaVersion: 3, activeProfile: evil, devices: [{ id: 'hid:0001:0002', name: evil, layoutId: 'keys-12', bindings: {} }], profiles: [{ name: evil, keys: { 'hid:0001:0002': { k0: { label: evil, url: `http://${evil}` } } } }] } });
  try {
    await b.page.locator('[data-tile=k0]').waitFor();
    await b.page.click('#profiles');
    assert.equal(await b.page.evaluate(() => window.hacked), undefined);
    assert.equal(await b.page.locator('img[src=x]').count(), 0);
  } finally { await b.close(); }
});

test('the page cannot leave its file, open windows or ask for anything that is not listed', async () => {
  const a = await open();
  try {
    const r = await a.page.evaluate(async () => {
      const w = window.open('https://example.org');
      const bad = [];
      for (const [n, x] of [['eval', []], ['constructor', []], ['change', ['load', []]], ['fire', 'x']]) bad.push(await BX.call(n, ...(Array.isArray(x) ? x : [x])).catch(() => undefined));
      return { w: Boolean(w), bad, node: typeof require, url: location.protocol };
    });
    assert.deepEqual([r.w, r.node, r.url], [false, 'undefined', 'file:']);
    assert.deepEqual(r.bad.map((x) => x ?? null), [null, null, null, null]);
  } finally { await a.close(); }
});

test('every page in both languages without an untranslated place', async () => {
  const a = await open({ language: 'de' });
  const { page } = a;
  try {
    await a.plug(KEYPAD); await a.change('addDevice', 'pad-a', { layoutId: 'stream-dock-n3', name: 'N3' });
    await a.mode('edit');
    assert.equal(await page.locator('.key').count(), 18);
    for (const tab of ['pads', 'signals', 'settings', 'help']) {
      await page.click(`[data-f="tab ${tab}"]`);
      const text = (await page.locator('body').innerText()).replace(/\{\w+\}/g, '');
      assert.doesNotMatch(text, /\b(the|press|your|nothing|key)\b/i, `${tab}: ${text.match(/.*\b(the|press|your|nothing|key)\b.*/i)?.[0]}`);
      assert.doesNotMatch(text, /undefined|\[object|NaN/);
    }
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('the real Raw Input starts in the program, sees this computer and follows the assistant', { skip: process.platform !== 'win32' }, async () => {
  process.env.BXXF_RAW = '1';
  const a = await open().finally(() => { delete process.env.BXXF_RAW; });
  try {
    await until('devices of this computer', () => a.app.evaluate(() => global.bxxfTest.hub.snapshot().present.length > 0));
    await a.page.click('#first');
    await sleep(200);
    await a.page.locator('#add-cancel, #add-back').waitFor(); // "back" when somebody types on this computer just now: then it was found
    await a.page.evaluate(() => BX.S.dialog.close());
    assert.equal(await a.page.locator('#toasts .bad').count(), 0, await a.page.locator('#toasts').innerText());
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});
