'use strict';
// The pads page: profiles, pads as bank cards, keys.
(() => {
  const { S, h, t, draw, call, change, key, nameOf, codeOf } = BX;
  const folded = new Set(JSON.parse(localStorage.getItem('folded') || '[]'));
  const tiles = new Map(); // "<pad>|<tile>" -> element
  const at = (id, tile) => `${id}|${tile}`;
  const narrow = matchMedia('(max-width:1020px)');
  const isEdit = () => S.snap.mode === 'edit';

  /** What a key does, in one short line. */
  function short(k) {
    if (!k) return '';
    if (k.mode === 'profile') return k.profile ? `⇄ ${k.profile}` : '';
    return (k.url || '').replace(/^https?:\/\/([^/?#]*@)?/i, '');
  }
  const usable = (k) => Boolean(k && (k.mode === 'profile' ? k.profile : k.url));

  function select(id, tile, add) {
    if (document.activeElement.matches('#editor input,#editor textarea')) document.activeElement.blur(); // saves what was typed for the key before
    if (S.picked && S.picked.id === id && add) {
      if (S.set.has(tile) && S.set.size > 1) S.set.delete(tile); else S.set.add(tile);
    } else S.set = new Set([tile]);
    S.picked = { id, tile: S.set.has(tile) ? tile : [...S.set].at(-1) };
    for (const [k, el] of tiles) el.classList.toggle('sel', k.startsWith(`${id}|`) && S.set.has(k.slice(id.length + 1)));
    BX.editor.render();
    const form = BX.$('editor');
    if (form && !add && narrow.matches) form.scrollIntoView({ block: 'start', behavior: 'smooth' }); // it is below all pads then
  }

  function keyButton(dev, tile, small) {
    const k = key(dev.id, tile.id);
    const code = codeOf(dev, tile.id);
    const sign = { left: '↺ ', push: '● ', right: '↻ ' }[tile.part] || '';
    const edit = isEdit();
    const drawn = S.snap.activeProfile;
    const press = () => (drawn === S.snap.activeProfile ? call('fire', dev.id, tile.id) : BX.toast(t('The profile has just changed. Look and press again.')));
    const title = [BX.partName(tile.id), short(k), code ? t('Sends: {code}', { code: dev.bindings[code].text }) : t('Not learned yet')].filter(Boolean).join('\n');
    const el = h('button.key', {
      type: 'button', title, draggable: edit ? 'true' : null, 'data-tile': tile.id, 'data-f': `tile ${at(dev.id, tile.id)}`, 'aria-label': nameOf(dev.id, tile.id),
      style: k && k.color ? { '--gc': S.colors[k.color] } : null,
      onclick: (e) => (isEdit() ? select(dev.id, tile.id, e.ctrlKey || e.shiftKey) : press()),
      onkeydown: (e) => move(e, dev, tile),
      ondragstart: (e) => e.dataTransfer.setData('text/plain', at(dev.id, tile.id)),
      ondragover: (e) => { e.preventDefault(); el.classList.add('drop'); },
      ondragleave: () => el.classList.remove('drop'),
      ondrop: async (e) => {
        e.preventDefault();
        el.classList.remove('drop');
        const from = e.dataTransfer.getData('text/plain');
        if (!from.startsWith(`${dev.id}|`) || from === at(dev.id, tile.id)) return;
        if (await change('swapKeys', dev.id, from.slice(dev.id.length + 1), tile.id) !== undefined) { select(dev.id, tile.id); BX.toast(t('Keys swapped'), { undo: true }); }
      },
    }, h('span.n', null, sign + nameOf(dev.id, tile.id)), edit && usable(k) && h('span.l2', null, short(k)), h('span.lk', null));
    if (small) el.classList.add('small');
    if (tile.part === 'round') el.classList.add('round');
    if (!usable(k)) el.classList.add('void');
    if (!code) el.classList.add('unlearned');
    if (edit && S.picked && S.picked.id === dev.id && S.set.has(tile.id)) el.classList.add('sel');
    tiles.set(at(dev.id, tile.id), el);
    mark(dev.id, tile.id);
    return el;
  }

  /** Arrow keys walk over the pad. */
  function move(e, dev, from) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (isEdit() && e.key === 'Delete') { e.preventDefault(); BX.editor.clear(); return; }
    if (!way) return;
    e.preventDefault();
    const sub = { left: 0, push: 1, right: 2 };
    const pos = (x) => [x.x, x.y * 3 + (sub[x.part] ?? 1)];
    const [fx, fy] = pos(from);
    const next = dev.layout.tiles.filter((x) => { const [a, b] = pos(x); return way[0] ? (a - fx) * way[0] > 0 && Math.abs(b - fy) <= 1.5 : (b - fy) * way[1] > 0 && Math.abs(a - fx) < 1; })
      .sort((a, b) => Math.hypot(pos(a)[0] - fx, pos(a)[1] - fy) - Math.hypot(pos(b)[0] - fx, pos(b)[1] - fy))[0];
    if (next) tiles.get(at(dev.id, next.id)).focus();
  }

  function grid(dev) {
    const l = dev.layout;
    const small = l.cols > 8;
    const cells = [];
    if (l.lcd) cells.push(h('div.lcd', { style: { 'grid-column': `${l.lcd.x + 1} / span ${l.lcd.w}`, 'grid-row': `${l.lcd.y + 1} / span ${l.lcd.h}` } }, t('Display of the pad')));
    const knobs = new Map();
    for (const tile of l.tiles) {
      const el = keyButton(dev, tile, small);
      const cell = (n) => (Number.isInteger(n) ? `${n + 1}` : `${Math.floor(n) + 1} / span 2`); // a large knob lies between two cells
      const place = { 'grid-column': cell(tile.x), 'grid-row': cell(tile.y) };
      if (tile.knob === undefined) { for (const [k, v] of Object.entries(place)) el.style.setProperty(k, v); cells.push(el); continue; }
      if (!knobs.has(tile.knob)) { const box = h('div.knob', { style: place }); knobs.set(tile.knob, box); cells.push(box); }
      knobs.get(tile.knob).append(el);
    }
    return h('div.keys', { style: { 'grid-template-columns': `repeat(${l.cols}, minmax(0, ${small ? 120 : 200}px))` } }, cells);
  }

  function bank(dev) {
    const shut = folded.has(dev.id);
    const el = h('div.card.bank', { 'data-device': dev.id });
    el.classList.toggle('folded', shut);
    el.classList.toggle('offline', !dev.online);
    el.append(h('div.bhead', null,
      h('span.led', { title: dev.online ? t('Connected') : t('Not plugged in') }), // colour below
      h('button.fold', { type: 'button', 'aria-expanded': String(!shut), 'data-f': `fold ${dev.id}`, onclick: () => {
        if (folded.has(dev.id)) folded.delete(dev.id); else folded.add(dev.id);
        localStorage.setItem('folded', JSON.stringify([...folded]));
        render();
      } }, h('span.chev', { 'aria-hidden': 'true' }), h('span.t', null, dev.name)),
      h('span.l', null, t(dev.layout.name)), !dev.online && h('span.b.off', null, t('Not plugged in')), h('span.gap'),
      isEdit() && h('button.x.s', { disabled: !dev.online, title: dev.online ? null : t('Plug the pad in first'), onclick: () => call('learn', dev.id, dev.layout.tiles.map((x) => x.id)) }, t('Learn all keys')),
      isEdit() && h('button.x.s', { onclick: () => BX.dialogs.pad(dev) }, t('Edit pad'))), grid(dev));
    el.querySelector('.led').classList.toggle('on', dev.online);
    return el;
  }

  /** Shows the last thing that happened to a key. */
  function mark(id, tile) {
    const el = tiles.get(at(id, tile));
    if (!el) return;
    const s = S.status.get(at(id, tile)) || {};
    const k = key(id, tile) || {};
    el.classList.toggle('run', s.state === 'running');
    el.classList.toggle('armed', s.state === 'armed');
    el.classList.toggle('fine', s.state === 'ok' && Date.now() - s.at < 700);
    el.classList.toggle('err', s.state === 'failed');
    el.querySelector('.lk').textContent = s.state === 'failed' ? '!' : { open: '↗', profile: '⇄' }[k.mode] || (k.confirm ? '2×' : '');
    const name = el.querySelector('.n');
    if (s.state === 'armed') name.textContent = t('Press again');
    else if (name.textContent === t('Press again')) name.textContent = nameOf(id, tile);
  }

  function state(e) {
    const k = at(e.id, e.tile);
    if (['empty', 'guarded', 'paused', 'busy'].includes(e.state)) { shake(k); return; }
    if (e.of !== undefined && e.of !== S.snap.activeProfile) return; // the answer to a command of another profile
    S.status.set(k, { ...e, at: Date.now() });
    mark(e.id, e.tile);
    if (e.state === 'failed') shake(k);
    if (e.state === 'ok') setTimeout(() => mark(e.id, e.tile), 720);
  }
  function shake(k) {
    const el = tiles.get(k);
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth; // starts the animation again
    el.classList.add('shake');
  }

  const logRow = (e) => h('div', null, h('i', null, BX.clock(e.at)), h('b', null, e.name), h(`span${e.bad ? '.bad' : '.good'}`, null, t(e.text, e.values)), h('span.gap'), h('i', null, e.url), h('i', null, e.ms ? `${e.ms} ms` : ''));
  function history() {
    const box = BX.$('history');
    if (box) draw(box, S.log.length ? S.log.slice(0, 50).map(logRow) : h('div.none', null, t('Nothing has fired yet.')));
  }

  function bar() {
    const s = S.snap;
    const mode = (m, label, title) => h('button', { type: 'button', role: 'radio', title, 'aria-checked': String(s.mode === m), 'data-f': `mode ${m}`, onclick: () => BX.setMode(m) }, label);
    const seg = h('div.seg', { role: 'radiogroup', 'aria-label': t('Mode') }, mode('live', `▶ ${t('Use')}`, t('A click or a key press fires')), mode('edit', `✎ ${t('Set up')}`, t('A click or a key press chooses the key')));
    seg.classList.toggle('edit', isEdit());
    return h('div.bar', null, h('span.l', null, t('Profile')), h('div.chips', null,
      s.profiles.map((name) => { const c = h('button.chip', { type: 'button', 'data-f': `profile ${name}`, 'aria-pressed': String(name === s.activeProfile), title: name, onclick: () => name !== s.activeProfile && change('switchProfile', name) }, name); c.classList.toggle('on', name === s.activeProfile); return c; }),
      h('button.chip', { id: 'profiles', onclick: BX.dialogs.profiles, title: t('New, rename, delete, save, load') }, t('Edit ...'))),
    h('span.gap'), seg, isEdit() && h('button.x', { id: 'undo', disabled: !s.canUndo, onclick: BX.undo, title: 'Ctrl+Z' }, `↶ ${t('Undo')}`), h('button.x.p', { id: 'add', onclick: () => BX.dialogs.add() }, t('+ Add pad')));
  }

  const hello = () => h('div.card.hello', null, h('h2', null, t('Every key a command')), h('p', null, t('Plug in a keypad or a MIDI pad and give each key a web address. One press, and it fires.')),
    h('div.steps', null, [['keys-16-knobs', 'n0p', '1. Press a key', 'The program sees which pad it is.'], ['keys-3-knob', 'k1', '2. Choose the picture', 'Tap the one that looks like your pad.'], ['keys-12', 'k5', '3. Choose what it does', 'Switch an antenna, open a page. Done!']]
      .map(([l, mark, title, text]) => h('div', null, h('span.frame', null, BX.picture(S.layouts.find((x) => x.id === l), { mark })), h('b', null, t(title)), t(text)))),
    h('button.x.p.large', { id: 'first', onclick: () => BX.dialogs.add() }, t('Let\'s go')));

  let side = null;
  function render() {
    tiles.clear();
    const s = S.snap;
    if (!s.devices.length) { side = null; draw(BX.$('page-pads'), hello()); return; }
    if (S.picked && !(BX.device(S.picked.id) || { layout: { tiles: [] } }).layout.tiles.some((x) => x.id === S.picked.tile)) { S.picked = null; S.set.clear(); }
    if (isEdit() && !S.picked) { S.picked = { id: s.devices[0].id, tile: s.devices[0].layout.tiles[0].id }; S.set = new Set([S.picked.tile]); }
    side = isEdit() ? side || h('div.card.side', { id: 'editor' }) : null;
    const typing = side && side.contains(document.activeElement) ? document.activeElement : null; // the editor stays the same element, only the focus gets lost
    BX.drawing = true; // it leaves the page for a moment; draw() ends this
    const work = h('div.work', null, h('div', null, s.devices.map(bank), h('div.card', null, h('h2', null, t('Last commands'), h('span.gap'), h('button.x.s', { onclick: () => { S.log = []; history(); } }, t('Clear'))), h('div.dbg', { id: 'history' }))), side);
    work.classList.toggle('edit', isEdit());
    draw(BX.$('page-pads'), bar(), work);
    if (typing) typing.focus({ preventScroll: true });
    history();
    BX.editor.render();
  }

  BX.pads = { render, state, select, history, short, usable };
})();
