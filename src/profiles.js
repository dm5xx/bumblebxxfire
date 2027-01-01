/* Key profiles: one config holds several named profiles, each with its own per-device bindings,
 * key settings (URL, colour, push colour).  Switching is instant – the pad is re-bound and the
 * Launchpad LEDs are refreshed.  Pure functions, testable on the host.
 *
 * config v2:
 *   { version: 2, activeProfile: "Standard",
 *     profiles: { "Standard": { devices: { "<vid:pid:name>": { layoutId, bindings, keys } } } } }
 */

const DEFAULT_PROFILE = 'Standard';
const MAX_NAME = 32;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/** Accepts a v1 config ({devices}) and returns a v2 config. */
function migrate(config) {
  const c = config && typeof config === 'object' ? config : {};
  if (c.profiles && typeof c.profiles === 'object' && c.activeProfile) {
    if (!c.profiles[c.activeProfile]) c.activeProfile = Object.keys(c.profiles)[0];
    return c;
  }
  const devices = c.devices && typeof c.devices === 'object' ? c.devices : {};
  return { version: 2, activeProfile: DEFAULT_PROFILE, profiles: { [DEFAULT_PROFILE]: { devices } } };
}

function names(config) {
  return Object.keys(config.profiles || {});
}

function active(config) {
  return config.activeProfile;
}

function devicesOf(config, name) {
  const profile = config.profiles[name || config.activeProfile];
  if (!profile) return null;
  if (!profile.devices) profile.devices = {};
  return profile.devices;
}

function switchTo(config, name) {
  if (!config.profiles[name]) return false;
  config.activeProfile = name;
  return true;
}

/** New profile: empty, or a copy of `copyFrom` ("duplicate"). */
function add(config, name, copyFrom) {
  const clean = String(name == null ? '' : name).trim().slice(0, MAX_NAME);
  if (!clean || config.profiles[clean]) return null;
  const source = copyFrom ? config.profiles[copyFrom] : null;
  config.profiles[clean] = source ? clone(source) : { devices: {} };
  config.activeProfile = clean;
  return clean;
}

function rename(config, from, to) {
  const clean = String(to == null ? '' : to).trim().slice(0, MAX_NAME);
  if (!clean || !config.profiles[from] || config.profiles[clean]) return null;
  const rebuilt = {};
  for (const [key, value] of Object.entries(config.profiles)) rebuilt[key === from ? clean : key] = value;
  config.profiles = rebuilt;
  if (config.activeProfile === from) config.activeProfile = clean;
  return clean;
}

function remove(config, name) {
  if (!config.profiles[name] || names(config).length <= 1) return false;
  delete config.profiles[name];
  if (config.activeProfile === name) config.activeProfile = names(config)[0];
  return true;
}

/** Portable JSON for export/import: {"bumblebxxfire":1,"profile":"Standard","data":{devices}}. */
function toFile(config, name) {
  const target = name || config.activeProfile;
  return JSON.stringify({ bumblebxxfire: 1, profile: target, data: clone(config.profiles[target]) }, null, 2);
}

/** Reads an exported file; returns {name, profile} or an Error message string. */
function fromFile(text) {
  let doc;
  try {
    doc = JSON.parse(String(text));
  } catch (error) {
    return { error: 'Datei ist kein JSON' };
  }
  if (!doc || doc.bumblebxxfire !== 1 || !doc.data || typeof doc.data !== 'object') {
    return { error: 'kein BumbleBXXFire-Profil' };
  }
  const name = String(doc.profile || 'Import').trim().slice(0, MAX_NAME) || 'Import';
  return { name, profile: doc.data };
}

/** Import a parsed profile under `name` (made unique with -2, -3 …). */
function importProfile(config, name, profile) {
  let clean = String(name || 'Import').trim().slice(0, MAX_NAME) || 'Import';
  let counter = 2;
  while (config.profiles[clean]) clean = `${String(name).slice(0, MAX_NAME - 3)}-${counter++}`;
  config.profiles[clean] = { devices: (profile && profile.devices) || {} };
  config.activeProfile = clean;
  return clean;
}

module.exports = {
  DEFAULT_PROFILE, MAX_NAME, migrate, names, active, devicesOf, switchTo, add, rename, remove,
  toFile, fromFile, importProfile,
};
