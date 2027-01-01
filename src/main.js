/* BumbleBXXFire - Electron main process.
 *
 * The renderer talks to the pads through WebHID (navigator.hid).  Electron asks us for
 * permission and which device may be opened; we allow HID and pick the device the
 * renderer asked for (or the first one on offer).
 */

const { app, BrowserWindow, dialog, Menu, ipcMain, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const actions = require('./actions');

let mainWindow = null;
let preferredDeviceId = null;

// Chromium's HID block list hides keyboard/mouse collections from WebHID.  A macro pad *is* a
// keyboard, so the list must be off for this app (otherwise the listener stays silent).
app.commandLine.appendSwitch('disable-hid-blocklist');

function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch (error) {
    return { version: 1, devices: {} };
  }
}

function saveConfig(data) {
  const file = configPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  return file;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#0f1012',
    title: 'BumbleBXXFire',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  const ses = session.defaultSession;

  // WebHID permission: allow it, and remember the grant for the devices we touch
  ses.setPermissionCheckHandler((_wc, permission) =>
    ['hid', 'midi', 'midiSysex', 'sysex'].includes(permission)
  );
  ses.setDevicePermissionHandler((details) => details.deviceType === 'hid');

  // Which device to open when the page calls navigator.hid.requestDevice()
  ses.on('select-hid-device', (event, details, callback) => {
    event.preventDefault();
    const list = details.deviceList || [];
    const chosen =
      list.find((d) => d.deviceId === preferredDeviceId) || list[0] || null;
    callback(chosen ? chosen.deviceId : '');
  });
  ses.on('hid-device-added', (_event, details) => {
    if (mainWindow) mainWindow.webContents.send('hid:changed', details.device);
  });
  ses.on('hid-device-removed', (_event, details) => {
    if (mainWindow) mainWindow.webContents.send('hid:changed', details.device);
  });

  ipcMain.handle('config:load', () => loadConfig());
  ipcMain.handle('config:save', (_event, data) => saveConfig(data || {}));
  ipcMain.handle('config:path', () => configPath());
  ipcMain.handle('hid:prefer', (_event, deviceId) => {
    preferredDeviceId = deviceId || null;
    return true;
  });
  ipcMain.handle('action:run', async (_event, action, vars) => {
    const result = await actions.run(action, vars || {}, (url) => shell.openExternal(url));
    if (process.env.BUMBLEBXXFIRE_LOG !== '0') {
      const head = `[action] ${result.ok ? 'ok' : 'FAIL'} ${result.mode || ''} ${result.url || ''}`;
      console.log(`${head} ${result.status || ''} ${result.error || ''} ${result.ms}ms`);
    }
    return result;
  });
  ipcMain.handle('profile:export', async (_event, text, name) => {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Key-Profil speichern',
      defaultPath: `bumblebxxfire-${String(name || 'profil').replace(/[^\w.-]+/g, '_')}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false };
    fs.writeFileSync(res.filePath, String(text || ''), 'utf8');
    return { ok: true, path: res.filePath };
  });
  ipcMain.handle('profile:import', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Key-Profil laden',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePaths.length) return { ok: false };
    return { ok: true, path: res.filePaths[0], text: fs.readFileSync(res.filePaths[0], 'utf8') };
  });
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    config: configPath(),
  }));

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});


