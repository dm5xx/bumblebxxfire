'use strict';
// A program with one pad of 12 keys in its list, for the tests of daily use.
const { open, KEYPAD } = require('./lib');

const ID = 'hid:1189:8890';
async function ready(options) {
  const a = await open(options);
  await a.plug(KEYPAD);
  await a.change('addDevice', 'pad-a', { layoutId: 'keys-12', name: 'Shack' });
  a.key = (tile) => a.config().then((c) => (c.profiles.find((p) => p.name === c.activeProfile).keys[ID] || {})[tile]);
  a.bind = (tile, code) => a.app.evaluate((_, x) => { global.bxxfTest.hub.bind(x.id, x.tile, x.code, x.code); }, { id: ID, tile, code });
  return a;
}
const tile = (a, id) => a.page.locator(`[data-tile=${id}]`);

module.exports = { ID, ready, tile };
