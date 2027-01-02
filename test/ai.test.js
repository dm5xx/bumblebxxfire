'use strict';
// AI.md promises that an AI can write a file the program accepts: its example goes through the real import.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../src/core/model');
const { parseUrl } = require('../src/core/actions');
const doc = fs.readFileSync(path.join(__dirname, '..', 'AI.md'), 'utf8');
const example = () => JSON.parse(/```json\n([\s\S]*?)```/.exec(doc)[1]);

test('the example of AI.md is taken over completely, nothing is dropped', () => {
  const config = M.empty();
  assert.equal(M.importProfile(config, example()), 'Contest');
  const [id] = Object.keys(example().profile.keys);
  assert.deepEqual(M.activeProfile(config).keys[id], example().profile.keys[id]);
  for (const key of Object.values(M.activeProfile(config).keys[id])) assert.ok(parseUrl(key.url));
});

test('keys taught on this computer stay when the file of the AI comes back', () => {
  const config = M.empty();
  M.importProfile(config, example());
  const [dev] = config.devices;
  M.bind(config, dev.id, 'k0', 'k0:64', 'F13');
  const file = M.exportProfile(config, 'Contest');
  file.profile.name = 'AI';
  file.devices = [];
  M.importProfile(config, file);
  assert.equal(M.codeOf(config.devices[0], 'k0'), 'k0:64');
  assert.equal(M.keyOf(config, dev.id, 'k0').label, 'Beam');
});

test('the guard times and limits in AI.md are those of the program', () => {
  const named = /`guard`: ([\d, or]+) =/.exec(doc)[1].match(/\d+/g).map(Number);
  assert.deepEqual(named, M.GUARDS.filter(Boolean));
  assert.ok(doc.includes(`${M.LIMITS.label} characters`));
});
