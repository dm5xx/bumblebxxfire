'use strict';
// Recorder parts (from confizius): the picture stream of the page and the "stage" the scenes play on.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const overlay = require('./overlay');

const CAPTION = 92, FPS = 15;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** ffmpeg of a Playwright installation (mjpeg in, VP9 or VP8 out): nothing has to be installed for the recorder. */
function ffmpeg() {
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache'), 'ms-playwright');
  for (const d of fs.existsSync(base) ? fs.readdirSync(base).filter(x => x.startsWith('ffmpeg-')) : []) for (const f of fs.readdirSync(path.join(base, d))) if (/^ffmpeg-(win|linux|mac)/.test(f)) return path.join(base, d, f);
  throw new Error('No ffmpeg of Playwright found: run "npx playwright install ffmpeg"');
}

/** Pictures of a page with their times. pause() cuts waiting (a restart) out of the film. */
class Film {
  constructor(page) { this.page = page; this.frames = []; this.clock = 0; this.since = null; this.last = null; }
  now() { return this.clock + (this.since === null ? 0 : Date.now() - this.since); }
  async open() {
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.cdp.on('Page.screencastFrame', f => {
      this.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
      const taken = f.metadata.timestamp || 0;
      if (taken < (this.taken || 0)) return; // on a busy computer an older picture may come after a newer one: the caption would jump back
      this.taken = taken;
      this.last = Buffer.from(f.data, 'base64');
      if (this.since !== null) this.frames.push([this.now(), this.last]);
    });
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
  }
  run() { if (this.since === null) { this.since = Date.now(); if (this.last) this.frames.push([this.clock, this.last]); } }
  pause() { this.clock = this.now(); this.since = null; }
  async save(file) {
    this.pause(); const t0 = Date.now();
    await this.cdp.send('Page.stopScreencast').catch(() => {});
    const count = Math.round(this.clock / 1000 * FPS), part = file + '.part.webm';
    const old = Number((/ffmpeg-(\d+)/.exec(ffmpeg()) || [])[1]) < 1012, codec = old ? ['-c:v', 'libvpx', '-b:v', '900k', '-crf', '14'] : ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', '-row-mt', '1'];
    const p = spawn(ffmpeg(), ['-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0', '-y', '-an', '-r', String(FPS), ...codec, '-pix_fmt', 'yuv420p', '-deadline', 'realtime', '-cpu-used', '8', '-threads', '4', part], { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = ''; p.stderr.on('data', d => { err += d; }); p.stdin.on('error', () => {});
    const done = new Promise(r => p.once('exit', r));
    for (let i = 0, k = 0; i < count; i++) {
      while (k + 1 < this.frames.length && this.frames[k + 1][0] <= i * 1000 / FPS) k++;
      if (p.exitCode !== null) break;
      if (!p.stdin.write(this.frames[k][1])) await Promise.race([new Promise(r => p.stdin.once('drain', r)), done]);
    }
    p.stdin.end();
    if (await done !== 0) throw new Error('ffmpeg: ' + err);
    if (process.env.REC_DEBUG) console.log('encoded in ' + (Date.now() - t0) + ' ms, ' + this.frames.length + ' pictures');
    fs.renameSync(part, file);
    return this.clock / 1000;
  }
}

/** What a scene can do with a page: show a caption, point, click, type, ring, take a picture. */
class Stage {
  constructor(page, lang) { this.page = page; this.lang = lang; this.at = [640, 300]; this.film = null; }
  async prepare() { await this.page.evaluate(overlay, { captionHeight: CAPTION }); }
  rec(name, ...a) { return this.page.evaluate(([n, x]) => window.__rec[n](...x), [name, a]); }
  /** In the form and in a dialog the control goes to the middle, so that the ring and what belongs to it are in view. */
  show(l) { return l.first().evaluate(e => { if (e.closest('.side, dialog')) e.scrollIntoView({ block: 'center' }); }); }
  async ring(...locators) {
    if (locators.length && this.film) await this.show(locators[0]);
    const els = []; for (const l of locators) els.push(await l.first().elementHandle());
    await this.page.evaluate(list => window.__rec.ring(list.length ? list : null), els);
  }
  async glide(x, y, ms = 750) { const far = Math.hypot(x - this.at[0], y - this.at[1]); if (far < 3) return; const t = this.film ? Math.min(ms, 250 + far) : 0; await this.rec('move', x, y, t); await sleep(t); await this.page.mouse.move(x, y, { steps: 3 }); this.at = [x, y]; }
  async place(l) { await l.first().scrollIntoViewIfNeeded(); await this.show(l); const b = await l.first().boundingBox(); return b.height > 40 && b.height < 90 ? [b.x + b.width * 0.8, b.y + b.height * 0.68] : [b.x + b.width / 2, b.y + b.height / 2]; }  // beside the name of a relay button
  async center(l) { for (let n = 0; ; n++) { try { return await this.place(l); } catch (e) { if (n > 3 || !/not attached|null/.test(e.message)) throw e; await sleep(150); } } }  // a page that draws itself again meanwhile
  async point(l) { const c = await this.center(l); await this.glide(...c); return c; }
  async click(l) { const c = await this.point(l); await sleep(this.film ? 200 : 0); await this.rec('ripple', ...c); await l.first().click(); }
  async pick(l, value) { const c = await this.point(l); await sleep(200); await this.rec('ripple', ...c); await sleep(250); await l.first().selectOption(value); }  // the list itself is a window of its own and not in the film
  async type(l, text, { slow = 70, enter = false } = {}) { await this.click(l); await l.first().press('Control+a'); await l.first().pressSequentially(text, { delay: slow }); if (enter) await l.first().press('Enter'); }
  async drag(from, to) {
    const a = await this.point(from); await this.rec('ripple', ...a); await this.page.mouse.down(); await sleep(300);
    const b = to.boxAt || await this.center(to); await this.rec('move', ...b, 1400);
    for (let i = 1; i <= 28; i++) { await this.page.mouse.move(a[0] + (b[0] - a[0]) * i / 28, a[1] + (b[1] - a[1]) * i / 28); await sleep(50); }
    await sleep(250); await this.page.mouse.move(...b); await this.page.mouse.up(); this.at = b; await this.rec('ripple', ...b);
  }
  /** A sign for something outside the computer: [German, English], or nothing to take it away. */
  sign(text, color = '#ffb347', x = 430, y = 52) { return this.rec('sign', text ? text[this.lang === 'de' ? 0 : 1] : '', color, x, y); }
  pause() { this.film.pause(); }
  resume() { this.film.run(); }
  text(de, en) { return this.lang === 'de' ? de.replace(/"([^"]+)"/g, '\u201e$1\u201c') : en.replace(/"([^"]+)"/g, '\u201c$1\u201d'); }
  /** Steps: [German, English, action]. The caption stands long enough to be read, whatever the action takes. */
  async play(steps, file) {
    await this.rec('room'); await this.rec('move', ...this.at, 0);
    this.film = new Film(this.page); await this.film.open();
    await this.rec('caption', this.text(...steps[0])); await sleep(500);
    this.film.run();
    for (const [i, [de, en, act]] of steps.entries()) {
      const text = this.text(de, en), end = this.film.now() + 1300 + 48 * text.length;
      if (i) await this.rec('caption', text);
      await sleep(900);
      if (act) await act(this);
      await sleep(Math.max(act ? 900 : 0, end - this.film.now()));
    }
    await sleep(600);
    const s = await this.film.save(file); this.film = null;
    return s;
  }
  /** Picture of an element (or several), with a ring round the controls in question. */
  async shot(file, around, rings = [], { pad = 14, max } = {}) {
    await this.rec('caption', ''); await this.rec('noMouse'); await this.ring();
    const list = [].concat(around);
    await list[0].first().evaluate(e => e.scrollIntoView({ block: 'center' }));
    if (rings.length) await this.ring(...rings);
    await sleep(350);
    const view = await this.page.evaluate(() => ({ w: innerWidth, h: innerHeight })), b = []; for (const l of [...list, ...rings]) b.push(await l.first().boundingBox());
    const x = Math.max(0, Math.min(...b.map(q => q.x)) - pad), y = Math.max(0, Math.min(...b.map(q => q.y)) - pad);
    const clip = { x, y, width: Math.min(view.w, Math.max(...b.map(q => q.x + q.width)) + pad) - x, height: Math.min(view.h, Math.max(...b.map(q => q.y + q.height)) + pad) - y };
    if (max) clip.height = Math.min(clip.height, max);
    await this.page.screenshot({ path: file, clip }); await this.ring();
  }
}
module.exports = { Stage, sleep };
