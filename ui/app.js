'use strict';
// Start of the page: tabs, top bar, messages of the program.
(() => {
  const { S, h, t, draw, call } = BX;
  const PAGES = [['pads', 'Pads'], ['signals', 'Signals'], ['settings', 'Settings'], ['help', 'Help']];
  const renderPage = () => (S.page === 'pads' ? BX.pads.render() : BX.pages[S.page]());

  function go(page) {
    S.page = page;
    for (const [id] of PAGES) BX.$(`page-${id}`).classList.toggle('on', id === page);
    top();
    banner();
    renderPage();
  }

  function top() {
    draw(BX.$('nav'), PAGES.map(([id, name]) => { const b = h('button', { type: 'button', role: 'tab', 'data-f': `tab ${id}`, 'aria-selected': String(S.page === id), onclick: () => go(id) }, t(name)); b.classList.toggle('on', S.page === id); return b; }));
    const s = S.snap;
    const on = s.devices.filter((d) => d.online).length;
    const lock = h('button.x.lock', { id: 'lock', type: 'button', 'aria-pressed': String(s.paused), title: t('Locks all keys at once. Nothing fires.'), onclick: () => call('pause', !s.paused) }, s.paused ? `🔒 ${t('Locked: click to unlock')}` : `🔓 ${t('Lock the keys')}`);
    lock.classList.toggle('locked', s.paused);
    const pads = h('span.b', null, t('{on} of {all} pads', { on, all: s.devices.length }));
    pads.classList.add(on && on === s.devices.length ? 'ok' : on ? 'warn' : 'off');
    draw(BX.$('badges'), s.devices.length > 0 && pads, s.devices.length > 0 && lock);
    document.body.classList.toggle('paused', s.paused);
  }

  function banner() {
    draw(BX.$('banner'), S.snap.mode === 'edit' && S.snap.devices.length > 0 && h('div.alert', null, t('Set up: click a key and choose what it does. Nothing fires now.'), h('span.gap'), h('button.x.p', { id: 'ready', onclick: () => BX.setMode('live') }, t('Done, use the pad'))));
  }

  BX.setMode = async (mode) => { await call('mode', mode); };
  BX.language = async () => { S.language = await call('language'); document.documentElement.lang = S.language; S.status.clear(); everything(); };
  // A new drawing between mouse down and up would take the button away and the click with it: it waits for the end of the click.
  let down = false, late = false, from = [0, 0];
  function everything() {
    if (down) { late = true; return; }
    top(); banner(); renderPage(); if (S.redraw) S.redraw();
  }
  const released = () => { if (down) setTimeout(() => { down = false; if (late) { late = false; everything(); } }); };
  addEventListener('pointerdown', (e) => { down = true; from = [e.clientX, e.clientY]; }, true);
  addEventListener('pointermove', (e) => { // the "up" went to the list of a select; a move on the spot comes from the browser itself
    if (down && !e.buttons && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 3) released();
  }, true);
  for (const name of ['pointerup', 'pointercancel', 'dragend', 'blur']) addEventListener(name, (e) => { if (name !== 'blur' || e.target === window) released(); }, true);

  /** What happened to a key says nothing about the command it has now. */
  function forget(before, now) {
    if (!before) return;
    const does = (s, id, tile) => { const k = (s.keys[id] || {})[tile] || {}; return JSON.stringify([s.activeProfile, k.mode, k.url, k.method, k.body, k.profile]); };
    for (const [k, { id, tile }] of S.status) if (does(before, id, tile) !== does(now, id, tile)) S.status.delete(k);
  }

  let audio = null;
  /** High = worked, low = did not. */
  function beep(ok) {
    audio ||= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain(), now = audio.currentTime;
    o.frequency.value = ok ? 1100 : 220;
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (ok ? 0.09 : 0.35));
    o.connect(g).connect(audio.destination);
    o.start(now);
    o.stop(now + 0.4);
  }

  let said = { text: '', at: 0 };
  /** A knob that fails at every step says so once. */
  function complain(text) {
    if (said.text === text && Date.now() - said.at < 9000) return;
    said = { text, at: Date.now() };
    BX.toast(text, { bad: true });
  }

  const LOG = { ok: 'done', failed: '', empty: 'has no command yet', paused: 'locked', busy: 'still busy, press ignored', armed: 'waits for the second press' };
  const handlers = {
    snapshot(s) { forget(S.snap, s); S.snap = s; BX.midi.want(s.midi, s.midiAll ? null : s.devices.filter((d) => d.kind === 'midi').map((d) => d.port)); everything(); },
    state(e) {
      if (e.state in LOG) {
        S.log.unshift({ at: Date.now(), name: BX.device(e.id) ? BX.nameOf(e.id, e.tile) : '', text: e.state === 'failed' ? e.error : LOG[e.state], values: e.values, bad: !['ok', 'armed'].includes(e.state), url: e.url || (e.profile ? `⇄ ${e.profile}` : ''), ms: e.ms });
        S.log.length = Math.min(S.log.length, 200);
        if (S.page === 'pads') BX.pads.history();
        if (e.state === 'failed') complain(`${e.label || BX.nameOf(e.id, e.tile)}: ${t(e.error, e.values)}`);
      }
      if (S.snap.settings.sound && (e.state === 'ok' || e.state === 'failed')) beep(e.state === 'ok');
      BX.pads.state(e);
    },
    input(e) {
      if (S.hold) return;
      S.signals.unshift({ ...e, at: Date.now() });
      S.signals.length = Math.min(S.signals.length, 200);
      if (S.page !== 'signals' || S.soon) return;
      S.soon = requestAnimationFrame(() => { S.soon = null; if (S.page === 'signals') BX.pages.signals(); }); // a turned controller sends hundreds
    },
    pick({ id, tile }) { if (!S.dialog && S.page === 'pads') BX.pads.select(id, tile); },
    learn(l) {
      const was = S.learn;
      S.learn = l;
      if (l && S.page !== 'pads') go('pads');
      everything();
      if (l && !S.dialog) BX.dialogs.learn();
      if (was && !l && was.of === 1) BX.pads.select(was.id, was.tile);
    },
    learned({ id, tile, before }) { if (before) BX.toast(t('This key belonged to {name} before.', { name: BX.nameOf(id, before) })); },
    found({ key, id }) { if (S.found) S.found(key, id); },
    gone() { if (S.dialog && ['add', 'learn'].includes(S.dialog.dataset.dialog)) S.dialog.close(); },
    midi: (m) => BX.midi.send(m),
    notice: ({ text, values, bad }) => BX.toast(t(text, values), { bad }),
  };

  // Enter that is held down would press a button again and again, and so confirm a dangerous key by itself
  addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter' && e.target.matches('button')) e.preventDefault(); });
  addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.altKey || S.dialog || S.page !== 'pads' || S.snap.mode !== 'edit' || e.target.matches('input,textarea')) return;
    const act = { z: BX.undo, c: BX.editor.copy, v: BX.editor.paste }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  });
  for (const name of ['dragover', 'drop']) addEventListener(name, (e) => e.preventDefault()); // a dropped file must not replace the page

  new ResizeObserver(([e]) => document.documentElement.style.setProperty('--head', `${e.target.offsetHeight}px`)).observe(document.querySelector('header'));

  (async () => {
    // messages that come before the first answer wait for it
    let ready = false;
    const waiting = [];
    for (const [name, handler] of Object.entries(handlers)) window.bxxf.on(name, (data) => (ready ? handler(data) : waiting.push([handler, data])));
    const start = await call('start');
    Object.assign(S, { ...start, snap: start.snapshot });
    document.documentElement.lang = S.language;
    ready = true;
    handlers.snapshot(S.snap);
    for (const [handler, data] of waiting) handler(data);
    go('pads');
    if (start.notice) BX.toast(t(start.notice.text, start.notice.values), { bad: start.notice.bad });
  })();
})();
