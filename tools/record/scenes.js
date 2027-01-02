'use strict';
// Films and pictures of the program in German and English. Pads are played in the way Raw Input reports them; the
// address 192.168.1.50:59 leads to a small answering server, so every command in the films really runs.
const { open, device } = require('../../test/ui/lib');
const { Stage, sleep } = require('./lib');

const BOX = '192.168.1.50:59';
const GREEN = '#32cd32', GOLD = '#ffb347';
const PAD = { key: 'pad-a', kind: 'hid', container: 'pad-a', vid: 0x1189, pid: 0x8890, name: '', keyboard: true };
const LP = 'Launchpad Mini';
// What the keys of the example pad send, as the help recommends it: F13 to F24, then Ctrl+Shift+Alt with a letter.
const SENDS = [...Array.from({ length: 12 }, (_, i) => [`k0:${(i < 11 ? 0x64 + i : 0x76).toString(16)}`, `F${13 + i}`]),
  ...Array.from('ASDFGHJKL', (c, i) => [`k7:${(0x1e + i).toString(16)}`, `Ctrl+Shift+Alt+${c}`])];
const code = (i) => SENDS[i][0];
const f = (i) => SENDS[i][1];

/** Commands of a small station, as a user would have set them up. */
const station = (de) => ({
  k0: { label: 'Beam', url: `http://${BOX}/Set0/1`, color: 'lime' }, k1: { label: 'Dipol', url: `http://${BOX}/Set0/2`, color: 'lime' }, k2: { label: 'Vertical', url: `http://${BOX}/Set0/4`, color: 'lime' }, k3: { label: 'Loop', url: `http://${BOX}/Set0/8`, color: 'lime' },
  k4: { label: de ? 'PA an' : 'PA on', url: `http://${BOX}/set1/0/1`, color: 'red', confirm: true }, k5: { label: de ? 'PA aus' : 'PA off', url: `http://${BOX}/set1/0/0`, color: 'blue' }, k6: { label: de ? 'Licht' : 'Light', url: `http://${BOX}/set1/1/1`, color: 'yellow' }, k7: { label: 'DX-Cluster', mode: 'open', url: 'https://www.example.org/cluster', color: 'purple' },
  k8: { label: 'Contest', mode: 'profile', profile: 'Contest', color: 'cyan' }, k9: { label: de ? 'Sperren' : 'Lock', url: `http://${BOX}/Lock`, color: 'orange' }, k10: { label: de ? 'Freigeben' : 'Unlock', url: `http://${BOX}/UnLock`, color: 'orange' }, k11: { label: 'SSA² 40 m', url: 'http://192.168.1.20:3000/execute?command=40m', color: 'pink' },
});

async function stage(lang, { pad, layoutId, name, keys, mode = 'live' } = {}) {
  const box = await device(async () => { await sleep(60); return [200, '{"Status":"OK"}']; });
  const a = await open({ language: lang, size: [1280, 820] });
  a.page.setDefaultTimeout(15000); // the computer may be busy with other films
  await a.app.evaluate((_, [from, to]) => { const real = globalThis.fetch; globalThis.fetch = (u, o) => real(String(u).replace(/^http:\/\/[^/]+/, to), o); void from; }, [BOX, box.base]);
  await a.app.evaluate(({ shell }) => { shell.openExternal = async () => {}; });
  const s = new Stage(a.page, lang);
  Object.assign(s, { a, de: lang === 'de', q: (css) => a.page.locator(css), tile: (id) => a.page.locator(`.key[data-tile=${id}]`) });
  /** Somebody presses the real pad: a sign says so. */
  s.real = async (c, text, sign) => { if (sign) await s.sign(sign, GOLD); await sleep(s.film ? 500 : 0); await a.press(c, text); await sleep(s.film ? 500 : 60); await s.sign(); };
  s.close = async () => { await a.close(); await box.close(); };
  if (pad === LP) { await a.ports(LP); s.id = await a.change('addDevice', `port:${LP}`, { layoutId, name }); }
  else if (pad) {
    await a.plug(pad);
    s.id = await a.change('addDevice', pad.key, { layoutId, name });
    await a.app.evaluate((_, [id, sends]) => { const hub = global.bxxfTest.hub; hub.snapshot().devices[0].layout.tiles.forEach((t, i) => hub.bind(id, t.id, ...sends[i])); }, [s.id, SENDS]);
  }
  if (keys) {
    for (const [tile, key] of Object.entries(keys)) await a.change('setKey', s.id, tile, key);
    await a.change('addProfile', 'Contest', true);
    await a.change('setKey', s.id, 'k0', { label: 'Run', url: `http://${BOX}/Set2/1`, color: 'red' });
    await a.change('setKey', s.id, 'k1', { label: 'Mult', url: `http://${BOX}/Set2/2`, color: 'red' });
    await a.change('setKey', s.id, 'k8', { label: 'Standard', mode: 'profile', profile: 'Standard', color: 'cyan' });
    await a.change('switchProfile', 'Standard');
  }
  await a.mode(mode);
  await sleep(200);
  await s.prepare();
  return s;
}
const shack = (lang, mode) => stage(lang, { pad: PAD, layoutId: 'keys-12', name: lang === 'de' ? 'Funktisch' : 'Shack', keys: station(lang === 'de'), mode });
const PRESS = ['Taste am Pad gedrückt', 'Key on the pad pressed'];

const films = {
  first: {
    open: (lang) => stage(lang),
    steps: [
      ['Hier lernst du: Dein Pad schaltet eine Antenne um.', 'You will learn: your pad switches an antenna.'],
      ['Steck das Pad ein und klick auf "Los geht\'s".', 'Plug in the pad and click "Let\'s go".', async (s) => { await s.a.plug(PAD); await s.click(s.q('#first')); }],
      ['Wichtig: Was eine Taste sendet, stellst du vorher mit der Software des Pads ein, am besten F13 bis F24.', 'Important: what a key sends is set beforehand with the program of the pad, best F13 to F24.', async (s) => { await s.ring(s.q('.first')); await sleep(1200); await s.ring(); }],
      ['Drück irgendeine Taste am Pad. Das Programm erkennt, welches es ist.', 'Press any key on the pad. The program sees which one it is.', async (s) => { await sleep(900); await s.sign(PRESS, GOLD); await sleep(600); await s.a.found('pad-a'); await sleep(500); await s.sign(); }],
      ['Nimm das Bild, das so aussieht wie dein Pad.', 'Take the picture that looks like your pad.', (s) => s.click(s.q('[data-layout=keys-3-knob]'))],
      ['Eine Taste leuchtet im Bild. Drück dieselbe am Pad.', 'One key lights up in the picture. Press the same one on the pad.', async (s) => { for (let i = 0; i < 3; i++) { await sleep(700); await s.real(code(i), f(i), PRESS); } }],
      ['Dann der Drehknopf: nach links, drücken, nach rechts.', 'Then the knob: to the left, press, to the right.', async (s) => { const say = [['Nach links gedreht', 'Turned to the left'], ['Gedrückt', 'Pressed'], ['Nach rechts gedreht', 'Turned to the right']]; for (let i = 0; i < 3; i++) { await sleep(700); await s.real(code(3 + i), f(3 + i), say[i]); } }],
      ['Fertig angelernt. Jetzt bekommt die erste Taste ihre Aufgabe.', 'All keys are known. Now the first key gets its job.', (s) => s.click(s.q('#add-first'))],
      ['Sie soll eine Antenne schalten.', 'It shall switch an antenna.', (s) => s.click(s.q('[data-what=caesar]'))],
      ['Trag die Adresse deiner caesar-Box ein und wähle den Ausgang.', 'Enter the address of your caesar box and choose the output.', async (s) => { await s.type(s.q('[data-f=address]'), BOX); await s.type(s.q('[data-f="v pin"]'), '3'); await s.click(s.q('#ready-use')); }],
      ['"Ausprobieren" schaltet sofort. Unten steht die Antwort.', '"Try it" switches at once. The answer is shown below.', async (s) => { await s.click(s.q('#test')); await sleep(700); await s.ring(s.q('#history')); }],
      ['Klick auf "Fertig". Ab jetzt schaltet die echte Taste.', 'Click "Done". From now on the real key switches.', async (s) => { await s.ring(); await s.click(s.q('#ready')); await sleep(600); await s.real(code(0), f(0), PRESS); await sleep(600); }],
    ],
  },
  own: {
    open: (lang) => stage(lang),
    steps: [
      ['Hier lernst du: Auch ein unbekanntes Pad geht.', 'You will learn: an unknown pad works, too.'],
      ['Drück eine Taste. Kein Bild passt? Nimm "Sieht anders aus".', 'Press a key. No picture fits? Take "Looks different".', async (s) => { await s.a.plug(PAD); await s.click(s.q('#first')); await sleep(500); await s.a.found('pad-a'); await sleep(900); await s.click(s.q('[data-layout=custom]')); }],
      ['Mit + und − baust du dein Pad nach.', 'Build your pad with + and −.', async (s) => { await s.click(s.q('[data-f="cols +"]')); await s.click(s.q('[data-f="rows -"]')); await s.click(s.q('[data-f="knobs +"]')); await s.click(s.q('[data-f="knobs +"]')); }],
      ['Sieht es aus wie deins? Dann weiter.', 'Does it look like yours? Then go on.', (s) => s.click(s.q('#own-done'))],
      ['Jetzt lernt das Programm, was jede Taste sendet.', 'Now the program learns what each key sends.', async (s) => { for (let i = 0; i < 16; i++) { await s.a.press(code(i), f(i)); await sleep(260); } }],
      ['Fertig. Das Pad gehört jetzt dir, mit allen Tasten und Knöpfen.', 'Done. The pad is ready, with all its keys and knobs.', (s) => s.click(s.q('#add-later'))],
    ],
  },
  types: {
    open: (lang) => stage(lang),
    steps: [
      ['Hier lernst du: So tippt dein Pad nicht ins Logbuch.', 'You will learn: how your pad does not type into your logger.'],
      ['Für Windows ist ein Pad eine Tastatur. Dieses sendet noch Buchstaben.', 'For Windows a pad is a keyboard. This one still sends letters.', async (s) => { await s.a.plug(PAD); await s.click(s.q('#first')); await s.a.found('pad-a'); await sleep(500); await s.click(s.q('[data-layout=keys-3-knob]')); await sleep(500); for (const [c, x] of [['k0:1e', 'A'], ['k0:30', 'B'], ['k0:2e', 'C']]) await s.real(c, x, PRESS); }],
      ['BumbleBXXFire warnt dich: Das bekommt auch das Programm im Vordergrund.', 'BumbleBXXFire warns you: the program in front gets that, too.', async (s) => { await s.ring(s.q('.loud')); await sleep(1500); await s.ring(); await s.click(s.q('#learn-stop')); await s.click(s.q('#add-later')); }],
      ['Stell die Tasten in der Software des Herstellers auf F13 bis F24.', 'Set the keys to F13 to F24 in the program of the maker.', async (s) => { await s.click(s.tile('k0')); await s.ring(s.q('#editor .loud')); await sleep(1800); await s.ring(); }],
      ['Danach lernst du sie hier neu an.', 'Then teach them here again.', async (s) => { await s.click(s.q('#learn')); await sleep(600); await s.real(code(0), f(0), PRESS); }],
      ['Die Warnung ist weg. Die Taste gehört jetzt nur noch BumbleBXXFire.', 'The warning is gone. Now only BumbleBXXFire reacts to this key.', async (s) => { await s.ring(s.q('#editor .b.ok')); await sleep(1500); await s.ring(); }],
    ],
  },
  launchpad: {
    open: (lang) => stage(lang, { pad: LP, layoutId: 'launchpad-mk1', name: 'Launchpad', mode: 'edit' }),
    steps: [
      ['Hier lernst du: Farben auf dem Launchpad.', 'You will learn: colours on the Launchpad.'],
      ['Strg+Klick wählt mehrere Tasten.', 'Ctrl+click chooses several keys.', async (s) => { await s.click(s.tile('k0')); await s.page.keyboard.down('Control'); for (const k of ['k1', 'k2', 'k3']) await s.click(s.tile(k)); await s.page.keyboard.up('Control'); }],
      ['Ein Klick auf die Farbe, und sie leuchten auch am Pad.', 'One click on the colour, and they light up on the pad, too.', (s) => s.click(s.q('[data-f="color lime"]'))],
      ['Jede Taste bekommt ihren Befehl und ihren Namen.', 'Each key gets its command and its name.', async (s) => { for (const [i, n] of ['Beam', 'Dipol', 'Vertical', 'Loop'].entries()) { await s.a.change('setKey', s.id, `k${i}`, { label: n, url: `http://${BOX}/Set0/${1 << i}`, color: 'lime' }); await sleep(450); } }],
      ['Drückst du am Pad, feuert der Befehl. Grün heißt: Es hat geklappt.', 'Press on the pad and the command fires. Green means: it worked.', async (s) => { await s.click(s.q('#ready')); await sleep(500); await s.sign(PRESS, GOLD); await s.a.midi(LP, 0x90, 1, 127); await s.a.midi(LP, 0x90, 1, 0); await sleep(700); await s.sign(); await s.ring(s.q('#history')); await sleep(900); await s.ring(); }],
    ],
  },
  profiles: {
    open: (lang) => shack(lang),
    steps: [
      ['Hier lernst du: Ein Pad, viele Belegungen.', 'You will learn: one pad, many sets of commands.'],
      ['Oben stehen deine Profile. Ein Klick, und alle Tasten haben andere Befehle.', 'Your profiles are at the top. One click, and all keys get other commands.', async (s) => { await s.click(s.q('[data-f="profile Contest"]')); await sleep(900); await s.ring(s.tile('k0'), s.tile('k1')); await sleep(900); await s.ring(); }],
      ['Auch eine Taste am Pad kann das Profil wechseln.', 'A key on the pad can change the profile, too.', async (s) => { await s.ring(s.tile('k8')); await sleep(700); await s.real(code(8), f(8), PRESS); await s.ring(); }],
      ['"Bearbeiten ..." legt ein neues Profil an.', '"Edit ..." makes a new profile.', async (s) => { await s.click(s.q('#profiles')); await s.type(s.q('#profile-new'), 'Portabel'); await s.click(s.q('#profile-add')); }],
      ['Es beginnt als Kopie. Was die Tasten senden, bleibt gelernt.', 'It starts as a copy. What the keys send stays learned.', (s) => s.ring(s.q('dialog table'))],
    ],
  },
  safe: {
    open: (lang) => shack(lang),
    steps: [
      ['Hier lernst du: Nichts schaltet aus Versehen.', 'You will learn: nothing switches by accident.'],
      ['"PA an" ist gefährlich. Der erste Druck macht die Taste nur scharf.', '"PA on" is dangerous. The first press only arms the key.', async (s) => { await s.real(code(4), f(4), PRESS); await s.ring(s.tile('k4')); }],
      ['Erst der zweite Druck feuert. Tust du nichts, ist nach 3 Sekunden Ruhe.', 'Only the second press fires. Do nothing, and it calms down after 3 seconds.', async (s) => { await s.ring(); await sleep(2600); await s.real(code(4), f(4), PRESS); await sleep(500); await s.real(code(4), f(4), PRESS); }],
      ['Willst du das Pad putzen? "Tasten sperren" schaltet alle Tasten stumm.', 'Want to clean the pad? "Lock the keys" silences all keys.', async (s) => { await s.click(s.q('#lock')); await sleep(400); for (let i = 0; i < 4; i++) await s.a.press(code(i), f(i)); }],
      ['Gesperrt: Es kam kein einziger Befehl heraus.', 'Locked: not a single command went out.', (s) => s.ring(s.q('#history'))],
      ['Noch ein Klick, und das Pad arbeitet wieder.', 'One more click, and the pad works again.', async (s) => { await s.ring(); await s.click(s.q('#lock')); await s.real(code(1), f(1), PRESS); }],
    ],
  },
};

/** Pictures: name -> what has to be on the screen. One start of the program for each group. */
const shots = [
  { open: (lang) => stage(lang), async take(s, save) {
    await save('start');
    await s.a.plug(PAD); await s.q('#first').click(); await save('press');
    await s.a.found('pad-a'); await sleep(200); await save('picture');
    await s.q('[data-layout=keys-16-knobs]').click(); await sleep(200);
    for (let i = 0; i < 17; i++) await s.a.press(code(i), f(i));
    await save('learn');
  } },
  { open: (lang) => stage(lang), async take(s, save) {
    await s.a.plug(PAD); await s.q('#first').click(); await s.a.found('pad-a'); await s.q('[data-layout=keys-12]').click(); await sleep(200);
    for (const [c, x] of [['k0:1e', 'A'], ['k0:30', 'B'], ['k0:2e', 'C']]) await s.a.press(c, x);
    await save('warning');
  } },
  { open: (lang) => shack(lang, 'edit'), async take(s, save) {
    await s.tile('k0').click(); await save('setup');
    await s.q('#what').click(); await save('what');
    await s.q('[data-what=caesar]').click(); await save('caesar');
    await s.page.keyboard.press('Escape'); await s.q('dialog').waitFor({ state: 'detached' });
    await s.q('#profiles').click(); await save('profiles');
    await s.page.keyboard.press('Escape'); await s.q('dialog').waitFor({ state: 'detached' });
    await s.q('#ready').click();
    for (const i of [0, 6, 2, 5]) { await s.a.press(code(i), f(i)); await sleep(250); }
    await sleep(900); await save('use');
    for (const p of ['signals', 'settings', 'help']) { await s.q(`[data-f="tab ${p}"]`).click(); await save(p); }
  } },
  { open: (lang) => stage(lang, { pad: LP, layoutId: 'launchpad-mk1', name: 'Launchpad', mode: 'edit' }), async take(s, save) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 3 === 0 || y === 0) await s.a.change('setKey', s.id, `k${8 * y + x}`, { label: y ? `${y}${x}` : ['160', '80', '40', '20', '15', '10', '6', '2'][x], url: `http://${BOX}/Set${y}/${x}`, color: ['lime', 'red', 'blue', 'yellow', 'purple', 'cyan', 'orange', 'pink'][y] });
    await save('launchpad');
  } },
  { open: (lang) => stage(lang, { pad: { ...PAD, vid: 0x6603, pid: 0x1003 }, layoutId: 'stream-dock-n3', name: 'Stream Dock N3', mode: 'edit' }), async take(s, save) { await save('stream-dock'); await s.page.getByText(s.de ? 'Pad bearbeiten' : 'Edit pad').click(); await save('pad'); } },
];

module.exports = { films, shots, SENDS };
