'use strict';
// Small helpers of the page. h() builds elements from text only: a name or an address can never become HTML.
const BX = (globalThis.BX = { S: { page: 'pads', picked: null, set: new Set(), status: new Map(), log: [], signals: [], learn: null, clip: null } });

BX.$ = (id) => document.getElementById(id);
BX.t = (text, values) => BXXF_I18N.translate(BX.S.language, text, values);

/** h('button.x.p', { onclick }, 'Text', child, ...) */
BX.h = (what, props, ...children) => {
  const [tag, ...classes] = what.split('.');
  const el = document.createElement(tag);
  if (classes.length) el.className = classes.join(' ');
  for (const [name, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'style') for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
    else if (name === 'value' || name === 'checked' || name === 'disabled') el[name] = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
};

/** Text that was carried over into a new field is no change for the browser: says so itself when the field is left. */
function keep(field, text) {
  const left = () => { if (BX.drawing) return; field.removeEventListener('blur', left); if (field.value === text) field.dispatchEvent(new Event('change', { bubbles: true })); };
  field.addEventListener('blur', left);
}

/** Draws a part of the page again without taking the cursor or half typed text away. */
BX.draw = (box, ...children) => {
  const active = document.activeElement;
  const id = active && box.contains(active) ? active.dataset.f || active.id : null;
  const typed = id && active.matches('input:not([type=checkbox]),textarea') ? { value: active.value, from: active.selectionStart, to: active.selectionEnd, was: active.defaultValue } : null;
  const scroll = box.scrollTop;
  BX.drawing = true; // taking a field off the page is no "left the field"
  box.replaceChildren(...children.flat().filter(Boolean));
  BX.drawing = false;
  box.scrollTop = scroll;
  if (!id) return;
  const again = [...box.querySelectorAll('[data-f],[id]')].find((e) => (e.dataset.f || e.id) === id);
  if (!again) return;
  again.focus({ preventScroll: true });
  if (typed && active.dataset.of === again.dataset.of && again.value !== typed.value) { again.value = typed.value; keep(again, typed.value); try { again.setSelectionRange(typed.from, typed.to); } catch { /* numbers have no selection */ } }
};

BX.toast = (text, { bad = false, undo = false } = {}) => {
  const el = BX.h(`div.toast${bad ? '.err' : ''}`, bad ? { role: 'alert' } : null, text, undo && BX.h('button.x.s', { onclick: () => { el.remove(); BX.undo(); } }, BX.t('Undo')));
  const box = BX.$('toasts');
  while (box.childElementCount >= 4) box.firstElementChild.remove();
  box.append(el);
  setTimeout(() => el.remove(), bad ? 9000 : 5000);
};

/** Asks the program. A refusal is shown and the answer is undefined. */
BX.call = async (name, ...args) => {
  const r = await window.bxxf.call(name, ...args);
  if (r.error) { BX.toast(BX.t(r.error, r.values), { bad: true }); return undefined; }
  return r.value === undefined ? null : r.value;
};
BX.change = (name, ...args) => BX.call('change', name, args);
BX.undo = async () => { const done = await BX.call('undo'); if (done) BX.toast(typeof done === 'string' ? BX.t('Undone in profile {name}', { name: done }) : BX.t('Undone')); };

BX.partName = (tile) => {
  const [, kind, n, turn] = /^([ktsn])(\d+)([lpr]?)$/.exec(tile);
  const number = Number(n) + 1;
  if (kind === 'n') return BX.t({ l: 'Knob {n} left', p: 'Knob {n} pressed', r: 'Knob {n} right' }[turn], { n: number });
  return BX.t({ k: 'Key {n}', t: 'Top {n}', s: 'Right {n}' }[kind], { n: number });
};
BX.device = (id) => BX.S.snap.devices.find((d) => d.id === id);
BX.key = (id, tile) => (BX.S.snap.keys[id] || {})[tile] || null;
BX.nameOf = (id, tile) => (BX.key(id, tile) || {}).label || BX.partName(tile);
BX.codeOf = (dev, tile) => Object.keys(dev.bindings).find((c) => dev.bindings[c].tile === tile);
BX.clock = (at) => new Date(at).toLocaleTimeString(BX.S.language === 'de' ? 'de-DE' : 'en-GB');
