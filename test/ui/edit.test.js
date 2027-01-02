'use strict';
// Setting up keys and profiles.
const test = require('node:test');
const assert = require('node:assert/strict');
const { until } = require('./lib');
const { ID, ready, tile } = require('./ready');

test('editing: fields save themselves, colours, copy and paste, swap, several keys, undo', async () => {
  const a = await ready();
  const { page } = a;
  try {
    await a.mode('edit');
    await tile(a, 'k0').click();
    await page.click('#what'); await page.click('[data-what=http]');
    await page.fill('[data-f=web-url]', '192.168.1.5/on'); await page.fill('[data-f=web-name]', 'Beam');
    await page.click('#web-use');
    await until('saved', async () => (await a.key('k0'))?.url === 'http://192.168.1.5/on');
    await page.fill('[data-f=label]', 'Beam 20 m'); await page.keyboard.press('Tab');
    await page.click('[data-f="color red"]');
    await until('colour', async () => (await a.key('k0')).color === 'red');
    assert.equal((await a.key('k0')).label, 'Beam 20 m');
    await page.getByText('More options').click();
    await page.fill('[data-f=url]', 'ftp://x'); await page.keyboard.press('Tab');
    await page.getByText('The address must start with').waitFor();
    await page.fill('[data-f=url]', 'http://192.168.1.5/on'); await page.keyboard.press('Tab');
    await page.selectOption('[data-f=method]', 'POST');
    await page.fill('[data-f=body]', '{"a":1}'); await page.keyboard.press('Tab');
    await page.click('[data-f=confirm]');
    await until('confirm', async () => (await a.key('k0')).confirm === true);
    await page.click('#copy');
    await tile(a, 'k1').click(); await page.click('#paste');
    await until('pasted', async () => (await a.key('k1'))?.body === '{"a":1}');
    await tile(a, 'k1').focus(); await page.keyboard.press('Delete');
    await until('cleared', async () => !(await a.key('k1')));
    await tile(a, 'k1').focus(); await page.keyboard.press('Control+z');
    await until('undone', async () => (await a.key('k1'))?.body === '{"a":1}');
    await tile(a, 'k0').dragTo(tile(a, 'k5'));
    await until('swapped', async () => (await a.key('k5'))?.label === 'Beam 20 m' && !(await a.key('k0')));
    await tile(a, 'k8').click(); await tile(a, 'k9').click({ modifiers: ['Control'] });
    await page.click('[data-f="color blue"]');
    await until('both', async () => (await a.key('k8'))?.color === 'blue' && (await a.key('k9'))?.color === 'blue');
    await tile(a, 'k0').focus(); await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.tile), 'k4');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('profiles: new, rename, change by key, delete and undo', async () => {
  const a = await ready();
  const { page } = a;
  try {
    await page.click('#profiles');
    await page.fill('#profile-new', 'Contest'); await page.click('#profile-add');
    await page.locator('[data-f="rename Contest"]').waitFor();
    await page.fill('[data-f="rename Standard"]', 'Home'); await page.keyboard.press('Tab');
    await page.locator('[data-f="rename Home"]').waitFor();
    await page.fill('#profile-new', 'Home'); await page.keyboard.press('Enter');
    await page.getByText('taken').waitFor();
    await page.getByText('Close', { exact: true }).click();
    await a.mode('edit'); await tile(a, 'k0').click();
    await page.click('#what'); await page.click('[data-what=profile]'); await page.click('[data-profile=Home]');
    await a.mode('live');
    await tile(a, 'k0').click();
    await page.locator('[data-f="profile Home"].on').waitFor();
    await page.click('#profiles'); await page.click('[aria-label="Delete Contest"]');
    await until('gone', async () => (await a.config()).profiles.length === 1);
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await until('back', async () => (await a.config()).profiles.length === 2);
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});
