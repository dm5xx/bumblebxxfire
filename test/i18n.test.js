'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { translate, de } = require('../src/core/i18n');
const { texts } = require('../tools/texts');

test('every text has a German translation with the same places', () => {
  assert.deepEqual([...texts().keys()].filter((s) => !Object.hasOwn(de, s)), []);
  const places = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [en, d] of Object.entries(de)) assert.equal(places(d), places(en), en);
});
test('values are put in and translated, unknown texts stay', () => {
  assert.equal(translate('de', 'Key {n}', { n: 3 }), 'Taste 3');
  assert.equal(translate('en', 'Key {n}', { n: 3 }), 'Key 3');
  assert.equal(translate('de', 'The key could not be saved: {error}', { error: 'Not allowed' }), 'Die Taste konnte nicht gespeichert werden: Nicht erlaubt');
  assert.equal(translate('de', 'nobody wrote this {x}'), 'nobody wrote this {x}');
  assert.equal(translate('de', 'constructor'), 'constructor');
});
