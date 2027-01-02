'use strict';
// Using the keys, and the other pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, device, until, sleep } = require('./lib');
const { ID, ready, tile } = require('./ready');

test('using: answers, errors, second press, lock, and two presses at once', async () => {
  const box = await device((req) => (req.url === '/no' ? [200, '{"Status":"Rejected"}'] : [200, '{}']));
  const a = await ready();
  const { page } = a;
  try {
    for (const [t, k] of [['k0', { label: 'Good', url: `${box.base}/yes` }], ['k1', { label: 'Bad', url: `${box.base}/no` }], ['k2', { label: 'Danger', url: `${box.base}/danger`, confirm: true }]]) await a.change('setKey', ID, t, k);
    await a.bind('k0', 'k0:64');
    await tile(a, 'k0').click();
    await page.locator('#history .good', { hasText: 'done' }).waitFor();
    await tile(a, 'k1').click();
    await page.locator('[data-tile=k1].err').waitFor();
    assert.match(await page.locator('#history').innerText(), /refused/i);
    await tile(a, 'k2').click();
    await tile(a, 'k2').getByText('Press again').waitFor();
    assert.ok(!box.calls.some((c) => c.url === '/danger'));
    await sleep(700); // a double click does not confirm
    await tile(a, 'k2').click();
    await until('danger', () => box.calls.some((c) => c.url === '/danger'));
    await tile(a, 'k3').click();
    await page.locator('#history', { hasText: 'has no command yet' }).waitFor();
    const before = box.calls.length;
    await page.click('#lock');
    await page.locator('#lock.locked').waitFor();
    await a.press('k0:64'); await tile(a, 'k0').click();
    await page.locator('#history', { hasText: 'locked' }).waitFor();
    assert.equal(box.calls.length, before);
    await page.click('#lock');
    await page.locator('#lock:not(.locked)').waitFor();
    await a.press('k0:64');
    await until('unlocked', () => box.calls.length === before + 1);
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); await box.close(); }
});

test('signals, settings, help, pad dialog; what was set is there after a restart', async () => {
  const a = await ready();
  let b;
  try {
    const { page } = a;
    await a.mode('edit'); await tile(a, 'k2').click();
    await page.click('[data-f="tab signals"]');
    await a.press('k0:70', 'F15');
    await page.getByText('→ Key 3').click();
    await until('bound', async () => (await a.config()).devices[0].bindings['k0:70']?.tile === 'k2');
    await page.click('#hold'); await a.press('k0:71', 'F99'); await sleep(100);
    assert.equal(await page.getByText('F99').count(), 0);
    await page.click('[data-f="tab help"]');
    await page.getByText('In three steps').waitFor();
    await page.click('[data-f="tab settings"]');
    await page.click('[data-f=sound]');
    await page.click('[data-f="lang de"]');
    await page.getByText('Sprache').waitFor();
    await page.click('[data-f="tab pads"]');
    await page.getByText('Pad bearbeiten').click();
    await page.fill('[data-f=pad-name]', 'Funktisch');
    await page.click('[data-layout=keys-16-knobs]');
    await page.getByText('MINI KEYBOARD').waitFor();
    await page.click('#pad-done');
    await page.locator('[data-tile=n2r]').waitFor();
    assert.deepEqual(a.errors, []);
    await a.close(true);
    b = await open({ data: a.data, language: 'de' });
    const c = await b.config();
    assert.deepEqual([c.devices[0].name, c.devices[0].layoutId, c.settings.sound], ['Funktisch', 'keys-16-knobs', true]);
    await b.page.getByText('Funktisch').waitFor();
    assert.ok(fs.existsSync(path.join(a.data, 'config.json.bak')));
  } finally { await (b || a).close(); }
});
