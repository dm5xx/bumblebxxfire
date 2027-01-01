/* BumbleBXXFire renderer: WebHID <-> pad layout <-> URL commands. */

const api = window.bxxf;
const hid = navigator.hid;
const $ = (id) => document.getElementById(id);

const state = {
  config: { version: 1, devices: {} },
  deviceKey: null,
  layout: null,
  selected: 0,
  selectedSet: new Set([0]),
  learning: null,
  device: null,
  openedDevices: [],
  devices: [],
  midiDevices: [],
  midiOut: null,
  monCount: 0,
  hits: {},
};

/* ---- config ------------------------------------------------------------- */

function deviceKeyOf(dev) {
  const name = String(dev.productName || dev.name || 'pad').replace(/[^\w.-]+/g, '_').slice(0, 28);
  return `${dev.vendorId.toString(16).padStart(4, '0')}:${dev.productId.toString(16).padStart(4, '0')}:${name}`;
}

function deviceConfig() {
  if (!state.deviceKey) return { layoutId: null, bindings: {}, keys: {} };
  const all = api.profiles.devicesOf(state.config);
  if (!all[state.deviceKey]) {
    all[state.deviceKey] = { layoutId: state.layout ? state.layout.id : null, bindings: {}, keys: {} };
  }
  return all[state.deviceKey];
}

/* ---- profiles ------------------------------------------------------------ */

function renderProfiles() {
  const sel = $('profileSelect');
  sel.innerHTML = '';
  for (const name of api.profiles.names(state.config)) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    sel.appendChild(option);
  }
  sel.value = api.profiles.active(state.config);
  $('profileDel').disabled = api.profiles.names(state.config).length <= 1;
}

function switchProfile(name) {
  if (!api.profiles.switchTo(state.config, name)) return;
  persist();
  if (state.deviceKey) useDevice(state.deviceKey);
  renderProfiles();
  ledRefreshAll();
  log(`Profil gewechselt: ${name}`);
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
  state.devices = list.concat(state.midiDevices || []);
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
  state.selectedSet = new Set([0]);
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
  for (const old of state.openedDevices || []) {
    try { await old.close(); } catch (e) { /* already gone */ }
  }
  // every collection of the pad (keyboard + consumer + vendor) so the listener sees everything
  const same = (state.devices || []).filter(
    (d) => d.vendorId === dev.vendorId && d.productId === dev.productId
  );
  const targets = same.length ? same : [dev];
  const opened = [];
  for (const d of targets) {
    try {
      if (!d.opened) await d.open();
      d.oninputreport = onReport;
      opened.push(d);
    } catch (error) {
      log(`Kollektion ${d.collection && d.collection.usagePage ? '0x' + d.collection.usagePage.toString(16) : '?'} nicht zu öffnen: ${error.message}`, true);
    }
  }
  state.device = opened[0] || dev;
  state.openedDevices = opened;
  $('link').className = 'link on';
  $('link').textContent = `verbunden: ${dev.productName || 'HID'} (${dev.vendorId.toString(16)}:${dev.productId.toString(16)}) · ${opened.length} Kollektion(en)`;
  const pages = opened
    .map((d) => (d.collection && d.collection.usagePage ? '0x' + d.collection.usagePage.toString(16) : '?'))
    .join(', ');
  log(`verbunden mit ${dev.productName || 'HID'} – Kollektionen: ${pages || 'eine'}`);
  if (!opened.length) log('keine Kollektion konnte geöffnet werden (WebHID-Blocklist? Herstellersoftware offen?)', true);
}

/* ---- reports / listener -------------------------------------------------- */

function reportBytes(event) {
  const view = event.data;
  return Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
}

function codeFromReport(event) {
  return api.reports.decode(reportBytes(event), event.reportId);
}

/** One line per HID report in the monitor; the button binds that code to the selected tile. */
function monitorAdd(reportId, bytes, decoded) {
  const hideEmpty = $('monHideEmpty').checked;
  state.monCount = (state.monCount || 0) + 1;
  $('monCount').textContent = `${state.monCount} Reports`;
  if (!decoded && hideEmpty) return;

  const box = $('monitor');
  if (box.firstElementChild && box.firstElementChild.className === 'mut small') box.innerHTML = '';

  const row = document.createElement('div');
  row.className = 'mon-row' + (decoded ? '' : ' empty');

  const time = document.createElement('span');
  time.className = 't';
  time.textContent = new Date().toLocaleTimeString();

  const what = document.createElement('span');
  what.className = 'w';
  what.innerHTML = decoded
    ? `<span class="code">${escapeHtml(decoded.code)}</span>  ${escapeHtml(decoded.what)}`
    : escapeHtml(api.reports.describe(decoded, bytes));

  row.appendChild(time);
  row.appendChild(what);

  if (decoded) {
    const cfg = deviceConfig();
    const boundTile = cfg.bindings[decoded.code];
    if (boundTile != null) row.classList.add('bound');
    const btn = document.createElement('button');
    btn.className = 'btn small';
    btn.textContent = boundTile != null ? `Kachel ${boundTile} ✓` : `→ Kachel ${state.selected}`;
    btn.title = 'Diesen HID-Code an die gewählte Kachel binden';
    btn.onclick = () => bindCode(decoded.code, state.selected);
    row.appendChild(btn);
  } else {
    row.appendChild(document.createElement('span'));
  }

  box.prepend(row);
  while (box.childElementCount > 120) box.lastElementChild.remove();
}

function bindCode(code, tile) {
  const cfg = deviceConfig();
  for (const [known, idx] of Object.entries(cfg.bindings)) {
    if (idx === tile) delete cfg.bindings[known];
  }
  cfg.bindings[code] = tile;
  persist();
  log(`gebunden: ${code}  →  Kachel ${tile}`);
  renderPad();
  renderEditor();
}

async function onReport(event) {
  const bytes = reportBytes(event);
  const decoded = api.reports.decode(bytes, event.reportId);
  monitorAdd(event.reportId, bytes, decoded);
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

/* ---- MIDI (Novation Launchpad Mini MK1–MK3) ----------------------------- */

async function connectMidi() {
  if (!navigator.requestMIDIAccess) {
    log('WebMIDI ist hier nicht verfügbar', true);
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess({ sysex: true });
    state.midi = access;
    const inputs = [...access.inputs.values()];
    const outputs = [...access.outputs.values()];
    if (!inputs.length) {
      log('kein MIDI-Eingang gefunden – Launchpad angeschlossen und eingeschaltet?', true);
      return;
    }
    for (const input of inputs) input.onmidimessage = onMidi;
    state.midiOut = outputs[0] || null;
    const name = (inputs[0].name || 'MIDI').trim();
    const pseudo = { vendorId: 0xffff, productId: 0x0001, productName: name };
    state.midiDevices = [pseudo];
    await refreshDeviceList(deviceKeyOf(pseudo));
    $('link').className = 'link on';
    $('link').textContent = `MIDI: ${name} (${inputs.length} In / ${outputs.length} Out)`;
    log(`MIDI verbunden: ${name} · In: ${inputs.map((i) => i.name).join(', ')} · Out: ${outputs.map((o) => o.name).join(', ') || 'keiner'}`);
    ledRefreshAll();
  } catch (error) {
    log(`MIDI fehlgeschlagen: ${error.message}`, true);
  }
}

function onMidi(event) {
  const bytes = Array.from(event.data);
  const decoded = api.midi.decode(bytes);
  if (!decoded) return; // Note-Off / Release
  const code = api.midi.padCode(decoded);
  monitorAdd(0, bytes, {
    code,
    what: `MIDI ${decoded.kind} ch${decoded.channel} #${decoded.number} vel=${decoded.value}`,
  });
  if (state.learning != null) {
    const tile = state.learning;
    state.learning = null;
    bindCode(code, tile);
    return;
  }
  const tile = deviceConfig().bindings[code];
  if (tile == null) {
    log(`unbekannt: ${code} (Kachel wählen und „Taste anlernen")`);
    return;
  }
  ledShow(tile, 'pushColor');
  runTile(tile, code).then(() => setTimeout(() => ledShow(tile, 'color'), 350));
}

/** MIDI note of a tile: from the learned code m<ch>:<note> (or CC number). */
function noteOfTile(tile) {
  const found = Object.entries(deviceConfig().bindings).find(([, idx]) => idx === tile);
  if (!found) return null;
  const match = /^[mc]\d+:(\d+)$/.exec(found[0]);
  return match ? Number(match[1]) : null;
}

/** Set the key's LED to its resting colour ('color') or the pushed colour. */
function ledShow(tile, field) {
  if (!state.midiOut) return;
  const note = noteOfTile(tile);
  if (note == null) return;
  const key = deviceConfig().keys[tile] || {};
  const raw = field === 'pushColor' ? (key.pushColor != null ? key.pushColor : key.color) : key.color;
  try {
    state.midiOut.send(api.midi.setLed(note, raw));
  } catch (error) { /* port gone */ }
}

function ledRefreshAll() {
  for (const t of tiles()) ledShow(t.index, 'color');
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
      (state.selectedSet.has(t.index) ? ' sel' : '') +
      (state.learning === t.index ? ' learnwait' : '');
    el.style.gridColumn = `${t.x + 1}`;
    el.style.gridRow = `${t.y + 1}`;
    el.innerHTML =
      `<span class="idx">${t.index}</span>` +
      `<span class="lab">${escapeHtml(key.label || (t.knob ? 'Drehknopf ' + (t.index - layout.keys.length) : 'Taste ' + (t.index + 1)))}</span>` +
      `<span class="url">${escapeHtml(key.url || (code ? 'noch keine URL' : 'unbelegt'))}</span>` +
      `<span class="code">${code ? escapeHtml(code) : ''}</span>` +
      (state.hits[t.index] ? `<span class="hits">${state.hits[t.index]}×</span>` : '');
    el.onclick = (event) => {
      if (event.shiftKey) {
        if (state.selectedSet.has(t.index) && state.selectedSet.size > 1) state.selectedSet.delete(t.index);
        else state.selectedSet.add(t.index);
      } else {
        state.selectedSet = new Set([t.index]);
      }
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
  const n = state.selectedSet.size;
  $('tileTitle').textContent = n > 1 ? `${n} Kacheln gewählt (Farbe gilt für alle)` : `Taste ${state.selected}`;
  $('fLabel').value = key.label || '';
  $('fMode').value = key.mode || 'http';
  $('fMethod').value = (key.method || 'GET').toUpperCase();
  $('fUrl').value = key.url || '';
  $('fBody').value = key.body || '';
  $('fColor').value = key.color == null ? 0 : key.color;
  $('fPushColor').value = key.pushColor == null ? 0 : key.pushColor;
  $('bindInfo').textContent = code
    ? `gelernte Taste: ${code}`
    : 'noch kein Code gelernt – Kachel wählen, „Taste anlernen", dann die Taste am Keypad drücken';
  $('learnBtn').textContent = state.learning == null ? 'Taste anlernen' : `warte auf Tastendruck (Kachel ${state.learning}) …`;
  $('learnBtn').className = 'btn' + (state.learning == null ? '' : ' learning');
  $('midiBox').hidden = !(state.layout && state.layout.midi);
}

function saveKey() {
  const cfg = deviceConfig();
  const tilesSel = [...state.selectedSet];
  // colours apply to every tile of the selection (group), the URL fields to the primary tile
  for (const idx of tilesSel) {
    const prev = cfg.keys[idx] || {};
    cfg.keys[idx] = Object.assign({}, prev, {
      color: api.midi ? api.midi.clampColor($('fColor').value) : prev.color,
      pushColor: api.midi ? api.midi.clampColor($('fPushColor').value) : prev.pushColor,
    });
  }
  cfg.keys[state.selected] = Object.assign(cfg.keys[state.selected] || {}, {
    label: $('fLabel').value.trim().slice(0, 40),
    mode: $('fMode').value,
    method: $('fMethod').value,
    url: $('fUrl').value.trim(),
    body: $('fBody').value,
  });
  persist();
  renderPad();
  for (const idx of tilesSel) ledShow(idx, 'color');
  log(`Kachel ${tilesSel.join(', ')} gespeichert: ${cfg.keys[state.selected].url || '(leer)'}`);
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
  state.config = api.profiles.migrate((await api.loadConfig()) || {});
  const info = await api.info();
  $('cfgPath').textContent = `Konfiguration: ${info.config} · Electron ${info.electron}`;
  renderProfiles();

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
  $('midiBtn').onclick = connectMidi;

  $('profileSelect').onchange = (event) => switchProfile(event.target.value);
  $('profileNew').onclick = () => {
    const base = api.profiles.active(state.config);
    const name = window.prompt('Name des neuen Profils (Kopie des aktuellen):', `${base} 2`);
    if (!name) return;
    const added = api.profiles.add(state.config, name, base);
    if (!added) {
      log('Profil existiert schon oder Name ist leer', true);
      return;
    }
    persist();
    renderProfiles();
    if (state.deviceKey) useDevice(state.deviceKey);
    ledRefreshAll();
    log(`Profil angelegt: ${added} (Kopie von ${base})`);
  };
  $('profileRename').onclick = () => {
    const from = api.profiles.active(state.config);
    const to = window.prompt('Profil umbenennen in:', from);
    if (!to) return;
    const renamed = api.profiles.rename(state.config, from, to);
    if (!renamed) {
      log('Name leer oder schon vergeben', true);
      return;
    }
    persist();
    renderProfiles();
    log(`Profil umbenannt: ${from} → ${renamed}`);
  };
  $('profileDel').onclick = () => {
    const name = api.profiles.active(state.config);
    if (!window.confirm(`Profil „${name}" löschen?`)) return;
    if (!api.profiles.remove(state.config, name)) {
      log('das letzte Profil bleibt', true);
      return;
    }
    persist();
    renderProfiles();
    if (state.deviceKey) useDevice(state.deviceKey);
    log(`Profil gelöscht: ${name} – aktiv: ${api.profiles.active(state.config)}`);
  };
  $('profileExp').onclick = async () => {
    const name = api.profiles.active(state.config);
    const res = await api.exportProfile(api.profiles.toFile(state.config, name), name);
    log(res && res.ok ? `Profil gespeichert: ${res.path}` : 'Export abgebrochen');
  };
  $('profileImp').onclick = async () => {
    const res = await api.importProfile();
    if (!res || !res.ok) return;
    const parsed = api.profiles.fromFile(res.text);
    if (parsed.error) {
      log(`Import: ${parsed.error}`, true);
      return;
    }
    const name = api.profiles.importProfile(state.config, parsed.name, parsed.profile);
    persist();
    renderProfiles();
    if (state.deviceKey) useDevice(state.deviceKey);
    ledRefreshAll();
    log(`Profil importiert: ${name} (aus ${res.path})`);
  };
  $('ledBtn').onclick = () => {
    saveKey();
    for (const idx of state.selectedSet) ledShow(idx, 'color');
  };
  $('testBtn').onclick = async () => {
    saveKey();
    await runTile(state.selected, 'test');
  };
  $('clearLog').onclick = () => { $('log').innerHTML = ''; };
  $('monClear').onclick = () => {
    $('monitor').innerHTML = '<div class="mut small">geleert</div>';
    state.monCount = 0;
    $('monCount').textContent = '0 Reports';
  };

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
