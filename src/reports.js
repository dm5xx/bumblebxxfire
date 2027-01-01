/* Turning a HID input report into a key code - pure functions, testable on the host. */

function hex(bytes, from, to) {
  const out = [];
  for (let i = from; i < to && i < bytes.length; i++) {
    out.push(bytes[i].toString(16).padStart(2, '0'));
  }
  return out.join(' ');
}

/**
 * @param {number[]} bytes    report payload (without the report id)
 * @param {number} reportId
 * @returns {{kind:string, code:string, what:string}|null}  null = nothing pressed / empty report
 *
 * Keyboard collections (usage page 0x01): byte0 = modifiers, byte1 = reserved, bytes 2.. = usage
 * codes.  Everything else is treated as a vendor report: report id + the first bytes are the code
 * (they are learned, not interpreted).
 */
function decode(bytes, reportId) {
  const len = bytes.length;
  const id = Number.isFinite(reportId) ? reportId : 0;

  if (len >= 3 && len <= 8 && bytes[1] === 0) {
    const mod = bytes[0];
    for (let i = 2; i < len; i++) {
      if (bytes[i]) {
        return {
          kind: 'keyboard',
          code: `k${mod}:${bytes[i]}`,
          what: `HID-Tastatur mod=0x${mod.toString(16)} usage=0x${bytes[i].toString(16)}`,
        };
      }
    }
    return null; // all keys released
  }

  if (len >= 2) {
    if (bytes.every((b) => b === 0)) return null; // idle / release report of a vendor collection
    return {
      kind: 'vendor',
      code: `r${id}:${hex(bytes, 0, 6)}`,
      what: `Report 0x${id.toString(16)}: ${hex(bytes, 0, Math.min(len, 12))} (${len} B)`,
    };
  }
  return null;
}

/** Short human line for the monitor: "k0:66   HID-Tastatur mod=0x0 usage=0x66" */
function describe(decoded, bytes) {
  if (!decoded) return `leer / Loslassen (${hex(bytes || [], 0, 8)})`;
  return `${decoded.code}   ${decoded.what}`;
}

module.exports = { decode, describe, hex };
