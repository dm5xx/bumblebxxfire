/* Host tests (no Electron): node test/layouts.test.js */
const assert = require('node:assert/strict');
const http = require('node:http');
const layouts = require('../src/layouts');
const actions = require('../src/actions');
const reports = require('../src/reports');
const midi = require('../src/midi');
const profiles = require('../src/profiles');

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures++;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

(async () => {
  await test('jede Vorlage hat eindeutige ID, Tasten und ein Raster', () => {
    const ids = new Set();
    for (const d of layouts.DEVICES) {
      assert.ok(d.id && !ids.has(d.id), `id ${d.id}`);
      ids.add(d.id);
      assert.ok(d.cols > 0 && d.rows > 0, `${d.id} cols/rows`);
      assert.ok(d.keys.length > 0, `${d.id} keys`);
      assert.equal(new Set(d.keys.map((k) => `${k.x}:${k.y}`)).size, d.keys.length, `${d.id} doppelte Position`);
      for (const k of [...d.keys, ...(d.knobs || [])]) {
        assert.ok(k.x >= 0 && k.x < d.cols && k.y >= 0 && k.y < d.rows, `${d.id} Position ausserhalb`);
      }
    }
    assert.ok(layouts.DEVICES.length >= 9, 'neun gekaufte Geraete');
  });

  await test('SayoDevice O3C wird ueber VID/PID erkannt', () => {
    const d = layouts.pick({ vendorId: 0x8089, productId: 0x0009, productName: 'whatever' });
    assert.equal(d.id, 'sayodevice-o3c');
    assert.equal(d.keys.length, 3);
  });

  await test('Unbekanntes Geraet faellt auf das 4x4-Raster', () => {
    const d = layouts.pick({ vendorId: 0x1234, productId: 0x5678, productName: 'xyz' });
    assert.equal(d.id, 'generic-keypad');
    assert.equal(layouts.tileCount(layouts.GENERIC), 16);
  });

  await test('Namen werden den Vorlagen zugeordnet', () => {
    assert.equal(layouts.pick({ productName: 'MIRA BOX Stream Dock N3' }).id, 'mirabox-streamdock-n3');
    assert.equal(layouts.pick({ productName: 'USB 16 Key Knob Macro Pad' }).id, 'keypad-16-3knob');
    assert.equal(layouts.pick({ productName: '24 Key Mechanical Keyboard' }).id, 'keypad-24');
  });

  await test('URL-Pruefung und Platzhalter', () => {
    assert.equal(actions.validUrl('http://127.0.0.1:3000/x'), 'http://127.0.0.1:3000/x');
    assert.equal(actions.validUrl('file:///etc/passwd'), null);
    assert.equal(actions.validUrl('nope'), null);
    assert.equal(actions.expand('a?k={key}&c={count}&x={nope}', { key: 3, count: 7 }), 'a?k=3&c=7&x={nope}');
  });

  await test('HTTP-Aktion ruft den Server, POST schickt den Body', async () => {
    const seen = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen.push({ method: req.method, url: req.url, body });
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
      });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const get = await actions.run({ url: `${base}/ping?k={key}`, mode: 'http' }, { key: 2 }, async () => {});
    assert.equal(get.ok, true);
    assert.equal(get.status, 200);
    const post = await actions.run(
      { url: `${base}/cmd`, mode: 'http', method: 'POST', body: '{"button":"flex-frei","n":{count}}' },
      { count: 5 },
      async () => {}
    );
    assert.equal(post.ok, true);
    assert.deepEqual(seen.map((s) => `${s.method} ${s.url}`), ['GET /ping?k=2', 'POST /cmd']);
    assert.equal(seen[1].body, '{"button":"flex-frei","n":5}');
    server.close();
  });

  await test('"open" nutzt openExternal, ungueltige URL wird abgelehnt', async () => {
    const opened = [];
    const r = await actions.run({ url: 'https://example.org/a', mode: 'open' }, {}, async (u) => opened.push(u));
    assert.equal(r.ok, true);
    assert.deepEqual(opened, ['https://example.org/a']);
    const bad = await actions.run({ url: 'javascript:alert(1)', mode: 'open' }, {}, async () => {});
    assert.equal(bad.ok, false);
  });

  await test('Tastatur-Report: Modifier + Usage ergeben den Code', () => {
    const d = reports.decode([0x02, 0x00, 0x04, 0, 0, 0, 0, 0], 1);
    assert.equal(d.kind, 'keyboard');
    assert.equal(d.code, 'k2:4');
    const plain = reports.decode([0x00, 0x00, 0x00, 0x68, 0, 0, 0, 0], 1);
    assert.equal(plain.code, 'k0:104');
  });

  await test('Loslassen (leerer Report) ergibt null', () => {
    assert.equal(reports.decode([0, 0, 0, 0, 0, 0, 0, 0], 1), null);
    assert.equal(reports.decode([0x00, 0x00, 0x00], 1), null);
  });

  await test('Vendor-Report: Report-ID und erste Bytes sind der Code', () => {
    const vendor = [0x21, 0x12, 0x00, 0x00, 0x3c, 0x00, 0x11, 0x04];
    const d = reports.decode(vendor, 0x02);
    assert.equal(d.kind, 'vendor');
    assert.equal(d.code, 'r2:21 12 00 00 3c 00');
    assert.match(d.what, /Report 0x2: 21 12 00 00 3c 00 11 04/);
  });

  await test('describe liefert eine Zeile, auch fuer leere Reports', () => {
    assert.match(reports.describe(null, [0, 0]), /Loslassen/);
    assert.match(reports.describe({ code: 'k0:4', what: 'x' }, [0, 0, 4]), /k0:4/);
  });

  await test('Launchpad Mini wird als MIDI-Geraet erkannt (8x8 + 8)', () => {
    const mk3 = layouts.pick({ productName: 'Launchpad Mini MK3 LPMiniMK3 MIDI' });
    assert.equal(mk3.id, 'launchpad-mini-mk3');
    assert.equal(mk3.midi, true);
    assert.equal(layouts.tileCount(mk3), 72);
    const mk2 = layouts.pick({ productName: 'Launchpad Mini' });
    assert.equal(mk2.id, 'launchpad-mini');
  });

  await test('MIDI: Note-On ist ein Tastendruck, Release nicht', () => {
    const press = midi.decode([0x90, 0x0b, 0x7f]);
    assert.deepEqual(press, { kind: 'note', channel: 0, number: 11, value: 127 });
    assert.equal(midi.padCode(press), 'm0:11');
    assert.equal(midi.decode([0x80, 0x0b, 0x00]), null);
    assert.equal(midi.decode([0x90, 0x0b, 0x00]), null);
    const cc = midi.decode([0xb1, 104, 0x7f]);
    assert.equal(cc.kind, 'cc');
    assert.equal(midi.padCode(cc), 'c1:104');
  });

  await test('MIDI: LED-Farbe wird geklemmt, MK3-RGB-SysEx gebaut', () => {
    assert.deepEqual(midi.setLed(11, 300), [0x90, 11, 127]);
    assert.deepEqual(midi.setLed(11, -5), [0x90, 11, 0]);
    assert.deepEqual(midi.setLed(11, 12, 2), [0x92, 11, 12]);
    assert.deepEqual(midi.mk3Rgb(11, 255, 0, 128), [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0d, 0x03, 0x03, 11, 127, 0, 127, 0xf7]);
  });

  await test('Mirabox N3 / Ajazz AKP03 werden ueber VID/PID erkannt', () => {
    assert.equal(layouts.pick({ vendorId: 0x6602, productId: 0x1000, productName: 'USB Device' }).id, 'mirabox-streamdock-n3');
    assert.equal(layouts.pick({ vendorId: 0x0300, productId: 0x1001, productName: 'AKP03' }).id, 'mirabox-streamdock-n3');
    assert.equal(layouts.pick({ vendorId: 0x0300, productId: 0x3003, productName: 'x' }).id, 'mirabox-streamdock-n3');
  });

  await test('Profil-Migration: v1 {devices} wird zum Standard-Profil', () => {
    const v1 = { version: 1, devices: { 'a:b:c': { bindings: {}, keys: {} } } };
    const c = profiles.migrate(v1);
    assert.equal(c.version, 2);
    assert.equal(c.activeProfile, 'Standard');
    assert.deepEqual(profiles.names(c), ['Standard']);
    assert.ok(profiles.devicesOf(c)['a:b:c']);
  });

  await test('Profile: anlegen als Kopie, wechseln, umbenennen, löschen (letztes bleibt)', () => {
    const c = profiles.migrate({});
    profiles.devicesOf(c)['dev1'] = { bindings: { 'k0:4': 0 }, keys: { 0: { url: 'http://x' } } };
    assert.equal(profiles.add(c, 'Streaming', 'Standard'), 'Streaming');
    assert.equal(profiles.active(c), 'Streaming');
    assert.equal(profiles.add(c, 'Streaming'), null);
    assert.ok(profiles.devicesOf(c, 'Streaming').dev1, 'Kopie');
    assert.ok(profiles.devicesOf(c, 'Standard').dev1, 'Original bleibt');
    profiles.devicesOf(c, 'Streaming').dev1.keys[0].url = 'http://geaendert';
    assert.equal(profiles.devicesOf(c, 'Standard').dev1.keys[0].url, 'http://x', 'Kopie ist unabhaengig');
    assert.equal(profiles.rename(c, 'Streaming', 'OBS'), 'OBS');
    assert.equal(profiles.active(c), 'OBS');
    assert.equal(profiles.switchTo(c, 'Standard'), true);
    assert.equal(profiles.switchTo(c, 'gibts nicht'), false);
    assert.equal(profiles.remove(c, 'OBS'), true);
    assert.equal(profiles.remove(c, 'Standard'), false);
    assert.deepEqual(profiles.names(c), ['Standard']);
  });

  await test('Profil als Datei speichern und wieder laden', () => {
    const c = profiles.migrate({});
    profiles.devicesOf(c)['dev1'] = {
      bindings: { 'm0:11': 3 },
      keys: { 3: { url: 'http://y', color: 21, pushColor: 5 } },
    };
    const parsed = profiles.fromFile(profiles.toFile(c, 'Standard'));
    assert.equal(parsed.error, undefined);
    assert.equal(parsed.name, 'Standard');
    const c2 = profiles.migrate({});
    profiles.devicesOf(c2)['x'] = {};
    assert.equal(profiles.importProfile(c2, parsed.name, parsed.profile), 'Standard-2');
    assert.deepEqual(profiles.devicesOf(c2).dev1.keys['3'], { url: 'http://y', color: 21, pushColor: 5 });
    assert.equal(profiles.active(c2), 'Standard-2');
    assert.equal(profiles.fromFile('kein json').error, 'Datei ist kein JSON');
    assert.equal(profiles.fromFile('{}').error, 'kein BumbleBXXFire-Profil');
  });

  console.log(failures ? `\n${failures} Test(s) fehlgeschlagen` : '\nalles gruen');
  process.exit(failures ? 1 : 0);
})();
