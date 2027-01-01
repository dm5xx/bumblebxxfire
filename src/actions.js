/* Running a key's command: it is a URL. Two ways to use it.
 *
 *   "http"  - the URL is requested silently (default: GET, 5 s timeout). For local services:
 *             http://127.0.0.1:8080/... (OBS, SSA2, Home Assistant, Node-RED, ...)
 *   "open"  - the URL is opened in the default browser.
 *
 * Placeholders in the URL / body: {key} {device} {time} {count}
 */

const MAX_BODY_CHARS = 4096;
const TIMEOUT_MS = 5000;

function expand(text, vars) {
  return String(text == null ? '' : text)
    .slice(0, MAX_BODY_CHARS)
    .replace(/\{(key|device|time|count)\}/g, (_, name) => String(vars[name] == null ? '' : vars[name]));
}

function validUrl(text) {
  let url;
  try {
    url = new URL(text);
  } catch (error) {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url.toString();
}

/**
 * Run one key action.
 * @param {object} action {url, mode: 'http'|'open', method?: 'GET'|'POST', body?: string}
 * @param {object} vars   {key, device, time, count}
 * @param {(url:string)=>Promise<void>} openExternal  shell.openExternal
 */
async function run(action, vars, openExternal) {
  const started = Date.now();
  const raw = expand(action && action.url, vars);
  const url = validUrl(raw);
  if (!url) {
    return { ok: false, error: 'ungültige oder leere URL', ms: 0 };
  }
  const mode = action.mode === 'open' ? 'open' : 'http';

  if (mode === 'open') {
    try {
      await openExternal(url);
      return { ok: true, mode, url, status: 0, ms: Date.now() - started };
    } catch (error) {
      return { ok: false, mode, url, error: String(error && error.message), ms: Date.now() - started };
    }
  }

  const method = String(action.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const init = { method, signal: controller.signal, redirect: 'follow' };
    if (method === 'POST') {
      init.body = expand(action.body, vars);
      init.headers = { 'Content-Type': (action.contentType || 'application/json') };
    }
    const response = await fetch(url, init);
    // drain a little so the server is not left writing into a closed socket
    await response.text().catch(() => '');
    return {
      ok: response.ok,
      mode,
      url,
      status: response.status,
      ms: Date.now() - started,
    };
  } catch (error) {
    const aborted = error && error.name === 'AbortError';
    return {
      ok: false,
      mode,
      url,
      error: aborted ? `Zeitüberschreitung (${TIMEOUT_MS} ms)` : String(error && error.message),
      ms: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { run, validUrl, expand, TIMEOUT_MS };
