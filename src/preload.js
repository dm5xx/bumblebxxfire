'use strict';
// The only door between the page and the program. Answers are {value} or {error, values}: an Error would lose its fields here.
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = ['snapshot', 'input', 'state', 'pick', 'learn', 'learned', 'found', 'midi', 'notice', 'gone'];
contextBridge.exposeInMainWorld('bxxf', {
  call: (name, ...args) => ipcRenderer.invoke('call', name, args),
  midi: (port, bytes) => ipcRenderer.send('midi', port, bytes),
  on: (channel, handler) => { if (CHANNELS.includes(channel)) ipcRenderer.on(channel, (_event, data) => handler(data)); },
});
