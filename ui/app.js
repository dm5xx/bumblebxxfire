/* BubleBXXFire renderer: WebHID <-> pad layout <-> URL commands. */

const api = window.bxxf;
const hid = navigator.hid;
const $ = (id) => document.getElementById(id);

const state = {
  config: { version: 1, devices: {} },
  deviceKey: null,
  layout: null,
  selected: 0,
  learning: null,
  device: null,
  hits: {},
};

/* ---- config ------------------------------------------------------------- */

function deviceKeyOf(dev) {
  const name = String(dev.productName || dev.name || 'pad').replace(/[^\w.-]+/g, '_').slice(0, 28);
  return `${dev.vendorId.toString(16).padStart(4, '0')}:${dev.productId.toString(16).padStart(4, '0')}:${name}`;
}

function deviceConfig() {
  if (!state.deviceKey) return { layoutId: null, bindings: {}, keys: {} };
  const all = state.config.devices;
  if (!all[state.deviceKey]) {
    all[state.deviceKey] = { layoutId: state.layout ? state.layout.id : null, bindings: {}, keys: {} };
  }
  return all[state.deviceKey];
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api.saveConfig(state.config), 250);
}

/* ---- HID ---------------------------------------------------------------- */

const FILTERS = [
  { vendorId: 0x8089 },                    // SayoDevice (O3C)
  { usagePage: 0xff00 },                   // vendor defined (many macro pads)
  { usagePage: 0xff60, usage: 0x61 },      // QMK / VIA raw HID
  { usagePage: 0x01, usage: 0x06 },        // plain HID keyboard
  { usagePage: 0x0c },                     // consumer control (media keys)
];

function connectedDevices() {
  return typeof hid.getDevices === 'function' ? hid.getDevices() : Promise.resolve([]);
}

async function refreshDeviceList(selectKey) {
  const list = await connectedDevices();
  state.devices = list;
  const sel = $('deviceSelect');
  sel.innerHTML = '';
  if (!list.length) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = 'kein Gerät verbunden';
    sel.appendChild(o);
    $('link').className = 'link off';
    $('link').textContent = 'nicht verbunden';
    return;
  }
  for (const dev of list) {
    const key = deviceKeyOf(dev);
    const o = document.createElement('option');
    o.value = key;
    o.textContent = `${dev.productName || 'HID'} (${dev.vendorId.toString(16)}:${dev.productId
      .toString(16)})`;
    sel.appendChild(o);
  }
  if (selectKey && list.some((d) => deviceKeyOf(d) === selectKey)) sel.value = selectKey;
  useDevice(sel.value);
}

function useDevice(key) {
  const dev = (state.devices || []).find((d) => deviceKeyOf(d) === key);
  state.deviceKey = key;
  state.layout = api.layout.pick(dev ? {
    vendorId: dev.vendorId,
    productId: dev.productId,
    productName: dev.productName,
  } : {});
  const saved = state.config.devices[key];
  if (saved && saved.layoutId) {
    const known = api.layout.byId(saved.layoutId);
    if (known) state.layout = known;
  }
  deviceConfig().layoutId = state.layout.id;
  state.selected = 0;
  state.learning = null;
  renderPad();
  renderEditor();
}

async function connectDevice() {
  const sel = $('deviceSelect').value;
  await api.preferDevice(sel || null);
  try {
    const picked = await hid.requestDevice({ filters: FILTERS });
    if (!picked || !picked.length) return;
    await refreshDeviceList(deviceKeyOf(picked[0]));
    await openDevice(picked[0]);
  } catch (error) {
    log(`Verbinden fehlgeschlagen: ${error.message}`, true);
  }
}

async function openDevice(dev) {
  if (state.device && state.device !== dev) {
    try { await state.device.close(); } catch (e) { /* already gone */ }
  }
  if (!dev.opened) await dev.open();
  state.device = dev;
  dev.oninputreport = onReport;
  $('link').className = 'link on';
  $('link').textContent = `verbunden: ${dev.productName || 'HID'} (${dev.vendorId.toString(16)}:${dev.productId.toString(16)})`;
  log(`verbunden mit ${dev.productName || 'HID'} – Usage Page 0x${(dev.collections[0] && dev.collections[0].usagePage || 0).toString(16)}`);
}

/* ---- reports ------------------------------------------------------------- */

function hex(view, from, to) {
  const out = [];
  for (let i = from; i < to && i < view.byteLength; i++) {
    out.push(view.getUint8(i).toString(16).padStart(2, '0'));
  }
  return out.join(' ');
}

/** One HID input report -> the code that identifies the key.
 *  Keyboard collections: byte0 = modifiers, byte1 = reserved, bytes 2.. = usage codes.
 *  Vendor collections: report id + the first bytes (learned, not interpreted).
 */
function codeFromReport(event) {
  const view = event.data;
  const len = view.byteLength;
  const reportId = event.reportId;
  if (len >= 3 && len <= 8 && view.getUint8(1) === 0) {
    const mod = view.getUint8(0);
    for (let i = 2; i < len; i++) {
      const usage = view.getUint8(i);
      if (usage) return { code: `k${mod}:${usage}`, what: `HID-Tastatur mod=${mod} usage=0x${usage.toString(16)}` };
    }
    return null; // key released / empty
  }
  if (len >= 2) {
    return {
      code: `r${reportId}:${hex(view, 0, 6)}`,
      what: `Report 0x${reportId.toString(16)}: ${hex(view, 0, Math.min(len, 12))}`,
    };
  }
  return null;
}

async function onReport(event) {
  const decoded = codeFromReport(event);
  if (!decoded) return;
  const cfg = deviceConfig();

  if (state.learning != null) {
    const tile = state.learning;
    state.learning = null;
    for (const [code, idx] of Object.entries(cfg.bindings)) {
      if (idx === tile) delete cfg.bindings[code];
    }
    cfg.bindings[decoded.code] = tile;
    persist();
    log(`gelernt: ${decoded.what}  →  Kachel ${tile}`);
    renderPad();
    renderEditor();
    return;
  }

  const tile = cfg.bindings[decoded.code];
  if (tile == null) {
    log(`unbekannt: ${decoded.what} (Kachel wählen und „Taste anlernen")`);
    return;
  }
  await runTile(tile, decoded.what);
}

/* ---- tiles --------------------------------------------------------------- */

function tiles() {
  const layout = state.layout || api.layout.GENERIC;
  const out = layout.keys.map((k, i) => ({ index: i, x: k.x, y: k.y, knob: false }));
  (layout.knobs || []).forEach((k, n) => {
    out.push({ index: layout.keys.length + n, x: k.x, y: k.y, knob: true });
  });
  return out;
}

function codeOfTile(index) {
  const cfg = deviceConfig();
  const found = Object.entries(cfg.bindings).find(([, idx]) => idx === index);
  return found ? found[0] : null;
}

function renderPad() {
  const pad = $('pad');
  const layout = state.layout || api.layout.GENERIC;
  pad.innerHTML = '';
  pad.style.gridTemplateColumns = `repeat(${layout.cols}, minmax(96px, 1fr))`;
  $('padName').textContent = `${layout.name} · ${layout.cols}×${layout.rows} · ${tiles().length} Tasten`;
  $('hint').textContent = layout.notes || '';

  if (layout.lcd) {
    const lcd = document.createElement('div');
    lcd.className = 'tile knob';
    lcd.style.gridColumn = `${layout.lcd.x + 1} / span ${layout.lcd.w}`;
    lcd.style.gridRow = `${layout.lcd.y + 1} / span ${layout.lcd.h}`;
    lcd.innerHTML = `<div class="lab">${layout.lcd.label}</div><div class="url">Display – Platz für ein Bild/Status (später)</div>`;
    pad.appendChild(lcd);
  }

  const cfg = deviceConfig();
  for (const t of tiles()) {
    const key = cfg.keys[t.index] || {};
    const code = codeOfTile(t.index);
    const el = document.createElement('div');
    el.className = 'tile' + (t.knob ? ' knob' : '') + (code ? ' bound' : '') +
      (t.index === state.selected ? ' sel' : '') +
      (state.learning === t.index ? ' learnwait' : '');
    el.style.gridColumn = `${t.x + 1}`;
    el.style.gridRow = `${t.y + 1}`;
    el.innerHTML =
      `<span class="idx">${t.index}</span>` +
      `<span class="lab">${escapeHtml(key.label || (t.knob ? 'Drehknopf ' + (t.index - layout.keys.length) : 'Taste ' + (t.index + 1)))}</span>` +
      `<span class="url">${escapeHtml(key.url || (code ? 'noch keine URL' : 'unbelegt'))}</span>` +
      `<span class="code">${code ? escapeHtml(code) : ''}</span>` +
      (state.hits[t.index] ? `<span class="hits">${state.hits[t.index]}×</span>` : '');
    el.onclick = () => {
      state.selected = t.index;
      state.learning = null;
      renderPad();
      renderEditor();
    };
    el.ondblclick = () => learn();
    pad.appendChild(el);
  }
}

function escapeHtml(text) {
  return String(text == null ? '' : text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* ---- editor -------------------------------------------------------------- */

function renderEditor() {
  const cfg = deviceConfig();
  const key = cfg.keys[state.selected] || {};
  const code = codeOfTile(state.selected);
  $('tileTitle').textContent = `Taste ${state.selected}`;
  $('fLabel').value = key.label || '';
  $('fMode').value = key.mode || 'http';
  $('fMethod').value = (key.method || 'GET').toUpperCase();
  $('fUrl').value = key.url || '';
  $('fBody').value = key.body || '';
  $('bindInfo').textContent = code
    ? `gelernte Taste: ${code}`
    : 'noch kein HID-Code gelernt – Kachel wählen, „Taste anlernen", dann die Taste am Keypad drücken';
  $('learnBtn').textContent = state.learning == null ? 'Taste anlernen' : `warte auf Tastendruck (Kachel ${state.learning}) …`;
  $('learnBtn').className = 'btn' + (state.learning == null ? '' : ' learning');
}

function saveKey() {
  const cfg = deviceConfig();
  cfg.keys[state.selected] = {
    label: $('fLabel').value.trim().slice(0, 40),
    mode: $('fMode').value,
    method: $('fMethod').value,
    url: $('fUrl').value.trim(),
    body: $('fBody').value,
  };
  persist();
  renderPad();
  log(`Kachel ${state.selected} gespeichert: ${cfg.keys[state.selected].url || '(leer)'}`);
}

function learn() {
  if (!state.device) {
    log('erst verbinden (WebHID braucht eine offene Verbindung zum Keypad)', true);
    return;
  }
  state.learning = state.selected;
  renderPad();
  renderEditor();
}

/* ---- running ------------------------------------------------------------- */

async function runTile(index, what) {
  const cfg = deviceConfig();
  const key = cfg.keys[index];
  state.hits[index] = (state.hits || {})[index] ? state.hits[index] + 1 : 1;
  renderPad();
  if (!key || !key.url) {
    log(`Kachel ${index} (${what}) hat keine URL`);
    return;
  }
  const result = await api.runAction(
    { url: key.url, mode: key.mode, method: key.method, body: key.body },
    {
      key: index,
      device: state.layout ? state.layout.id : '',
      time: new Date().toISOString(),
      count: state.hits[index],
    }
  );
  if (result.ok) {
    log(`ok  ${key.label || 'Taste ' + index}  →  ${result.url}  (${result.status || result.mode}, ${result.ms} ms)`);
  } else {
    log(`FEHLER  ${key.label || 'Taste ' + index}  →  ${result.url || key.url}  ${result.error || result.status}`, true);
  }
}

function log(text, bad) {
  const box = $('log');
  const line = document.createElement('div');
  line.className = bad ? 'bad' : 'good';
  line.textContent = `${new Date().toLocaleTimeString()}  ${text}`;
  box.prepend(line);
  while (box.childElementCount > 200) box.lastElementChild.remove();
}

/* ---- start --------------------------------------------------------------- */

async function init() {
  state.config = (await api.loadConfig()) || { version: 1, devices: {} };
  if (!state.config.devices) state.config.devices = {};
  const info = await api.info();
  $('cfgPath').textContent = `Konfiguration: ${info.config} · Electron ${info.electron}`;

  $('deviceSelect').onchange = (event) => {
    const key = event.target.value;
    useDevice(key);
    const dev = (state.devices || []).find((d) => deviceKeyOf(d) === key);
    if (dev) api.preferDevice(key);
  };
  $('connectBtn').onclick = connectDevice;
  $('learnBtn').onclick = learn;
  $('unbindBtn').onclick = () => {
    const cfg = deviceConfig();
    for (const [code, idx] of Object.entries(cfg.bindings)) {
      if (idx === state.selected) delete cfg.bindings[code];
    }
    persist();
    renderPad();
    renderEditor();
    log(`Bindung von Kachel ${state.selected} gelöst`);
  };
  $('saveBtn').onclick = saveKey;
  $('testBtn').onclick = async () => {
    saveKey();
    await runTile(state.selected, 'test');
  };
  $('clearLog').onclick = () => { $('log').innerHTML = ''; };

  window.bxxf.onHidChanged(() => refreshDeviceList(state.deviceKey));

  state.layout = api.layout.GENERIC;
  state.deviceKey = null;
  renderPad();
  renderEditor();

  if (navigator.hid) {
    await refreshDeviceList(null);
  } else {
    log('WebHID ist in diesem Chromium nicht verfügbar', true);
  }
  log('bereit – Keypad anschließen, „Verbinden" drücken, dann Tasten anlernen');
}

init();
