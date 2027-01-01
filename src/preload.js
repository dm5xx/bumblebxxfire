/* Bridge between the page and the main process (contextIsolation on). */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bxxf', {
  layout: require('./layouts'),
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: (data) => ipcRenderer.invoke('config:save', data),
  configPath: () => ipcRenderer.invoke('config:path'),
  preferDevice: (deviceId) => ipcRenderer.invoke('hid:prefer', deviceId),
  runAction: (action, vars) => ipcRenderer.invoke('action:run', action, vars),
  info: () => ipcRenderer.invoke('app:info'),
  onHidChanged: (handler) => {
    ipcRenderer.on('hid:changed', (_event, device) => handler(device));
  },
});
