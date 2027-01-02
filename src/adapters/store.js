'use strict';
// The configuration file. Written beside and renamed, so a crash or a full disk leaves the old file whole; the version
// before is kept as .bak. A damaged file is put aside, never overwritten.
const fs = require('node:fs');
const path = require('node:path');
const model = require('../core/model');

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** On Windows a virus scanner or a backup may hold a file for a moment. */
function patient(work) {
  for (let n = 0; ; n++) {
    try { return work(); } catch (error) {
      if (n >= 8 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      pause(10 * (n + 1));
    }
  }
}

function writeFile(file, text, io = fs) {
  io.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.part`;
  io.writeFileSync(part, text, { flush: true });
  patient(() => io.renameSync(part, file));
}

class Store {
  constructor(file, { io = fs, now = () => new Date() } = {}) { Object.assign(this, { file, io, now, backup: `${file}.bak`, last: null }); }

  read(file) {
    let text;
    try { text = patient(() => this.io.readFileSync(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    return { text, data: model.load(JSON.parse(text.replace(/^\uFEFF/, ''))) };
  }

  /**
   * @returns {{config:object, notice:string|null}} notice: what the user should know (English key)
   * Throws when the file comes from a newer version or cannot be read at all: starting with an empty one would destroy it.
   */
  load() {
    let damaged = false;
    for (const file of [this.file, this.backup]) {
      let found;
      try { found = this.read(file); } catch (error) {
        if (!(error instanceof SyntaxError) && !(error instanceof model.ModelError)) throw error;
        if (error instanceof model.ModelError && /newer/.test(error.message)) throw error;
        damaged = true;
        if (file === this.file) this.putAside(file, 'damaged');
        continue;
      }
      if (!found) continue;
      const old = JSON.parse(found.text.replace(/^\uFEFF/, '')).schemaVersion !== model.SCHEMA;
      if (old && file === this.file) this.putAside(file, 'before-update');
      this.last = file === this.file && !old ? found.text : null;
      const notice = file !== this.file && !damaged ? 'The configuration file was missing. The backup of the last change is in use.' : damaged ? 'The configuration file was damaged. The backup of the last change is in use.' : old ? 'The configuration was taken over from an older version. Keys of keypads have to be learned once more.' : null;
      return { config: found.data, notice };
    }
    return { config: model.empty(), notice: damaged ? 'The configuration file was damaged and was put aside. You start with an empty one.' : null };
  }

  putAside(file, why) {
    const stamp = this.now().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    this.io.copyFileSync(file, file.replace(/\.json$/, '') + `.${why}-${stamp}.json`);
  }

  save(config) {
    const text = JSON.stringify(config, null, 2);
    if (text === this.last) return;
    if (this.last !== null) writeFile(this.backup, this.last, this.io);
    writeFile(this.file, text, this.io);
    this.last = text;
  }
}

module.exports = { Store, writeFile };
