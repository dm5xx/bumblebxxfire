'use strict';
// The pages Signals, Settings and Help.
(() => {
  const { S, h, t, draw, call, change } = BX;

  function signals() {
    const rows = S.signals.filter((e) => S.releases || e.phase !== 'up').map((e) => {
      const dev = BX.device(e.id);
      const p = S.picked && S.picked.id === e.id ? S.picked : null;
      const tile = dev && dev.bindings[e.code] ? dev.bindings[e.code].tile : e.tile;
      return h('div', null, h('i', null, BX.clock(e.at)), h('i', null, dev ? dev.name : ''), h('b', null, e.text), e.phase === 'up' && h('i', null, t('released')), h('span.mono', null, e.code), h('span.gap'),
        tile ? h('span.good', null, BX.nameOf(e.id, tile)) : dev && p && h('button.x.s', { onclick: async () => { await call('assign', e.id, p.tile, e.code, e.text); signals(); } }, t('→ {name}', { name: BX.nameOf(e.id, p.tile) })));
    });
    draw(BX.$('page-signals'), h('div.card', null, h('h2', null, t('What the pads send'), h('span.gap'),
      h('label.chk.l', null, h('input', { type: 'checkbox', 'data-f': 'releases', checked: Boolean(S.releases), onchange: (e) => { S.releases = e.target.checked; signals(); } }), t('also when a key is released')),
      h('button.x.s', { id: 'hold', onclick: () => { S.hold = !S.hold; signals(); } }, S.hold ? t('Go on') : t('Hold')), h('button.x.s', { onclick: () => { S.signals = []; signals(); } }, t('Clear'))),
    h('p.l', null, t('Only pads from your list are read. Nothing of this is stored. A signal without a key can be given to the key you chose under "Set up".')),
    h('div.dbg', { style: { 'max-height': '60vh' } }, rows.length ? rows : h('div.none', null, t('Press a key on a pad.')))));
  }

  const setting = (name, text, hint, disabled) => h('div', { style: { 'margin-bottom': '10px' } }, h('label.chk', null, h('input', { type: 'checkbox', 'data-f': name, disabled, checked: S.snap.settings[name], onchange: (e) => change('setSettings', { [name]: e.target.checked }) }), text), hint && h('div.hint', { style: { 'margin-left': '22px' } }, hint));
  function settings() {
    const lang = (id, name) => h('button', { type: 'button', role: 'radio', 'data-f': `lang ${id}`, 'aria-checked': String(S.language === id), onclick: async () => { await change('setSettings', { language: id }); await BX.language(); } }, name);
    draw(BX.$('page-settings'),
      h('div.card', null, h('h2', null, t('Language')), h('div.seg', { role: 'radiogroup' }, lang('de', 'Deutsch'), lang('en', 'English'))),
      h('div.card', null, h('h2', null, t('In the background')), setting('tray', t('Closing the window keeps the keys working'), t('The program goes on beside the clock. Quit it there with a right click.')),
        setting('sound', t('Sound after each command'), t('High: it worked. Low: it did not. Good for pads without lights.')),
        setting('notify', t('Message of Windows when a key does not work'), t('Only while another program is in front.')),
        setting('autostart', t('Start with Windows'), S.packaged ? t('Starts beside the clock, without a window.') : t('Only in the installed program.'), !S.packaged)),
      h('div.card', null, h('h2', null, t('Backup')), h('p.l', null, t('All pads, learned keys and profiles in one file. It also contains logins that are part of an address.')),
        h('div.row', null, h('button.x', { onclick: async () => { const f = await call('backup'); if (f) BX.toast(t('Saved: {file}', { file: f })); } }, t('Save everything ...')),
          h('button.x', { onclick: async () => { if (await call('restore')) BX.toast(t('Backup loaded'), { undo: true }); } }, t('Load a backup ...')), h('button.x', { onclick: () => call('folder') }, t('Open data folder')))),
      h('div.card', null, h('h2', null, 'BumbleBXXFire'), h('p.l', null, `${t('Version')} ${S.version} · DM5XX`)));
  }

  function help() {
    const card = (title, ...body) => h('div.card', null, h('h2', null, t(title)), body.map((x) => (typeof x === 'string' ? h('p', null, t(x)) : x)));
    const rows = [['{key}', 'Short name of the key, e.g. k0'], ['{label}', 'Name you gave the key'], ['{device}', 'Name of the pad'], ['{profile}', 'Active profile'], ['{time}', 'Date and time (ISO)'], ['{count}', 'How often this key has fired'], ['{value}', 'Position of a MIDI controller, 0 to 127'], ['{percent}', 'The same from 0 to 100']];
    draw(BX.$('page-help'),
      card('In three steps', 'Press "+ Add pad" and then any key on the pad. Tap the picture that looks like it.', 'One key after the other lights up on the screen. Press the same one on the pad.', 'Click a key and choose what it should do. "Try it" fires it at once.'),
      card('Use and Set up', 'Under "Use" every press fires, also while the window is closed. Under "Set up" a press only chooses the key, nothing is switched.', 'Drag a key onto another one to swap their commands. Ctrl+click chooses several keys.', 'The button at the top right locks all keys at once, for example while you clean the pad.'),
      card('Important: set up the pad first', 'The pad decides what its keys send. BumbleBXXFire only listens.', 'Does it type like a keyboard? With the program of its maker, give every key something different: best F13 to F24, or Ctrl+Shift+Alt with a letter. MIDI pads like the Launchpad need nothing.', 'A Stream Dock only needs the program of its maker when nothing arrives here.', 'Then teach the keys here. Did you change the pad later? Learn its keys again.'),
      card('The pad also types into other programs', 'For Windows most keypads are keyboards: what they send also arrives in the program in front. BumbleBXXFire cannot prevent that.', 'Set the keys once with the software of the pad: F13 to F24, or Ctrl+Shift+Alt with a letter when it has no F13. Hardly any program uses these.'),
      card('Any pad, also an unknown one', 'The program needs to know nothing about a pad: it remembers what each key sends. So pads with keys only, with knobs or with lights all work the same way.', 'A knob has three signals: left, right and press. Each one gets its own command.', 'Nothing arrives when you press? Some pads stay silent until their own software has set them up. Choose normal keys there, best F13 to F24.'),
      card('Green, red, orange', 'Green: the device has answered. Red with "!": it did not work, the reason is under "Last commands". Orange: press again to fire.', 'Each press makes exactly one call. It is never repeated by itself, so nothing switches twice.'),
      card('MIDI', 'Launchpad Mini: the keys are known already, the lights show your colours. The MK3 can show all of them, the MK1 and MK2 only red, orange, yellow and green.', 'Other MIDI pads and controllers are learned like a keypad.', 'The Launchpad Mini MK3 appears twice. Press a key to see which one it is. Windows gives a MIDI pad to one program at a time: close other music programs.', 'A controller you turn can send its position: "More options", "while turned".'),
      h('div.card', null, h('h2', null, t('Placeholders in addresses')), h('table', null, rows.map(([p, text]) => h('tr', null, h('td', { style: { width: '1%' } }, h('code', null, p)), h('td', null, t(text)))))));
  }

  BX.pages = { signals, settings, help };
})();
