'use strict';
// The configuration in use: every change is made on a copy, saved, and can be taken back.
const model = require('./model');

const UNDO = 30;

class Session {
  /** @param {object} config  @param {(config)=>void} save  throws when the file cannot be written; the change is then not made */
  constructor(config, save) { this.config = config; this.save = save; this.past = []; }

  /** Runs model[name](config, ...args). @param {boolean} undoable false for changes the user did not make as an edit */
  change(name, args = [], undoable = true) {
    const next = structuredClone(this.config);
    const result = model[name](next, ...args);
    this.replace(next, undoable);
    return result;
  }
  replace(next, undoable = true) {
    this.save(next);
    if (undoable) { this.past.push(this.config); if (this.past.length > UNDO) this.past.shift(); }
    this.config = next;
  }
  /** @returns {false|true|string} the name of the profile that changed, when it is not the one in use */
  undo() {
    const before = this.past.at(-1);
    if (!before) return false;
    // settings, the profile in use and the place where a pad is plugged in are no edits
    const now = this.config;
    const next = { ...structuredClone(before), settings: now.settings };
    if (next.profiles.some((p) => p.name === now.activeProfile)) next.activeProfile = now.activeProfile;
    for (const d of next.devices) { const same = now.devices.find((x) => x.id === d.id); if (same && d.kind === 'hid') d.container = same.container; }
    const old = (name) => JSON.stringify((now.profiles.find((p) => p.name === name) || {}).keys);
    const other = next.profiles.find((p) => p.name !== next.activeProfile && old(p.name) !== JSON.stringify(p.keys));
    this.save(next);
    this.past.pop();
    this.config = next;
    return other ? other.name : true;
  }
}

module.exports = { Session };
