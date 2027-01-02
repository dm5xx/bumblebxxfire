'use strict';
// Finds the texts a user can see in the source and compares them with the German translation (used by test/i18n.test.js).
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const files = () => [...['ui', 'src', 'src/core', 'src/adapters'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`))]
  .filter((f) => !/core\/(de|i18n|keynames|codes)\.js$|titlebar\.js$|rawinput-api\.js$/.test(f));
const unquote = (s) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1');

/** Every quoted text that is surely shown: the argument of t(), card(), ModelError(), or a sentence in a table. */
function texts() {
  const out = new Map();
  for (const f of files()) {
    const code = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    const add = (s) => out.set(unquote(s), f);
    for (const m of code.matchAll(/\b(?:t|ModelError|tell)\(\s*'((?:[^'\\]|\\.)+)'/g)) add(m[1]);
    for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)+)'/g)) if (/^[A-Z0-9][^<>=;]* [^<>=;]*$/.test(m[1]) && /[a-z]{2}/.test(m[1])) add(m[1]);
  }
  return out;
}

module.exports = { texts };
if (require.main === module) {
  const { de } = require('../src/core/i18n');
  for (const [s, f] of texts()) if (!Object.hasOwn(de, s)) console.log(`${f}\t${s}`);
}
