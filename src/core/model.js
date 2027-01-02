'use strict';
// The configuration: shape, checks, migration and every change of it. Plain data in, plain data out; no files, no Electron.
//
// { schemaVersion: 3, activeProfile, settings: { language, tray, autostart, sound, notify },
//   devices:  [{ id, kind: 'hid'|'midi', name, vid, pid, container, port, layoutId, custom, bindings: { code: { tile, text } } }],
//   profiles: [{ name, keys: { <deviceId>: { <tileId>: { label, mode, url, method, body, profile, color, pushColor, trigger, guard, confirm } } } }] }
//
// Bindings belong to the device (which key sends what), commands belong to the profile (what the key does).
const layouts = require('./layouts');
const { validCode, codeText } = require('./codes');
const { isColor, bindings: launchpadKeys } = require('./launchpad');

const SCHEMA = 3;
const DEFAULT_PROFILE = 'Standard';
const LIMITS = { name: 32, label: 40, url: 2048, body: 4096, devices: 32, profiles: 64, bindings: 512 };
const GUARDS = [0, 200, 500, 1000, 2000];
const LANGUAGES = ['de', 'en'];

/** An expected refusal with a text for the user (English key of the translation + values). */
class ModelError extends Error {
  constructor(text, values = {}) { super(text); this.values = values; }
}
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v, max) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').slice(0, max);
const line = (v, max) => text(v, 4 * max).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const clone = (v) => structuredClone(v);
const socket = (v) => text(v, 80).replace(/^built-in:.*/, ''); // 0.2.1 could store a made up one
const safeId = (v) => typeof v === 'string' && v.length <= 80 && /^(hid|midi):/.test(v);
const TILE = /^(k\d{1,3}|[ts][0-7]|n[0-7][lpr])$/;

/** A key as it is stored: only known fields, only valid values, defaults left out. Returns null for an empty key. */
function cleanKey(raw) {
  if (!isObject(raw)) return null;
  const key = {};
  const label = line(raw.label, LIMITS.label);
  const url = text(raw.url, LIMITS.url).trim();
  const body = text(raw.body, LIMITS.body);
  const profile = line(raw.profile, LIMITS.name);
  if (label) key.label = label;
  if (raw.mode === 'open' || raw.mode === 'profile') key.mode = raw.mode;
  if (url) key.url = url;
  if (raw.method === 'POST') key.method = 'POST';
  if (body) key.body = body;
  if (profile) key.profile = profile;
  if (isColor(raw.color)) key.color = raw.color;
  if (isColor(raw.pushColor)) key.pushColor = raw.pushColor;
  if (GUARDS.includes(raw.guard)) key.guard = raw.guard;
  if (raw.confirm === true) key.confirm = true;
  if (raw.trigger === 'value' && !key.mode && !key.confirm) key.trigger = 'value'; // a second press or a page cannot follow a turning knob
  return Object.keys(key).length ? key : null;
}

function cleanKeys(raw) {
  const out = {};
  for (const [tile, value] of Object.entries(isObject(raw) ? raw : {})) {
    const key = TILE.test(tile) && cleanKey(value);
    if (key) out[tile] = key;
  }
  return out;
}

function cleanDevice(raw) {
  if (!isObject(raw) || !safeId(raw.id)) return null;
  const midi = raw.id.startsWith('midi:');
  const usb = (v) => (Number.isInteger(v) && v >= 0 && v <= 0xffff ? v : 0);
  const device = {
    id: raw.id, kind: midi ? 'midi' : 'hid', name: line(raw.name, LIMITS.label) || (midi ? 'MIDI' : 'Pad'),
    layoutId: layouts.byId(raw.layoutId) ? raw.layoutId : 'custom', custom: layouts.customSize(raw.custom), bindings: {},
  };
  if (midi) device.port = text(raw.port, 120);
  else Object.assign(device, { vid: usb(raw.vid), pid: usb(raw.pid), container: socket(raw.container) });
  for (const [code, b] of Object.entries(isObject(raw.bindings) ? raw.bindings : {}).slice(0, LIMITS.bindings)) {
    if (validCode(code) && isObject(b) && TILE.test(b.tile)) device.bindings[code] = { tile: b.tile, text: line(b.text, 60) || codeText(code) };
  }
  return device;
}

function empty() {
  return { schemaVersion: SCHEMA, activeProfile: DEFAULT_PROFILE, settings: cleanSettings(), devices: [], profiles: [{ name: DEFAULT_PROFILE, keys: {} }] };
}

function cleanSettings(raw) {
  const s = isObject(raw) ? raw : {};
  return { language: LANGUAGES.includes(s.language) ? s.language : null, tray: s.tray !== false, autostart: s.autostart === true, sound: s.sound === true, notify: s.notify !== false };
}

/** Any stored configuration -> a valid one of today. Throws ModelError when it comes from a newer version or is no configuration. */
function load(raw) {
  if (!isObject(raw)) throw new ModelError('This is not a configuration of BumbleBXXFire');
  const version = raw.schemaVersion === undefined ? raw.version : raw.schemaVersion;
  if (Number.isInteger(version) && version > SCHEMA) throw new ModelError('The configuration was written by a newer version of BumbleBXXFire');
  const data = version === SCHEMA ? raw : migrate(raw);
  const config = empty();
  config.settings = cleanSettings(data.settings);
  for (const d of Array.isArray(data.devices) ? data.devices : []) {
    const device = cleanDevice(d);
    if (device && config.devices.length < LIMITS.devices && !config.devices.some((x) => x.id === device.id)) config.devices.push(device);
  }
  const profiles = [];
  for (const p of Array.isArray(data.profiles) ? data.profiles : []) {
    const name = isObject(p) && line(p.name, LIMITS.name);
    if (!name || profiles.length >= LIMITS.profiles || profiles.some((x) => x.name === name)) continue;
    const keys = {};
    for (const [id, k] of Object.entries(isObject(p.keys) ? p.keys : {})) if (safeId(id)) keys[id] = cleanKeys(k);
    profiles.push({ name, keys });
  }
  if (profiles.length) config.profiles = profiles;
  config.activeProfile = config.profiles.some((p) => p.name === data.activeProfile) ? data.activeProfile : config.profiles[0].name;
  return config;
}

/** Is this a whole configuration and not some other JSON file? load() itself takes anything and keeps what is valid. */
function checkBackup(raw) {
  if (isObject(raw) && raw.bumblebxxfire !== undefined) throw new ModelError('This file holds only one profile. Use "Load profile ..." for it.');
  const version = isObject(raw) && (raw.schemaVersion === undefined ? raw.version : raw.schemaVersion);
  const whole = version === SCHEMA ? Array.isArray(raw.devices) && Array.isArray(raw.profiles) : version === 2 ? isObject(raw.profiles) && Object.keys(raw.profiles).length > 0 : version === 1 ? isObject(raw.devices) : Number.isInteger(version) && version > SCHEMA; // newer: load() says so
  if (!whole) throw new ModelError('This is not a backup of BumbleBXXFire');
}

// ---- schema 1 and 2 -------------------------------------------------------------------------------------------------
// Tiles were numbers, bindings were part of each profile. MIDI codes are still the same; codes of keyboards and vendor
// reports were read another way (WebHID), those keys have to be learned again. Their commands stay.
const OLD_LAYOUTS = {
  'sayodevice-o3c': ['sayo-o3c', 3], 'macropad-3knob': ['keys-3-knob', 3], 'keypad-12': ['keys-12', 12], 'keypad-16': ['keys-16', 16],
  'keypad-16-3knob': ['keys-16-knobs', 16], 'keypad-24': ['keys-24', 24], 'lcd-keypad-8': ['keys-8-lcd', 8], 'mirabox-streamdock-n3': ['stream-dock-n3', 6],
  'launchpad-mini-mk3': ['launchpad-mk3', 64], 'launchpad-mini': ['launchpad-mk1', 64], 'keyboard-3mode': ['keyboard', 80], 'generic-keypad': ['custom', 16],
};

function oldTile(layoutId, index) {
  const [id, keys] = OLD_LAYOUTS[layoutId] || ['custom', 16];
  const n = Number(index);
  if (!Number.isInteger(n) || n < 0) return null;
  if (n < keys) return `k${n}`;
  return id.startsWith('launchpad') ? `t${n - keys}` : `n${n - keys}p`;
}

function migrate(raw) {
  const old = isObject(raw.profiles) ? raw.profiles : { [DEFAULT_PROFILE]: { devices: raw.devices } };
  const active = Object.hasOwn(old, raw.activeProfile) ? raw.activeProfile : Object.keys(old)[0];
  const devices = new Map();
  const profiles = [];
  const order = Object.keys(old).sort((a, b) => Number(b === active) - Number(a === active)); // the active profile decides about the keys
  for (const name of order) {
    const keys = {};
    for (const [oldId, d] of Object.entries(isObject(old[name]) && isObject(old[name].devices) ? old[name].devices : {})) {
      if (!isObject(d)) continue;
      const device = oldDevice(oldId, d);
      const known = devices.get(device.id) || device;
      devices.set(device.id, known);
      const moved = {}; // tile of this profile -> tile of the device
      for (const [code, index] of Object.entries(isObject(d.bindings) ? d.bindings : {})) {
        const tile = oldTile(d.layoutId, index);
        if (!tile || !/^[mc]\d+:\d+$/.test(code)) continue;
        if (!known.bindings[code] && !Object.values(known.bindings).some((b) => b.tile === tile)) known.bindings[code] = { tile, text: codeText(code) };
        if (known.bindings[code]) moved[tile] = known.bindings[code].tile;
      }
      const mine = {};
      for (const [index, key] of Object.entries(isObject(d.keys) ? d.keys : {})) {
        const tile = oldTile(d.layoutId, index);
        if (tile && isObject(key)) mine[moved[tile] || tile] = { ...key, color: oldColor(key.color), pushColor: oldColor(key.pushColor) };
      }
      keys[device.id] = mine;
    }
    profiles.push({ name, keys });
  }
  profiles.sort((a, b) => Object.keys(old).indexOf(a.name) - Object.keys(old).indexOf(b.name));
  return { schemaVersion: SCHEMA, activeProfile: active, settings: raw.settings, devices: [...devices.values()], profiles };
}

// The old numbers were places in the palette of the Launchpad; the four that the manual names are kept.
const oldColor = (n) => ({ 5: 'red', 13: 'yellow', 19: 'lime', 21: 'lime', 45: 'blue' })[n] || undefined;

function oldDevice(oldId, d) {
  const [vid, pid, name = 'Pad'] = oldId.split(':');
  const [layoutId] = OLD_LAYOUTS[d.layoutId] || ['custom'];
  const base = { name: name.replace(/_/g, ' '), layoutId, custom: { cols: 4, rows: 4, knobs: 0 }, bindings: {} };
  if (vid === 'ffff' && pid === '0001') return { ...base, id: midiId(name), kind: 'midi', port: name.replace(/_/g, ' ') };
  return { ...base, id: `hid:${vid}:${pid}`, kind: 'hid', vid: parseInt(vid, 16), pid: parseInt(pid, 16), container: '' };
}

const midiId = (port) => `midi:${String(port).replace(/[^\w.-]+/g, '_').slice(0, 60)}`;

// ---- questions ------------------------------------------------------------------------------------------------------
const activeProfile = (config) => config.profiles.find((p) => p.name === config.activeProfile);
const device = (config, id) => config.devices.find((d) => d.id === id) || null;
const keyOf = (config, deviceId, tile) => (activeProfile(config).keys[deviceId] || {})[tile] || null;
const codeOf = (dev, tile) => Object.keys(dev.bindings).find((c) => dev.bindings[c].tile === tile) || null;

/** What a code means on this pad: {tile, text} or null. Keys that the chosen picture does not have mean nothing. */
function bindingOf(dev, code) {
  const b = Object.hasOwn(dev.bindings, code) ? dev.bindings[code] : null;
  return b && layouts.layoutOf(dev).tiles.some((t) => t.id === b.tile) ? b : null;
}

/**
 * Which configured device is this one? The same USB socket first, then the only free one of the same kind: a pad may
 * move to another socket. Two free pads of the same kind cannot be told apart: null, the user decides.
 */
function match(config, found, taken = new Set()) {
  if (found.kind === 'midi') return config.devices.find((d) => d.kind === 'midi' && d.id === midiId(found.port)) || null;
  const same = config.devices.filter((d) => d.kind === 'hid' && d.vid === found.vid && d.pid === found.pid);
  const exact = same.find((d) => d.container && d.container === found.container);
  if (exact) return exact;
  const free = same.filter((d) => !taken.has(d.id));
  return free.length === 1 ? free[0] : null;
}

// ---- changes (each works on the given configuration and throws ModelError instead of doing half of it) ---------------
function needDevice(config, id) {
  const d = device(config, id);
  if (!d) throw new ModelError('This pad is no longer in the list');
  return d;
}
function needTile(dev, tile) {
  if (!layouts.layoutOf(dev).tiles.some((t) => t.id === tile)) throw new ModelError('This key does not exist on the pad');
}

function addDevice(config, found, { name, layoutId, custom } = {}) {
  if (config.devices.length >= LIMITS.devices) throw new ModelError('No more than {n} pads', { n: LIMITS.devices });
  let id;
  if (found.kind === 'midi') {
    id = midiId(found.port);
    if (device(config, id)) throw new ModelError('This pad is already in the list');
  } else {
    const base = `hid:${found.vid.toString(16).padStart(4, '0')}:${found.pid.toString(16).padStart(4, '0')}`;
    id = base;
    for (let n = 2; device(config, id); n++) id = `${base}#${n}`;
  }
  const dev = cleanDevice({ ...found, id, name: name || found.name, layoutId: layoutId || layouts.suggest(found), custom });
  const leds = layouts.layoutOf(dev).leds;
  if (leds) dev.bindings = factoryKeys(leds);
  config.devices.push(dev);
  return id;
}

/** The keys of a Launchpad as its maker numbers them. */
const factoryKeys = (leds) => Object.fromEntries(Object.entries(launchpadKeys(leds)).map(([code, tile]) => [code, { tile, text: codeText(code) }]));
/** Nothing learned by hand: no keys, or exactly those of one of the models. */
const untouched = (bindings) => [{}, factoryKeys('mk1'), factoryKeys('mk3')].some((f) => Object.keys(f).length === Object.keys(bindings).length && Object.keys(f).every((c) => bindings[c] && bindings[c].tile === f[c].tile));

/** New name or layout. Commands of tiles that the new layout does not have are kept and come back with the old layout. */
function updateDevice(config, id, { name, layoutId, custom, container } = {}) {
  const dev = needDevice(config, id);
  if (name !== undefined) dev.name = line(name, LIMITS.label) || dev.name;
  if (custom !== undefined) dev.custom = layouts.customSize(custom);
  if (container !== undefined && dev.kind === 'hid') dev.container = socket(container);
  if (layoutId !== undefined) {
    if (layoutId !== 'custom' && !layouts.byId(layoutId)) throw new ModelError('Unknown layout');
    const before = layouts.layoutOf(dev).leds;
    dev.layoutId = layoutId;
    const { leds } = layouts.layoutOf(dev);
    // another model numbers its keys in another way: what was known would fire other keys
    if (leds && leds !== before && (before || untouched(dev.bindings))) dev.bindings = factoryKeys(leds);
  }
}

function removeDevice(config, id) {
  needDevice(config, id);
  config.devices = config.devices.filter((d) => d.id !== id);
  for (const p of config.profiles) delete p.keys[id];
}

/** One code belongs to one tile and one tile has one code. */
function bind(config, id, tile, code, name) {
  const dev = needDevice(config, id);
  needTile(dev, tile);
  if (!validCode(code)) throw new ModelError('This signal cannot be learned');
  const before = dev.bindings[code] && dev.bindings[code].tile !== tile ? dev.bindings[code].tile : null;
  unbind(config, id, tile);
  dev.bindings[code] = { tile, text: line(name, 60) || codeText(code) };
  return before;
}

function unbind(config, id, tile) {
  const dev = needDevice(config, id);
  for (const code of Object.keys(dev.bindings)) if (dev.bindings[code].tile === tile) delete dev.bindings[code];
}

function setKey(config, id, tile, raw) {
  needTile(needDevice(config, id), tile);
  const keys = (activeProfile(config).keys[id] ||= {});
  const key = cleanKey(raw);
  if (key) keys[tile] = key; else delete keys[tile];
}

/** Changes some fields of a key, the others stay as they are now. */
function patchKey(config, id, tile, part) { setKey(config, id, tile, { ...keyOf(config, id, tile), ...(isObject(part) ? part : {}) }); }

/** The commands of two tiles change places; the learned codes stay with the real keys. */
function swapKeys(config, id, a, b) {
  const ka = keyOf(config, id, a);
  const kb = keyOf(config, id, b);
  setKey(config, id, a, kb);
  setKey(config, id, b, ka);
}

function setColor(config, id, tiles, field, color) {
  if (field !== 'color' && field !== 'pushColor') throw new ModelError('This key does not exist on the pad');
  for (const t of tiles) patchKey(config, id, t, { [field]: color });
}

function profileName(config, name, except) {
  const clean = line(name, LIMITS.name);
  if (!clean) throw new ModelError('Please enter a name');
  if (config.profiles.some((p) => p.name === clean && p.name !== except)) throw new ModelError('The name {name} is already taken', { name: clean });
  return clean;
}

function addProfile(config, name, copy = true) {
  if (config.profiles.length >= LIMITS.profiles) throw new ModelError('No more than {n} profiles', { n: LIMITS.profiles });
  const clean = profileName(config, name);
  config.profiles.push({ name: clean, keys: copy ? clone(activeProfile(config).keys) : {} });
  config.activeProfile = clean;
}

function renameProfile(config, from, to) {
  const p = config.profiles.find((x) => x.name === from);
  if (!p) throw new ModelError('There is no profile {name}', { name: from });
  const clean = profileName(config, to, from);
  p.name = clean;
  if (config.activeProfile === from) config.activeProfile = clean;
  // keys that switch to this profile follow
  for (const q of config.profiles) for (const keys of Object.values(q.keys)) for (const k of Object.values(keys)) if (k.profile === from) k.profile = clean;
}

function removeProfile(config, name) {
  if (config.profiles.length < 2) throw new ModelError('The last profile cannot be deleted');
  if (!config.profiles.some((p) => p.name === name)) throw new ModelError('There is no profile {name}', { name });
  config.profiles = config.profiles.filter((p) => p.name !== name);
  if (config.activeProfile === name) config.activeProfile = config.profiles[0].name;
}

function switchProfile(config, name) {
  if (!config.profiles.some((p) => p.name === name)) throw new ModelError('There is no profile {name}', { name });
  config.activeProfile = name;
}

function setSettings(config, change) { config.settings = cleanSettings({ ...config.settings, ...change }); }

// ---- profile files --------------------------------------------------------------------------------------------------
/** A profile with the pads it needs, so that it works on another computer. */
function exportProfile(config, name) {
  const p = config.profiles.find((x) => x.name === name);
  if (!p) throw new ModelError('There is no profile {name}', { name });
  return { bumblebxxfire: 2, schemaVersion: SCHEMA, profile: clone(p), devices: clone(config.devices.filter((d) => p.keys[d.id])).map((d) => ({ ...d, container: '' })) };
}

/** Adds the profile (name made unique) and the pads that are not there yet. Returns the name. */
function importProfile(config, doc) {
  if (!isObject(doc) || (doc.bumblebxxfire !== 1 && doc.bumblebxxfire !== 2)) throw new ModelError('This is not a profile of BumbleBXXFire');
  const old = doc.bumblebxxfire === 1;
  if (old ? !isObject(doc.data) : !Number.isInteger(doc.schemaVersion)) throw new ModelError('This is not a profile of BumbleBXXFire');
  const wanted = line(old ? doc.profile : isObject(doc.profile) && doc.profile.name, LIMITS.name) || 'Import';
  const source = load(old
    ? { version: 2, activeProfile: wanted, profiles: { [wanted]: doc.data } }
    : { schemaVersion: doc.schemaVersion, activeProfile: wanted, devices: doc.devices, profiles: [doc.profile] });
  if (config.profiles.length >= LIMITS.profiles) throw new ModelError('No more than {n} profiles', { n: LIMITS.profiles });
  const missing = source.devices.filter((d) => !device(config, d.id));
  if (config.devices.length + missing.length > LIMITS.devices) throw new ModelError('No more than {n} pads', { n: LIMITS.devices });
  let name = wanted;
  for (let n = 2; config.profiles.some((p) => p.name === name); n++) name = `${wanted.slice(0, LIMITS.name - 1 - String(n).length)}-${n}`;
  config.devices.push(...missing);
  config.profiles.push({ name, keys: activeProfile(source).keys });
  config.activeProfile = name;
  return name;
}

module.exports = {
  SCHEMA, LIMITS, GUARDS, LANGUAGES, ModelError, empty, load, checkBackup, cleanKey, midiId, activeProfile, device, keyOf, codeOf, bindingOf, match, addDevice, updateDevice, removeDevice,
  bind, unbind, setKey, patchKey, swapKeys, setColor, addProfile, renameProfile, removeProfile, switchProfile, setSettings, exportProfile, importProfile,
};
