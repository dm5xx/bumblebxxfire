'use strict';
// Electron main process: window, tray, files. Keys are read and commands run here, so they work while the window is hidden.
const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, powerMonitor, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const titlebar = require('./titlebar');
const actions = require('./core/actions');
const i18n = require('./core/i18n');
const layouts = require('./core/layouts');
const { Hub } = require('./core/hub');
const { Store, writeFile } = require('./adapters/store');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // the sound after a command also comes from the hidden window
const TEST = process.env.BXXF_TEST === '1' && !app.isPackaged;
if (TEST && process.env.BXXF_DATA) app.setPath('userData', process.env.BXXF_DATA); // tests and films: a folder of their own
const ICON = path.join(__dirname, '..', 'build', 'icon.png');
const ICONS = ICON.replace(/png$/, 'ico'); // all sizes, the small ones drawn for the taskbar: Windows takes the one that fits the screen
const PAGE = path.join(__dirname, '..', 'ui', 'index.html');
const HIDDEN = process.argv.includes('--hidden');
const MAX_FILE = 5 * 1024 * 1024;
let win = null, tray = null, note = null, noted = { text: '', at: 0 }, hub = null, raw = null, quitting = false, notice = null, swallowUntil = 0, swallowing = false, heard = false;

const language = () => hub.config.settings.language || (app.getLocale().startsWith('de') ? 'de' : 'en');
const t = (text, values) => i18n.translate(language(), text, values);
const send = (channel, data) => { if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, data); };
const tell = (text, values = {}, bad = true) => { if (heard) send('notice', { text, values, bad }); else notice ||= { text, values, bad }; }; // before the page is there it waits

// A fault in one key or one device must not end the program that all keys depend on.
process.on('uncaughtException', (error) => { console.error(error); tell('Something went wrong: {error}', { error: error.message }); });
process.on('unhandledRejection', (error) => { console.error(error); });

const inTray = () => Boolean(tray) && hub.config.settings.tray;
function show() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

function drawTray() {
  if (!tray) return;
  const c = hub.config;
  tray.setToolTip(`BumbleBXXFire · ${c.activeProfile}${hub.engine.paused ? ` · ${t('Keys are locked')}` : ''}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('Open BumbleBXXFire'), click: show },
    { label: t('Lock the keys'), type: 'checkbox', checked: hub.engine.paused, click: (item) => hub.setPaused(item.checked) },
    { type: 'separator' },
    ...c.profiles.map((p) => ({ label: p.name.replace(/&/g, '&&'), type: 'radio', checked: p.name === c.activeProfile, click: () => hub.change('switchProfile', [p.name]) })),
    { type: 'separator' },
    { label: t('Quit'), click: () => app.quit() },
  ]));
}

/** A message of Windows for what nobody can see in our window. */
function remind(title, body, quiet = 5000) {
  if (!hub.config.settings.notify || !Notification.isSupported()) return;
  const text = `${title} ${body}`;
  if (noted.text === text && Date.now() - noted.at < quiet) return; // a knob that fails at every step
  noted = { text, at: Date.now() };
  if (note) note.close();
  note = new Notification({ title, body, icon: ICON, silent: true });
  note.on('click', show);
  note.show();
}
const watched = () => Boolean(win) && !win.isDestroyed() && win.isFocused();

function publish(channel, data) {
  if (channel === 'snapshot') drawTray();
  if (channel === 'state' && data.state === 'failed' && !watched()) remind(data.label || t('A key did not work'), t(data.error, data.values));
  if (channel === 'state' && data.state === 'paused' && !watched()) remind(data.label || t('Nothing was fired'), t('The keys are locked.'));
  if (channel === 'state' && data.state === 'armed' && !watched()) remind(data.label || t('Nothing was fired'), t('Press again to fire.'), 2000); // it may be armed again after 3 s
  if (channel === 'pick' && !watched()) remind(t('Nothing was fired'), t('BumbleBXXFire is still on "Set up".'));
  send(channel, data);
}

// ---- what the page may ask for ----
async function pickFile(title) {
  const r = await dialog.showOpenDialog(win, { title, properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths.length) return null;
  if (fs.statSync(r.filePaths[0]).size > MAX_FILE) throw new Error('This is not a file of BumbleBXXFire');
  try { return JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8').replace(/^\uFEFF/, '')); } catch (error) {
    throw error instanceof SyntaxError ? new Error('This is not a file of BumbleBXXFire') : error;
  }
}
async function saveFile(title, name, data) {
  const r = await dialog.showSaveDialog(win, { title, defaultPath: path.join(app.getPath('documents'), name.replace(/[^\p{L}\p{N} ._-]+/gu, '_')), filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  writeFile(r.filePath, JSON.stringify(data, null, 2));
  return r.filePath;
}
const autostart = (on) => { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] }); };

const CALLS = {
  start: () => {
    hub.engine.stopLearning(); // a page that was loaded again knows nothing of an open dialog
    hub.discover(false);
    const first = notice;
    notice = null;
    heard = true;
    return { ...Hub.facts(), snapshot: hub.snapshot(), learning: null, notice: first, language: language(), version: app.getVersion(), packaged: app.isPackaged, folder: app.getPath('userData') };
  },
  change: (name, args) => {
    const result = hub.change(name, args);
    if (name === 'setSettings') autostart(hub.config.settings.autostart);
    return result;
  },
  undo: () => hub.undo(),
  fire: (id, tile) => { hub.engine.fire(id, tile, {}); },
  mode: (mode) => hub.setMode(mode),
  pause: (on) => hub.setPaused(on),
  learn: (id, tiles) => hub.engine.startLearning(id, tiles),
  skip: () => hub.engine.skipLearning(),
  stop: () => hub.engine.stopLearning(),
  assign: (id, tile, code, text) => hub.bind(id, tile, code, text),
  discover: (on) => hub.discover(on),
  replug: (key, id) => hub.replug(key, id),
  ports: (list) => hub.midiPorts((Array.isArray(list) ? list : []).slice(0, 64).map((p) => ({ name: String(p.name).slice(0, 120) }))),
  exportProfile: () => saveFile(t('Save profile'), `BumbleBXXFire ${hub.config.activeProfile}.json`, hub.exportProfile(hub.config.activeProfile)),
  importProfile: async () => { const doc = await pickFile(t('Load profile')); return doc && hub.importProfile(doc); },
  backup: () => saveFile(t('Save everything'), `BumbleBXXFire ${new Date().toISOString().slice(0, 10)}.json`, hub.config),
  restore: async () => { const doc = await pickFile(t('Load a backup')); if (doc) hub.restore(doc); return Boolean(doc); },
  maker: (layoutId) => { const l = layouts.byId(layoutId); if (l && l.setup) return shell.openExternal(l.setup); return undefined; }, // only addresses from our own list
  folder: () => shell.openPath(app.getPath('userData')),
  language: () => language(),
};

ipcMain.handle('call', async (event, name, args) => {
  if (!win || event.sender !== win.webContents || !Object.hasOwn(CALLS, name) || !Array.isArray(args)) return { error: 'Not allowed' };
  try { return { value: await CALLS[name](...args) }; } catch (error) {
    if (error.code) return { error: 'The file cannot be written or read: {error}', values: { error: error.code } };
    return { error: error.message, values: error.values };
  }
});
ipcMain.on('midi', (event, port, bytes) => { if (win && event.sender === win.webContents && Array.isArray(bytes)) hub.midiInput(String(port), bytes.map((b) => b & 0xff)); });

// ---- window ----
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 880, minWidth: 760, minHeight: 560, show: false, backgroundColor: '#0f1012', title: 'BumbleBXXFire', icon: process.platform === 'win32' ? ICONS : ICON, ...titlebar.windowOptions(),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  titlebar.attach(win, { icon: ICON.replace('icon.png', 'icon-small.png') });
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  // A pad is a keyboard for Windows: what it types must not press buttons or fill in fields of this window.
  wc.on('before-input-event', (e) => { if (performance.now() < swallowUntil) e.preventDefault(); });
  wc.on('render-process-gone', (_e, details) => { if (details.reason !== 'clean-exit' && !quitting) setTimeout(() => win && !win.isDestroyed() && wc.reload(), 500); });
  if (!HIDDEN) win.once('ready-to-show', () => win.show());
  for (const gone of ['hide', 'minimize']) win.on(gone, () => { hub.setMode('live'); hub.discover(false); send('gone'); }); // nobody sees any more that the keys only choose tiles
  win.on('close', (e) => { if (!quitting && inTray()) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; if (!quitting) app.quit(); });
  win.on('session-end', () => { quitting = true; });
  win.loadFile(PAGE);
}

function startRawInput() {
  if (process.platform !== 'win32') { notice ||= { text: 'Keypads work on Windows only. MIDI works here.', values: {}, bad: true }; return; }
  const { RawInput } = require('./adapters/rawinput');
  raw = new RawInput({ api: require('./adapters/rawinput-api').create() });
  raw.on('devices', (list) => hub.hidDevices(list));
  const swallow = () => { swallowUntil = performance.now() + 40; };
  raw.on('input', (e) => { hub.hidInput(e); if (swallowing && e.event.code.startsWith('k')) swallow(); }); // again: saving a change may take longer than the first 40 ms
  raw.on('found', (e) => hub.found(e));
  raw.on('typed', ({ key, events }) => {
    if (events.length) swallowing = hub.swallows(key, events);
    if (swallowing) swallow();
  });
  raw.on('problem', (error) => { console.error(error); tell('The keypads cannot be read: {error}', { error: error.message }); });
  raw.start(win);
  powerMonitor.on('resume', () => raw.soon());
}

function start() {
  const store = new Store(path.join(app.getPath('userData'), 'config.json'));
  let loaded;
  try { loaded = store.load(); } catch (error) {
    const de = app.getLocale().startsWith('de') ? 'de' : 'en';
    dialog.showErrorBox('BumbleBXXFire', `${i18n.translate(de, error.message, error.values)}\n\n${store.file}`);
    quitting = true;
    app.quit();
    return;
  }
  if (loaded.notice) notice = { text: loaded.notice, values: {}, bad: true };
  const io = { openExternal: (url) => shell.openExternal(url) };
  hub = new Hub({
    config: loaded.config, save: (c) => store.save(c), run: (key, vars) => actions.run(key, vars, io), publish,
    midi: (port, messages) => send('midi', { port, messages }), listen: (keys) => raw && raw.listen(keys), discover: (on) => raw && raw.discover(on),
  });
  if (TEST) global.bxxfTest = { hub, actions, quit: () => { quitting = true; app.quit(); } };

  const ses = session.defaultSession;
  const midiOnly = (permission) => ['midi', 'midiSysex'].includes(permission);
  ses.setPermissionCheckHandler((_wc, permission) => midiOnly(permission));
  ses.setPermissionRequestHandler((_wc, permission, answer) => answer(midiOnly(permission)));
  Menu.setApplicationMenu(null);
  createWindow();
  if (!TEST) {
    tray = new Tray(process.platform === 'win32' ? ICONS : nativeImage.createFromPath(ICON).resize({ width: 16, height: 16, quality: 'best' }));
    tray.on('click', show);
    drawTray();
  }
  if (!TEST || process.env.BXXF_RAW === '1') {
    try { startRawInput(); } catch (error) { console.error(error); notice = { text: 'The keypads cannot be read: {error}', values: { error: error.message }, bad: true }; }
  }
}

if (process.platform === 'win32') app.setAppUserModelId('io.github.dm5xx.bumblebxxfire');
if (!TEST && !app.requestSingleInstanceLock()) app.quit(); // two programs would fire every key twice
else {
  app.on('second-instance', show);
  app.on('before-quit', (e) => {
    quitting = true;
    if (raw) { raw.stop(); raw = null; }
    if (!hub || !hub.leds.online.size || !win) return;
    e.preventDefault(); // the page still has to send the last lights to the pads
    hub.leds.close();
    setTimeout(() => app.quit(), 150);
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start);
}
