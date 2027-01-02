'use strict';
// The Windows calls behind rawinput.js (user32, hid, cfgmgr32) through koffi. 64-bit Windows only.
const FAILED = 0xffffffff;
const RIDI_DEVICENAME = 0x20000007;
const RIDI_DEVICEINFO = 0x2000000b;
const CR_SUCCESS = 0;

/** "{8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c}", 2 -> DEVPROPKEY */
function propertyKey(guid, pid) {
  const h = guid.replace(/[{}-]/g, '');
  const b = Buffer.alloc(20);
  b.writeUInt32LE(parseInt(h.slice(0, 8), 16), 0);
  b.writeUInt16LE(parseInt(h.slice(8, 12), 16), 4);
  b.writeUInt16LE(parseInt(h.slice(12, 16), 16), 6);
  Buffer.from(h.slice(16), 'hex').copy(b, 8);
  b.writeUInt32LE(pid, 16);
  return b;
}
const CONTAINER_ID = propertyKey('{8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c}', 2);
const BUILT_IN = '0000000000000000ffffffffffffffff'; // everything built into the computer shares this one
const wide = (s) => Buffer.from(`${s}\0`, 'utf16le');
const narrow = (b) => b.toString('utf16le').replace(/\0[\s\S]*$/, '').trim();

/** \\?\HID#VID_1189&PID_8890&MI_00#7&39d9cfc&0&0000#{guid} -> HID\VID_1189&PID_8890&MI_00\7&39d9cfc&0&0000 */
const instanceId = (path) => path.replace(/^\\\\[?.]\\/, '').replace(/#\{[^}]*\}.*$/, '').replace(/#/g, '\\');

function create() {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const hid = koffi.load('hid.dll');
  const cfg = koffi.load('cfgmgr32.dll');
  const kernel = koffi.load('kernel32.dll');
  const Register = user32.func('__stdcall', 'RegisterRawInputDevices', 'int', ['void *', 'uint32', 'uint32']);
  const GetData = user32.func('__stdcall', 'GetRawInputData', 'uint32', ['intptr_t', 'uint32', 'void *', 'void *', 'uint32']);
  const GetList = user32.func('__stdcall', 'GetRawInputDeviceList', 'uint32', ['void *', 'void *', 'uint32']);
  const GetInfo = user32.func('__stdcall', 'GetRawInputDeviceInfoW', 'uint32', ['intptr_t', 'uint32', 'void *', 'void *']);
  const Locate = cfg.func('__stdcall', 'CM_Locate_DevNodeW', 'uint32', ['void *', 'void *', 'uint32']);
  const GetProperty = cfg.func('__stdcall', 'CM_Get_DevNode_PropertyW', 'uint32', ['uint32', 'void *', 'void *', 'void *', 'void *', 'uint32']);
  const CreateFile = kernel.func('__stdcall', 'CreateFileW', 'intptr_t', ['void *', 'uint32', 'uint32', 'void *', 'uint32', 'uint32', 'intptr_t']);
  const CloseHandle = kernel.func('__stdcall', 'CloseHandle', 'int', ['intptr_t']);
  const GetProduct = hid.func('__stdcall', 'HidD_GetProductString', 'uint8', ['intptr_t', 'void *', 'uint32']);
  const size = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const known = new Map(); // path -> what never changes about it

  function container(path) {
    const node = Buffer.alloc(4);
    if (Locate(node, wide(instanceId(path)), 0) !== CR_SUCCESS) return null; // not ready yet: asked again at the next look
    const out = Buffer.alloc(16);
    if (GetProperty(node.readUInt32LE(0), CONTAINER_ID, Buffer.alloc(4), out, size(16), 0) !== CR_SUCCESS) return null;
    return out.toString('hex') === BUILT_IN ? '' : out.toString('hex');
  }
  function product(path) { // opening without read or write access is allowed for keyboards, too
    const handle = CreateFile(wide(path), 0, 3, null, 3, 0, 0);
    if (Number(handle) === -1) return '';
    try {
      const out = Buffer.alloc(254);
      return GetProduct(handle, out, out.length) ? narrow(out) : '';
    } finally { CloseHandle(handle); }
  }
  function describe(handle, type) {
    const n = size(0);
    GetInfo(handle, RIDI_DEVICENAME, null, n);
    const name = Buffer.alloc(2 * n.readUInt32LE(0) + 2);
    if (!n.readUInt32LE(0) || GetInfo(handle, RIDI_DEVICENAME, name, n) === FAILED) return null;
    const path = narrow(name);
    if (known.has(path)) return known.get(path);
    const info = Buffer.alloc(32);
    info.writeUInt32LE(32, 0);
    if (GetInfo(handle, RIDI_DEVICEINFO, info, size(32)) === FAILED) return null;
    const ids = /VID[_&](?:[0-9a-f]{4}(?=[0-9a-f]{4}))?([0-9a-f]{4}).*?PID[_&]([0-9a-f]{4})/i.exec(path); // Bluetooth: VID&0002054c_PID&09cc
    const place = container(path);
    const d = {
      path, container: place || '', name: product(path), vid: ids ? parseInt(ids[1], 16) : 0, pid: ids ? parseInt(ids[2], 16) : 0,
      page: type === 1 ? 1 : info.readUInt16LE(20), usage: type === 1 ? 6 : info.readUInt16LE(22),
    };
    if (place !== null) known.set(path, d);
    return d;
  }

  return {
    devices() {
      const count = size(0);
      GetList(null, count, 16);
      const list = Buffer.alloc(16 * (count.readUInt32LE(0) + 8)); // room for one that is plugged in right now
      const n = GetList(list, size(list.length / 16), 16);
      if (n === FAILED) throw new Error('GetRawInputDeviceList failed');
      const out = [];
      for (let i = 0; i < n; i++) {
        const handle = list.readBigInt64LE(16 * i);
        const type = list.readUInt32LE(16 * i + 8);
        const d = type === 0 ? null : describe(handle, type); // 0 = mouse
        if (d) out.push({ handle: String(handle), ...d });
      }
      for (const path of known.keys()) if (!out.some((d) => d.path === path)) known.delete(path);
      return out;
    },
    register(page, usage, flags, hwnd) {
      const r = Buffer.alloc(16);
      r.writeUInt16LE(page, 0);
      r.writeUInt16LE(usage, 2);
      r.writeUInt32LE(flags, 4);
      if (hwnd) hwnd.copy(r, 8);
      return Boolean(Register(r, 1, 16));
    },
    read(lParam, command) {
      const handle = lParam.readBigInt64LE(0);
      const n = size(0);
      if (GetData(handle, command, null, n, 24) === FAILED || !n.readUInt32LE(0)) return null;
      const out = Buffer.alloc(n.readUInt32LE(0));
      return GetData(handle, command, out, n, 24) === FAILED ? null : out;
    },
  };
}

module.exports = { create, instanceId, propertyKey };
