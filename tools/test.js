'use strict';
// npm test: everything that has to be right before a commit, side by side: unit tests with coverage, the program itself
// with played-in pads, the code index. Prints one line per part and the output of a part that failed.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bxxf-test-'));
const lcov = path.join(tmp, 'lcov.info');

function run(name, args) {
  const at = Date.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd: ROOT });
    let out = '';
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} (${((Date.now() - at) / 1000).toFixed(1)} s)`);
      if (code !== 0) console.log(out.replace(/^/gm, '     '));
      done({ ok: code === 0, out });
    });
  });
}

(async () => {
  const unit = run('unit tests', ['--test', '--experimental-test-coverage', '--test-coverage-include=src/core/**', '--test-coverage-include=src/adapters/**',
    '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=lcov', `--test-reporter-destination=${lcov}`, 'test/*.test.js']);
  const results = await Promise.all([
    unit,
    unit.then(() => run('coverage', ['tools/coverage-gate.js', lcov])).then((r) => { if (r.ok) console.log(r.out.trimEnd().replace(/^/gm, '     ')); return r; }),
    run('program', ['--test', '--test-reporter=spec', 'test/ui/*.test.js']),
    fs.existsSync(path.join(ROOT, 'tools', 'gen_context.py')) ? new Promise((done) => {
      const c = spawn('python', ['tools/gen_context.py', '--check'], { cwd: ROOT, stdio: 'inherit' });
      c.on('error', () => done({ ok: false }));
      c.on('close', (code) => { console.log(`${code === 0 ? 'ok  ' : 'FAIL'} code index`); done({ ok: code === 0 }); });
    }) : { ok: true },
  ]);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})();
