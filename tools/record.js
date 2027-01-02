'use strict';
// Makes the pictures and films of README, website and suite page from the real program:
//   node tools/record.js [film ...] [--lang de|en] [--shots] [--films]    -> docs/media/{de,en}/*.png, *.webm
// Needs the ffmpeg of a Playwright installation (npx playwright install ffmpeg).
const fs = require('node:fs'), path = require('node:path');
const { sleep } = require('./record/lib');
const { films, shots } = require('./record/scenes');

const args = process.argv.slice(2), at = args.indexOf('--lang');
const langs = at < 0 ? ['de', 'en'] : [args[at + 1]];
const only = args.filter((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
const both = args.includes('--shots') === args.includes('--films');
if (langs.some((l) => !['de', 'en'].includes(l)) || only.some((t) => !films[t])) { console.error(`--lang de|en; films: ${Object.keys(films).join(' ')}`); process.exit(2); }

async function play(lang, name) {
  const s = await films[name].open(lang);
  try { console.log(`${lang}/${name}.webm ${(await s.play(films[name].steps, path.join(dir(lang), `${name}.webm`))).toFixed(0)} s`); check(s); } finally { await s.close(); }
}
async function take(lang, group) {
  const s = await group.open(lang);
  try { await group.take(s, async (name) => { await sleep(300); await s.page.mouse.move(2, 2); await s.page.screenshot({ path: path.join(dir(lang), `${name}.png`) }); }); check(s); } finally { await s.close(); }
}
const check = (s) => { if (s.a.errors.length) throw new Error(`errors in the page: ${s.a.errors.join(' | ')}`); };
const dir = (lang) => { const d = path.join(__dirname, '..', 'docs', 'media', lang); fs.mkdirSync(d, { recursive: true }); return d; };

(async () => {
  const jobs = [];
  for (const lang of langs) {
    if (both || args.includes('--films')) for (const name of Object.keys(films)) if (!only.length || only.includes(name)) jobs.push([`${lang} ${name}`, () => play(lang, name)]);
    if ((both || args.includes('--shots')) && !only.length) shots.forEach((g, i) => jobs.push([`${lang} pictures ${i + 1}`, () => take(lang, g)]));
  }
  let failed = 0;
  // Three programs at a time: with more the films begin to stutter.
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) { try { await job[1](); } catch (e) { failed++; console.error(`FAILED ${job[0]}: ${e.message.split('\n').slice(0, 4).join(' ')}`); } }
  }));
  process.exit(failed ? 1 : 0);
})();
