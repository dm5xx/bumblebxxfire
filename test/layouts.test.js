/* Host tests (no Electron): node test/layouts.test.js */
const assert = require('node:assert/strict');
const http = require('node:http');
const layouts = require('../src/layouts');
const actions = require('../src/actions');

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

  console.log(failures ? `\n${failures} Test(s) fehlgeschlagen` : '\nalles gruen');
  process.exit(failures ? 1 : 0);
})();
