'use strict';
// Dialogs: add a pad, edit a pad, profiles, ready-made addresses.
(() => {
  const { S, h, t, draw, call, change } = BX;
  const toasts = BX.$('toasts');

  /** Opens a dialog; `fill(box, close)` draws it and may be called again. */
  function open(name, fill, closed) {
    const box = h('div', { tabindex: '-1', autofocus: true }); // no button has the focus: an Enter typed by the pad must not press it
    const d = h('dialog', { 'data-dialog': name }, box);
    const close = () => d.close();
    const show = () => { fill(box, close); const title = box.querySelector('h2'); if (title) d.setAttribute('aria-label', title.textContent); };
    d.addEventListener('cancel', (e) => { // Esc may come from the pad that is being looked for
      e.preventDefault();
      const was = `${S.learn && S.learn.at} ${box.querySelectorAll('.past').length}`;
      setTimeout(() => { if (d.isConnected && was === `${S.learn && S.learn.at} ${box.querySelectorAll('.past').length}`) close(); }, 250);
    });
    d.addEventListener('close', () => {
      if (S.dialog === d) { S.dialog = null; S.redraw = null; }
      if (d.contains(toasts)) (S.dialog || document.body).append(toasts);
      d.remove();
      if (closed) closed();
    });
    d.append(toasts); // behind an open dialog nobody could press "Undo"
    document.body.append(d);
    S.dialog = d;
    S.redraw = show;
    show();
    d.showModal();
    return close;
  }
  const end = (...buttons) => h('div.row.end', null, buttons);
  const label = (text, input) => { const el = h('label.f', null, h('span', null, text), input); return el; };

  // ---- the assistant: find the pad, choose its picture, press its keys ----
  const STEPS = ['Press a key', 'Choose the picture', 'Press the keys', 'Done!'];
  const stepper = (v, name, text, min, max, redraw) => {
    const set = (n) => { v.custom[name] = Math.min(max, Math.max(min, n)); redraw(); };
    return h('div.stepper', null, h('span', null, text), h('button.x', { 'aria-label': `${text} -`, 'data-f': `${name} -`, disabled: v.custom[name] <= min, onclick: () => set(v.custom[name] - 1) }, '−'), h('b', { 'data-size': name }, String(v.custom[name])),
      h('button.x', { 'aria-label': `${text} +`, 'data-f': `${name} +`, disabled: v.custom[name] >= max, onclick: () => set(v.custom[name] + 1) }, '+'));
  };
  /** Pictures to choose from. `choose(id)` is called with the layout. */
  function pictures(v, midi, hint, choose) {
    const list = S.layouts.filter((l) => l.midi === midi);
    list.sort((a, b) => Number(b.id === hint) - Number(a.id === hint));
    const card = (id, name, picture) => h('button.pic', { type: 'button', 'data-layout': id, 'aria-pressed': String(v.layoutId === id), onclick: () => choose(id) }, h('span.frame', null, picture), h('b', null, name), id === hint && id !== 'custom' && h('span.b.ok', null, t('Probably this one')));
    return h('div.pics', null, list.map((l) => card(l.id, t(l.name), BX.picture(l))), card('custom', t('Looks different'), h('span.big', null, '?')));
  }
  const ownSize = (v, redraw) => h('div.own', null, h('span.frame', null, BX.picture(BX.ownLayout(v.custom))), h('div', null,
    stepper(v, 'cols', t('Keys side by side'), 1, S.size.cols, redraw), stepper(v, 'rows', t('Rows of keys'), 1, S.size.rows, redraw), stepper(v, 'knobs', t('Knobs to turn'), 0, S.size.knobs, redraw)));

  /** What to do with the real key, in words that fit its kind. */
  const ask = (l, tile) => {
    const x = l.tiles.find((y) => y.id === tile);
    return { left: 'Turn this knob to the left', push: 'Push down on this knob', right: 'Turn this knob to the right' }[x && x.part] || 'Press the key that lights up here';
  };
  /** The maker's page where the pad itself is set up (what its keys send, lights, firmware). */
  const setup = (l) => h('div.maker', null, l.hint && h('p', null, t(l.hint)), h('p', null, t('What the keys send is set on the page of the maker:'), ' ', h('button.x.s', { id: 'maker', onclick: () => call('maker', l.id) }, new URL(l.setup).host.replace('www.', ''))));
  const learnedOf = (dev) => new Set(Object.values(dev.bindings).map((b) => b.tile));

  /** Says loudly what the pad types into every other program. `tiles`: only these keys. */
  function loud(dev, tiles) {
    const list = dev.loud.filter((x) => !tiles || tiles.includes(x.tile));
    if (!list.length) return null;
    const keys = `${list.slice(0, 6).map((x) => x.text).join(', ')}${list.length > 6 ? ' ...' : ''}`;
    return h('div.loud', null, h('b', null, `⚠ ${t('Your pad sends: {keys}', { keys })}`), h('p', null, t('Windows and the program in front get that too, for example your logger.')),
      h('p', null, t('Better: with the program of the pad set the keys to F13 to F24, or to Ctrl+Shift+Alt with a letter. Then learn them again here.')));
  }

  function learnView(dev, l) {
    const done = l.of > 1 ? learnedOf(dev) : new Set();
    return [h('h2.huge', { role: 'status' }, t(ask(dev.layout, l.tile))), h('p.center', null, l.twice ? h('span.warnText', null, t('We had that one already. Look for the key that lights up.')) : t(/[lr]$/.test(l.tile) && l.tile[0] === 'n' ? 'Turn it on your real pad.' : 'Press it on your real pad.')),
      h('div.stage', null, BX.picture(dev.layout, { mark: l.tile, done })), l.of > 1 && h('div.progress', { role: 'progressbar', 'aria-valuenow': l.at, 'aria-valuemax': l.of }, h('i', { style: { width: `${(100 * l.at) / l.of}%` } })), loud(dev, l.heard),
      end(h('button.x', { id: 'learn-stop', onclick: () => call('stop') }, l.of > 1 ? t('Go on later') : t('Cancel')), h('span.gap'), l.of > 1 && h('span.l', null, t('{n} of {all}', { n: l.at + 1, all: l.of })), l.of > 1 && h('button.x', { id: 'learn-skip', onclick: () => call('skip') }, t('Leave this one out'))), l.of > 1 && dev.layout.setup && setup(dev.layout)];
  }

  function add() {
    const v = { step: 0, key: null, name: '', layoutId: null, custom: { cols: 4, rows: 3, knobs: 0 }, id: null, list: false, twin: true, known: null };
    call('discover', true);
    const at = () => S.snap.present.find((p) => p.key === v.key);
    const take = (p) => { Object.assign(v, { key: p.key, step: 1, known: null, twin: p.twins.length > 0, name: (p.name || (p.kind === 'midi' ? 'MIDI' : t('My pad'))).slice(0, S.limits.label) }); S.redraw(); };
    async function create(layoutId) {
      if (v.id) return;
      const id = await change('addDevice', v.key, { name: v.name, layoutId, custom: v.custom });
      if (!id) return;
      v.id = id;
      await BX.setMode('edit');
      const dev = BX.device(id);
      if (Object.keys(dev.bindings).length) v.step = 3; // the keys of a Launchpad are known
      else { v.step = 2; await call('learn', id, dev.layout.tiles.map((x) => x.id)); }
      S.redraw();
    }
    const close = open('add', (box) => {
      const p = at();
      if (!p && v.step === 1) v.step = 0; // unplugged meanwhile
      if (v.id && v.step > 1) v.step = S.learn ? 2 : 3;
      const head = h('ol.steps4', null, STEPS.map((x, i) => { const li = h('li', i === v.step ? { 'aria-current': 'step' } : null, h('i', null, i < v.step ? '✓' : String(i + 1)), t(x)); li.classList.toggle('past', i < v.step); return li; }));
      let body;
      if (v.step === 0) {
        const list = S.snap.present.filter((x) => !x.id);
        body = [h('h2.huge', null, t('Press any key on your pad')), h('p.center', { role: 'status' }, v.known ? h('span.warnText', null, t('"{name}" is already in the list. Press a key on the new pad.', { name: v.known })) : t('Plug it in first. I will find it by itself.')),
          h('div.stage.search', null, BX.picture(S.layouts.find((l) => l.id === 'keys-12'), { mark: 'k5' }), h('span.finger', { 'aria-hidden': 'true' }, '👆')),
          h('div.first', null, h('b', null, t('Important: set up the pad first')), h('p', null, t('The pad decides what its keys send. BumbleBXXFire only listens.')),
            h('p', null, t('Does it type like a keyboard? With the program of its maker, give every key something different: best F13 to F24, or Ctrl+Shift+Alt with a letter. MIDI pads like the Launchpad need nothing.'))),
          v.list && h('div.pick', null, list.map((x) => h('button', { type: 'button', 'data-f': `found ${x.key}`, onclick: () => take(x) }, x.name || t('Unnamed device'), h('span.l', null, x.kind === 'midi' ? 'MIDI' : x.keyboard ? t('Keyboard') : t('Other device')))),
            !list.length && h('p.l', null, t('I see no new device. Is the cable plugged in?'))),
          end(h('button.x', { id: 'add-cancel', onclick: () => close() }, t('Cancel')), h('span.gap'), !v.list && h('button.x', { id: 'add-list', onclick: () => { v.list = true; S.redraw(); } }, t('Nothing happens? Show the list')))];
      } else if (v.step === 1 && v.twin && p.twins.length) {
        body = [h('h2.huge', null, t('Do you know this pad already?')), h('p.center', null, t('It looks like one of your pads. Perhaps it is only in another socket now.')),
          h('div.pics', null, p.twins.map((id) => h('button.pic', { type: 'button', 'data-twin': id, onclick: async () => { if (await call('replug', p.key, id) !== undefined) close(); } }, h('span.frame', null, BX.picture(BX.device(id).layout)), h('b', null, t('Yes, it is {name}', { name: BX.device(id).name })))),
            h('button.pic', { type: 'button', 'data-twin': 'new', onclick: () => { v.twin = false; S.redraw(); } }, h('span.frame', null, h('span.big', null, '+')), h('b', null, t('No, it is a new one'))))];
      } else if (v.step === 1 && v.layoutId === 'custom') {
        body = [h('h2.huge', null, t('Build your pad')), h('p.center', null, t('Press + and − until the picture looks like your pad.')), ownSize(v, () => S.redraw()),
          end(h('button.x', { onclick: () => { v.layoutId = null; S.redraw(); } }, t('Back')), h('span.gap'), h('button.x.p', { id: 'own-done', onclick: () => create('custom') }, t('That is my pad')))];
      } else if (v.step === 1) {
        body = [h('h2.huge', null, t('Found! Which picture looks like your pad?')), h('p.center', null, p.keyboard ? t('{name}. Was that your normal keyboard? Then go back and press a key on the pad.', { name: v.name }) : v.name),
          pictures(v, p.kind === 'midi', p.suggestion, (id) => { if (id === 'custom') { v.layoutId = id; S.redraw(); } else create(id); }), end(h('button.x', { id: 'add-back', onclick: () => { v.step = 0; v.key = null; S.redraw(); } }, t('Back')), h('span.gap'))];
      } else if (v.step === 2) body = S.learn ? learnView(BX.device(v.id), S.learn) : [];
      else {
        const dev = BX.device(v.id);
        const first = dev.layout.tiles.find((x) => BX.codeOf(dev, x.id)) || dev.layout.tiles[0];
        const missing = dev.layout.tiles.filter((x) => !BX.codeOf(dev, x.id)).map((x) => x.id);
        body = [h('h2.huge', null, missing.length ? t('{n} keys are still missing', { n: missing.length }) : t('Your pad is ready!')), h('p.center', null, missing.length ? t(dev.online ? 'Keys that are not learned yet do nothing. You can go on at any time.' : 'The pad is not plugged in. Plug it in to go on.') : t('Now give the first key something to do.')), h('div.stage', null, BX.picture(dev.layout, { mark: first.id, done: learnedOf(dev) })), loud(dev),
          end(h('button.x', { id: 'add-later', onclick: () => close() }, t('Later')), h('span.gap'), missing.length > 0 && h('button.x', { id: 'learn-more', disabled: !dev.online, onclick: () => call('learn', v.id, missing) }, t('Go on learning')), h('button.x.p.large', { id: 'add-first', onclick: () => { close(); BX.pads.select(v.id, first.id); BX.dialogs.what(); } }, t('Set up the first key')))];
      }
      draw(box, head, body);
    }, () => { S.found = null; call('discover', false); if (S.learn) call('stop'); });
    S.found = (key, id) => {
      if (v.step !== 0) return;
      if (id) { v.known = BX.device(id).name; S.redraw(); return; }
      const p = S.snap.present.find((x) => x.key === key);
      if (p) take(p);
    };
  }

  /** Learning outside the assistant: one key, or all again. Opens and closes with the program's learning. */
  function learn() {
    if (!S.learn || S.dialog) return;
    const close = open('learn', (box) => { if (S.learn) draw(box, learnView(BX.device(S.learn.id), S.learn)); else close(); }, () => { if (S.learn) call('stop'); });
  }

  function pad(dev) {
    const v = { name: dev.name, layoutId: dev.layoutId, custom: { ...dev.custom } };
    const chosen = () => S.layouts.find((l) => l.id === v.layoutId) || {};
    open('pad', (box, close) => draw(box, h('h2', null, t('Edit pad')), h('div.form', null,
      label(t('Name'), h('input', { 'data-f': 'pad-name', value: v.name, maxlength: S.limits.label, oninput: (ev) => { v.name = ev.target.value; } })),
      chosen().setup && setup(chosen()), v.layoutId === 'custom' && ownSize(v, () => S.redraw()), pictures(v, dev.kind === 'midi', null, (id) => { v.layoutId = id; S.redraw(); })),
    end(h('button.x.d', { id: 'pad-remove', onclick: async () => { if (await change('removeDevice', dev.id) !== undefined) { close(); BX.toast(t('{name} removed', { name: dev.name }), { undo: true }); } } }, t('Remove pad')), h('span.gap'),
      h('button.x', { onclick: close }, t('Cancel')), h('button.x.p', { id: 'pad-done', onclick: async () => { if (await change('updateDevice', dev.id, v) !== undefined) close(); } }, t('Save')))));
  }

  /** "What should this key do?" as pictures. */
  function what() {
    const { id, tile } = S.picked;
    const save = (part) => change('patchKey', id, tile, part);
    const web = (mode, title, hint, example) => {
      const v = { url: mode === (BX.key(id, tile) || {}).mode || !mode ? (BX.key(id, tile) || {}).url || '' : '', name: (BX.key(id, tile) || {}).label || '' };
      open('web', (box, close) => {
        const full = () => { const u = v.url.trim(); return !u || /^https?:|:\/\//i.test(u) ? u : `${mode ? 'https' : 'http'}://${u}`; };
        const ok = () => Boolean(full()) && BX.editor.goodUrl(full());
        const sync = () => { BX.$('web-use').disabled = !ok(); BX.$('web-msg').textContent = full() && !ok() ? t('The address must start with http:// or https://') : ''; };
        draw(box, h('h2.huge', null, t(title)), h('p.center', null, t(hint)), h('div.form', null,
          label(t('Address'), h('input', { 'data-f': 'web-url', value: v.url, placeholder: example, maxlength: S.limits.url, spellcheck: 'false', oninput: (ev) => { v.url = ev.target.value; sync(); } })), h('div.msg', { id: 'web-msg', role: 'status' }),
          label(t('Name on the key'), h('input', { 'data-f': 'web-name', value: v.name, maxlength: S.limits.label, oninput: (ev) => { v.name = ev.target.value; } }))),
        end(h('button.x', { onclick: () => { close(); what(); } }, t('Back')), h('span.gap'), h('button.x.p.large', { id: 'web-use', onclick: async () => { if (await save({ mode, url: full(), label: v.name }) !== undefined) close(); } }, t('Done'))));
        sync();
      });
    };
    const profile = () => open('profile', (box, close) => draw(box, h('h2.huge', null, t('Which profile?')), h('p.center', null, t('A profile is a whole set of commands. This key changes to it.')),
      h('div.pics', null, S.snap.profiles.map((name) => h('button.pic', { type: 'button', 'data-profile': name, onclick: async () => { if (await save({ mode: 'profile', profile: name, label: (BX.key(id, tile) || {}).label || name }) !== undefined) close(); } }, h('span.frame', null, h('span.big', null, '⇄')), h('b', null, name))),
        h('button.pic', { type: 'button', 'data-profile': '', onclick: () => { close(); profiles(); } }, h('span.frame', null, h('span.big', null, '+')), h('b', null, t('Make a new one')))), end(h('button.x', { onclick: () => { close(); what(); } }, t('Back')), h('span.gap'))));
    open('what', (box, close) => {
      const card = (name, icon, title, hint, next) => h('button.pic', { type: 'button', 'data-what': name, onclick: () => { close(); next(); } }, h('span.frame', null, h('span.big', null, icon)), h('b', null, t(title)), h('span.l', null, t(hint)));
      const use = (app) => () => ready(app, async (x) => { await save({ mode: 'http', method: 'GET', body: '', url: x.url, label: x.label }); }, what, BX.key(id, tile) || {});
      draw(box, h('h2.huge', null, t('What should "{name}" do?', { name: BX.nameOf(id, tile) })), h('div.pics.what', null,
        card('caesar', '📡', 'Switch an antenna or a device', 'With a caesar box', use('caesar')), card('ssa', '⚡', 'Press a button in SSA²', 'Chains, snapshots, relays', use('ssa')),
        card('open', '🌐', 'Open a web page', 'In your browser', () => web('open', 'Which page should open?', 'For example the DX cluster or your webcam.', 'https://www.example.org')),
        card('profile', '⇄', 'Change the profile', 'All keys get other commands', profile),
        card('http', '🔗', 'Call an address', 'For other programs and devices', () => web(undefined, 'Which address should be called?', 'It is called quietly, no window opens.', 'http://192.168.1.50/on'))), end(h('button.x', { onclick: close }, t('Cancel')), h('span.gap')));
    });
  }

  function profiles() {
    const v = { name: '', copy: true };
    let renamed = null;
    const now = async (i) => { await renamed; return S.snap.profiles[i]; }; // a click right after typing comes before the new name is known
    open('profiles', (box, close) => {
      const s = S.snap;
      const addNow = async () => { if (await change('addProfile', v.name, v.copy) !== undefined) { v.name = ''; BX.$('profile-new').value = ''; } };
      draw(box, h('h2', null, t('Profiles')), h('p.l', null, t('A profile holds the commands of all pads. What the keys send is learned once and stays the same in every profile.')),
        h('table', null, s.profiles.map((name, i) => h('tr', null,
          h('td', null, h('input', { value: name, 'data-f': `rename ${name}`, 'aria-label': t('Name'), maxlength: S.limits.name, onchange: async (e) => { renamed = change('renameProfile', name, e.target.value); if (await renamed === undefined) e.target.value = name; } })),
          h('td', { style: { width: '1%', 'white-space': 'nowrap' } }, h('button.x.s', { disabled: name === s.activeProfile, onclick: async () => change('switchProfile', await now(i)) }, name === s.activeProfile ? t('active') : t('Use')), ' ',
            h('button.x.s.d', { disabled: s.profiles.length < 2, 'aria-label': t('Delete {name}', { name }), onclick: async () => { const is = await now(i); if (await change('removeProfile', is) !== undefined) BX.toast(t('{name} deleted', { name: is }), { undo: true }); } }, t('Delete')))))),
        h('h3', null, t('New profile')), h('div.row', null, h('input', { id: 'profile-new', style: { flex: '1', width: 'auto' }, placeholder: t('Name, e.g. Contest'), maxlength: S.limits.name, value: v.name, oninput: (e) => { v.name = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') addNow(); } }), h('button.x.p', { id: 'profile-add', onclick: addNow }, t('Create'))),
        h('label.chk', { style: { 'margin-top': '8px' } }, h('input', { type: 'checkbox', checked: v.copy, onchange: (e) => { v.copy = e.target.checked; } }), t('Start with a copy of {name}', { name: s.activeProfile })),
        h('h3', null, t('Files')), h('p.hint', null, t('The file contains the addresses as you typed them, also logins. Pass it on only to people you trust.')),
        h('div.row', null, h('button.x', { onclick: async () => { const f = await call('exportProfile'); if (f) BX.toast(t('Saved: {file}', { file: f })); } }, t('Save active profile ...')), h('button.x', { onclick: async () => { const n = await call('importProfile'); if (n) BX.toast(t('Profile {name} is loaded and active now', { name: n }), { undo: true }); } }, t('Load profile ...'))),
        end(h('button.x.p', { onclick: close }, t('Close'))));
    });
  }

  // ---- ready-made addresses ----
  const e = encodeURIComponent;
  const num = (v) => String(Number(v));
  const digits = (v) => /^\d{1,9}$/.test(v.trim());
  const READY = {
    caesar: {
      title: 'caesar', ask: 'What should your caesar box do?', address: '192.168.1.50:59', kinds: {
        on: ['Switch an output on', ['bank', 'pin'], (v) => `/set${num(v.bank)}/${num(v.pin)}/1`],
        off: ['Switch an output off', ['bank', 'pin'], (v) => `/set${num(v.bank)}/${num(v.pin)}/0`],
        bank: ['Set a whole bank', ['bank', 'number'], (v) => `/Set${num(v.bank)}/${num(v.number)}`],
        lock: ['Lock the box', [], () => '/Lock'],
        unlock: ['Unlock the box', [], () => '/UnLock'],
      },
    },
    ssa: {
      title: 'SSA²', ask: 'What should SSA² do?', address: '127.0.0.1:3000', kinds: {
        command: ['Press a button', ['button'], (v) => `/execute?command=${e(v.button)}`],
        snapshot: ['Load a snapshot', ['snapshot'], (v) => `/execute?snapshot=${e(v.snapshot)}`],
        on: ['Switch a relay on', ['device', 'bank', 'pin'], (v) => `/execute?device=${e(v.device)}&bank=${num(v.bank)}&pin=${num(v.pin)}&on=1`],
        off: ['Switch a relay off', ['device', 'bank', 'pin'], (v) => `/execute?device=${e(v.device)}&bank=${num(v.bank)}&pin=${num(v.pin)}&on=0`],
        stop: ['STOP all chains', [], () => '/execute?stop=all'],
      },
    },
  };
  const FIELDS = { bank: ['Bank', '0'], pin: ['Output (from 0)', '0'], number: ['Value of the bank', '1'], button: ['Name of the button', ''], snapshot: ['Name of the snapshot', ''], device: ['Name of the device', ''] };
  const host = (v) => v.trim().replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '');

  const place = (v) => { const a = host(v); return BX.editor.goodUrl(`http://${a}/`) && a && !/\s|:$/.test(a) && (!/^[\d.]+(:\d+)?$/.test(a) || /^(\d+\.){3}\d+(:|$)/.test(a)) ? a : ''; };
  const ASK = { '/set': ['bank', 'pin'], '/Set': ['bank', 'number'] };

  /** Reads an address that was made here: {kind, address, bank, pin, ...} or null for any other one. */
  function read(app, k) {
    const m = k && k.url && !k.mode && k.method !== 'POST' && /^http:\/\/([^/?#]+)(\/.*)$/.exec(k.url);
    if (!m) return null;
    const [, where, ...numbers] = /^(\/[a-z]+?)(\d+)\/(\d+)/i.exec(m[2]) || [];
    const values = Object.fromEntries((ASK[where] || []).map((f, i) => [f, numbers[i]]));
    const q = new URLSearchParams(m[2].split('?')[1] || '');
    for (const [f, name] of Object.entries({ button: 'command', snapshot: 'snapshot', device: 'device', bank: 'bank', pin: 'pin' })) if (q.has(name)) values[f] = q.get(name);
    const kind = Object.entries(READY[app].kinds).find(([, [, fields, make]]) => fields.every((f) => values[f] !== undefined) && make(values) === m[2]);
    return kind ? { ...values, kind: kind[0], address: m[1] } : null;
  }
  /** Where the box is: as other keys have it. */
  const usual = (app) => Object.values(S.snap.keys).flatMap((keys) => Object.values(keys)).map((k) => read(app, k)).find(Boolean)?.address;

  /** @param {object} k the key as it is now: a name that came from here follows the new command, the user's own one stays */
  function ready(app, use, back, k) {
    const last = S.ready || {};
    const was = read(app, k);
    const { address: at, ...values } = was || {};
    // a key with another command starts empty: nothing may look as if the key did this already
    const v = { app, kind: 'on', address: { ...last.address }, bank: k.url && !was ? '' : '0', pin: '', number: '', button: '', snapshot: '', device: last.device || '', name: null, ...values };
    v.address[app] = at ?? v.address[app] ?? usual(app) ?? READY[app].address;
    const made = Object.values(READY).flatMap((a) => Object.values(a.kinds).map((x) => t(x[0])));
    if (k.label && !made.includes(k.label) && !(k.url || '').endsWith(`=${e(k.label)}`)) v.name = k.label;
    const name = () => v.name ?? (v.kind === 'command' ? v.button : v.kind === 'snapshot' ? v.snapshot : t(READY[v.app].kinds[v.kind][0]));
    const wrong = () => READY[v.app].kinds[v.kind][1].some((f) => FIELDS[f][1] && v[f].trim() && !digits(v[f]));
    const url = () => { const a = READY[v.app]; return `http://${place(v.address[v.app])}${a.kinds[v.kind][2](v)}`; };
    const complete = () => READY[v.app].kinds[v.kind][1].every((f) => v[f].trim() !== '') && !wrong() && Boolean(place(v.address[v.app]));
    const missing = () => READY[v.app].kinds[v.kind][1].find((f) => v[f].trim() === '');
    open('ready', (box, close) => {
      const a = READY[v.app];
      if (!a.kinds[v.kind]) v.kind = Object.keys(a.kinds)[0];
      const show = () => { BX.$('ready-url').textContent = complete() ? url() : missing() ? t('Still missing: {field}', { field: t(FIELDS[missing()][0]) }) : ''; BX.$('ready-msg').textContent = !place(v.address[v.app]) ? t('This address is not complete') : wrong() ? t('Only digits here') : ''; if (v.name === null) BX.$('ready-name').value = name(); BX.$('ready-use').disabled = !complete(); };
      draw(box, h('h2.huge', null, t(a.ask)), h('div.form', null,
        h('div.kinds', { role: 'radiogroup' }, Object.entries(a.kinds).map(([id, k]) => h('button.x', { type: 'button', role: 'radio', 'data-kind': id, 'aria-checked': String(id === v.kind), onclick: () => { v.kind = id; S.redraw(); } }, t(k[0])))),
        label(t('Address of {name}', { name: a.title }), h('input', { 'data-f': 'address', value: v.address[v.app], placeholder: a.address, oninput: (ev) => { v.address[v.app] = ev.target.value; show(); } })),
        a.kinds[v.kind][1].map((f) => label(t(FIELDS[f][0]), h('input', { 'data-f': `v ${f}`, value: v[f], inputmode: FIELDS[f][1] ? 'numeric' : null, oninput: (ev) => { v[f] = ev.target.value; show(); } }))),
        h('div.msg', { id: 'ready-msg', role: 'status' }),
        label(t('Name on the key'), h('input', { 'data-f': 'ready-name', id: 'ready-name', value: name(), maxlength: S.limits.label, oninput: (ev) => { v.name = ev.target.value; } })),
        h('div.hint.mono', { id: 'ready-url' })),
      end(h('button.x', { onclick: () => { close(); back(); } }, t('Back')), h('span.gap'), h('button.x.p.large', { id: 'ready-use', onclick: () => {
        S.ready = { address: v.address, device: v.device };
        close();
        use({ url: url(), label: name() });
      } }, t('Done'))));
      show();
    });
  }

  BX.dialogs = { add, learn, loud, pad, profiles, what };
})();
