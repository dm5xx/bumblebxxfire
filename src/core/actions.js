'use strict';
// Runs the command of a key: calls a URL or opens it in the browser. One call, one answer, never a second try: a
// repeated "toggle" would switch back.

const TIMEOUT_MS = 5000;
const MAX_ANSWER = 64 * 1024;
const PLACEHOLDERS = ['key', 'device', 'profile', 'label', 'time', 'count', 'value', 'percent'];
const PATTERN = new RegExp(`\\{(${PLACEHOLDERS.join('|')})\\}`, 'g');

/** Replaces {key} and so on. `escape` makes a value safe for the place it is put into. */
const expand = (text, vars, escape = String) => String(text || '').replace(PATTERN, (_, name) => escape(String(vars[name] ?? '')));

/** -> { url, auth } or null. fetch() refuses a login inside the URL, so it goes into a header. */
function parseUrl(text) {
  const raw = String(text || '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (!url.hostname) return null;
  let auth = null;
  if (url.username || url.password) {
    try { auth = `Basic ${Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString('base64')}`; } catch { return null; }
    url.username = '';
    url.password = '';
  }
  return { url: url.toString(), auth };
}

/** A URL for the screen and the log: without login and without the values of secret parameters. */
function maskUrl(text) {
  return String(text || '').replace(/^(https?:\/\/)[^/?#@]*@/i, '$1***@').replace(/([?&](?:[\w-]*(?:token|password|passwd|pwd|secret|key|auth)[\w-]*)=)[^&#]+/gi, '$1***');
}

const jsonText = (v) => JSON.stringify(v).slice(1, -1);
const isJson = (body) => /^\s*[[{]/.test(body);

async function readSome(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const parts = [];
  for (let size = 0; size < MAX_ANSWER;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(parts).toString('utf8');
    parts.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return ''; // too long to be the short answer of a device
}

/** Devices may refuse with HTTP 200: caesar says {"Status": "Rejected"}, others {"ok": false}. */
function refused(body) {
  if (!/^\s*\{/.test(body)) return false;
  try {
    const a = JSON.parse(body);
    return a.Status === 'Rejected' || a.ok === false;
  } catch { return false; }
}

/** The reason behind fetch()'s "fetch failed" as a text of the translation. */
function reason(error) {
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'No answer within 5 seconds';
  const code = (error.cause && error.cause.code) || error.code;
  return { ECONNREFUSED: 'Nobody answers at this address (is the program running?)', ENOTFOUND: 'This name is not known in the network', EAI_AGAIN: 'This name is not known in the network',
    EHOSTUNREACH: 'The device cannot be reached', ENETUNREACH: 'The device cannot be reached', ETIMEDOUT: 'The device cannot be reached', UND_ERR_CONNECT_TIMEOUT: 'The device cannot be reached',
    ECONNRESET: 'The device closed the connection', UND_ERR_SOCKET: 'The device closed the connection' }[code] || (code ? `Error ${code}` : 'The call failed');
}

/** Windows may never answer when no browser is set up: the key must not stay busy. */
function within(promise, ms) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('late'), { name: 'TimeoutError' })), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * @param {object} key   the stored key {mode, url, method, body}
 * @param {object} vars  values of the placeholders
 * @param {{fetch?:Function, openExternal:Function, now?:Function, timeout?:number}} io
 * @returns {Promise<{ok:boolean, url:string, status:number, error:string|null, ms:number}>} never rejects
 */
async function run(key, vars, { fetch: call = fetch, openExternal, now = Date.now, timeout = TIMEOUT_MS }) {
  const started = now();
  const raw = expand(key.url, vars, encodeURIComponent);
  const result = (ok, error = null, status = 0) => ({ ok, url: maskUrl(raw), status, error, ms: now() - started });
  const target = parseUrl(raw);
  if (!target) return result(false, 'The address is not a valid http:// or https:// address');
  try {
    if (key.mode === 'open') {
      await within(openExternal(raw.trim()), timeout);
      return result(true);
    }
    const headers = { connection: 'close' }; // small devices drop idle connections: the next call would fail
    if (target.auth) headers.authorization = target.auth;
    const init = { method: key.method === 'POST' ? 'POST' : 'GET', headers, redirect: 'follow', signal: AbortSignal.timeout(timeout) };
    if (init.method === 'POST') {
      const json = isJson(key.body || '');
      init.body = expand(key.body, vars, json ? jsonText : String);
      headers['content-type'] = json ? 'application/json' : 'text/plain; charset=utf-8';
    }
    const response = await call(target.url, init);
    const answer = await readSome(response);
    if (!response.ok) return result(false, `HTTP ${response.status}`, response.status);
    return refused(answer) ? result(false, 'The device refused the command', response.status) : result(true, null, response.status);
  } catch (error) {
    return result(false, reason(error));
  }
}

module.exports = { run, expand, parseUrl, maskUrl, PLACEHOLDERS, TIMEOUT_MS };
