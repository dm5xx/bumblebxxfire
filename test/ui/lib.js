'use strict';
// Starts the real program with an empty data folder of its own. Pads are played in through the same functions Raw Input uses.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, ms = 8000) {
  for (const end = Date.now() + ms; ; await sleep(40)) {
    if (await fn()) return;
    if (Date.now() > end) throw new Error(`timeout: ${what}`);
  }
}
const KEYPAD = { key: 'pad-a', kind: 'hid', container: 'pad-a', vid: 0x1189, pid: 0x8890, name: '12 Key Macro Pad', keyboard: true };

async function open({ language = 'en', data = fs.mkdtempSync(path.join(os.tmpdir(), 'bxxf-')), config, size = [1280, 860] } = {}) {
  if (config) fs.writeFileSync(path.join(data, 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  const env = { ...process.env, BXXF_TEST: '1', BXXF_DATA: data };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({ executablePath: require('electron'), args: [ROOT, `--lang=${language}`, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], env, timeout: 30000 });
  const page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Out of the way of the person at this computer: a real mouse over the window, or a window that is minimized, would change the
  // test. Invisible, not moved off the screen: there Windows changes its size.
  await app.evaluate(({ BrowserWindow }, [w, h]) => { const x = BrowserWindow.getAllWindows()[0]; x.setContentSize(w, h); x.setIgnoreMouseEvents(true); x.setOpacity(0); x.setSkipTaskbar(true); x.blur(); }, size);
  await page.locator('nav button').first().waitFor();
  await app.evaluate((_, l) => global.bxxfTest.hub.change('setSettings', [{ language: l }]), language);
  await page.evaluate(() => BX.language());
  const hub = (fn, arg) => app.evaluate(fn, arg);
  return {
    app, page, data, errors,
    plug: (...pads) => hub((_, list) => global.bxxfTest.hub.hidDevices(list), pads),
    /** From now on the page cannot report the real ports of this computer. */
    ports: (...names) => hub((_, list) => { const h = global.bxxfTest.hub; h.midiPorts = () => {}; Object.getPrototypeOf(h).midiPorts.call(h, list.map((name) => ({ name }))); }, names),
    /** Down and up. While learning it waits as long as a person does at least: what comes sooner belongs to the press before. */
    async press(code, text = code, key = 'pad-a') {
      const learning = await hub((_, a) => { const h = global.bxxfTest.hub, was = Boolean(h.engine.learning); for (const phase of ['down', 'up']) h.hidInput({ key: a.key, event: { code: a.code, text: a.text, phase } }); return was; }, { code, text, key });
      if (learning) await sleep(270);
    },
    found: (key) => hub((_, k) => global.bxxfTest.hub.found({ key: k }), key),
    midi: (port, ...bytes) => hub((_, a) => global.bxxfTest.hub.midiInput(a.port, a.bytes), { port, bytes }),
    config: () => hub(() => global.bxxfTest.hub.config),
    change: (name, ...args) => hub((_, a) => global.bxxfTest.hub.change(a.name, a.args), { name, args }),
    mode: (m) => hub((_, x) => global.bxxfTest.hub.setMode(x), m),
    async close(keep = false) {
      await hub(() => { setTimeout(() => global.bxxfTest.quit(), 0); }).catch(() => {});
      const child = app.process();
      const gone = child.exitCode === null ? new Promise((r) => child.once('exit', r)) : null;
      await Promise.race([app.close().catch(() => {}), sleep(4000)]);
      if (child.exitCode === null) { await Promise.race([gone, sleep(1500)]); child.kill(); }
      await sleep(150); // helper processes let go of the folder a little later
      if (keep) return;
      try { fs.rmSync(data, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch (e) {
        if (e.code !== 'EPERM' && e.code !== 'EBUSY') throw e;
        console.warn(`left in the temp folder, Windows still holds it: ${data}`); // a busy computer, not a fault of the program
      }
    },
  };
}

/** A device that answers and remembers what was asked. */
async function device(answer = () => [200, '{"B0":2}']) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      calls.push({ method: req.method, url: req.url, body, headers: req.headers });
      const [status, text] = await answer(req, calls.length);
      if (!status) { res.destroy(); return; }
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(text);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { calls, base: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}

module.exports = { open, device, until, sleep, KEYPAD, ROOT };
