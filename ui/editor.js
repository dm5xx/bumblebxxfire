'use strict';
// The form beside the pads: what the chosen key does. Every field saves itself when it is left; "Undo" takes it back.
(() => {
  const { S, h, t, draw, call, change, key, codeOf } = BX;

  async function save(part) {
    const { id, tile } = S.picked;
    await change('setKey', id, tile, { ...key(id, tile), ...part });
  }
  async function clear() {
    if (!S.picked || !key(S.picked.id, S.picked.tile)) return;
    if (await change('setKey', S.picked.id, S.picked.tile, null) !== undefined) BX.toast(t('Key cleared'), { undo: true });
  }
  function copy() { const k = S.picked && key(S.picked.id, S.picked.tile); if (k) { S.clip = structuredClone(k); BX.toast(t('Copied')); render(); } }
  async function paste() { if (S.picked && S.clip && await change('setKey', S.picked.id, S.picked.tile, S.clip) !== undefined) BX.toast(t('Pasted'), { undo: true }); }

  const field = (label, input, hint) => { const el = h('div.f', null, h('label', null, label), input, hint && h('div.hint', null, hint)); input.id ||= `f-${label}`; el.firstChild.htmlFor = input.id; return el; };
  // a text belongs to one key in one profile, whatever is chosen meanwhile
  const owner = () => `${S.snap.activeProfile}|${S.picked.id}|${S.picked.tile}`;
  const typed = (name) => (e) => { if (e.target.dataset.of === owner()) save({ [name]: e.target.value }); };
  const input = (name, k, props) => h('input', { 'data-f': name, 'data-of': owner(), id: `f-${name}`, value: k[name] || '', spellcheck: 'false', onchange: typed(name), ...props });
  const choice = (name, value, options, onchange) => h('select', { 'data-f': name, id: `f-${name}`, onchange: (e) => onchange(e.target.value) }, options.map(([v, label]) => { const o = h('option', { value: String(v) }, label); o.selected = String(v) === String(value); return o; }));

  function swatches(label, name, value, save1, none) {
    const one = (color, title, text = '') => h('button', { type: 'button', role: 'radio', title, 'aria-label': title, 'data-f': `${name} ${color}`, 'aria-checked': String((value || '') === color), style: color ? { '--c': S.colors[color] } : null, onclick: () => save1(name, color) }, text);
    return h('div.f', null, h('span', null, label), h('div.sw', { role: 'radiogroup', 'aria-label': label }, one('', none, '✕'), Object.keys(S.colors).map((c) => one(c, t(c)))));
  }

  const goodUrl = (u) => { try { return !u || (/^https?:\/\//i.test(u) && Boolean(new URL(u.replace(/\{\w+\}/g, '1')).hostname)); } catch { return false; } };

  /** Everything that is not needed every day. */
  function more(dev, k) {
    const mode = k.mode || 'http';
    const code = codeOf(dev, S.picked.tile) || '';
    const wrong = !goodUrl(k.url);
    const url = mode !== 'profile' && input('url', k, { maxlength: S.limits.url, 'aria-invalid': String(wrong) });
    if (url) url.classList.toggle('wrong', wrong);
    const el = h('details', null, h('summary', null, t('More options')), h('div.form', null,
      url && field(t('Address (URL)'), url), url && wrong && h('div.msg', null, t('The address must start with http:// or https://')),
      h('label.chk', null, h('input', { type: 'checkbox', 'data-f': 'confirm', checked: k.confirm === true, onchange: (e) => save({ confirm: e.target.checked }) }), t('Fire only after a second press (for dangerous things)')),
      mode === 'http' && field(t('Method'), choice('method', k.method || 'GET', [['GET', 'GET'], ['POST', 'POST']], (v) => save({ method: v }))),
      mode === 'http' && k.method === 'POST' && field(t('Text to send (body)'), h('textarea', { 'data-f': 'body', 'data-of': owner(), id: 'f-body', maxlength: S.limits.body, value: k.body || '', spellcheck: 'false', onchange: typed('body') }), t('Starts with { or [: sent as JSON')),
      mode === 'http' && !k.confirm && /^[cb]\d+:\d+$/.test(code) && field(t('Fires'), choice('trigger', k.trigger || 'press', [['press', t('when pressed')], ['value', t('while turned, with {value}', { value: '{value}' })]], (v) => save({ trigger: v }))),
      guards(k), url && h('div.hint', null, `${t('Placeholders:')} ${S.placeholders.map((p) => `{${p}}`).join(' ')}`)));
    el.open = S.more || wrong;
    el.addEventListener('toggle', () => { S.more = el.open; });
    return el;
  }
  const guards = (k) => field(t('Ignore a second press for'), choice('guard', k.guard ?? '', [['', t('automatic (0.1 s)')], ...S.guards.map((g) => [g, g ? `${(g / 1000).toLocaleString(S.language)} s` : t('never')])], (v) => save({ guard: v === '' ? undefined : Number(v) })));

  function many(dev) {
    const color = (name, value) => change('setColor', dev.id, [...S.set], name, value);
    return [h('h2', null, t('{n} keys', { n: S.set.size })), h('div.form', null, swatches(t('Colour'), 'color', undefined, color, t('No colour')),
      dev.layout.leds && swatches(t('Light while pressed'), 'pushColor', undefined, color, t('White')),
      h('div.row', null, h('button.x', { disabled: !dev.online, onclick: () => call('learn', dev.id, dev.layout.tiles.map((x) => x.id).filter((x) => S.set.has(x))) }, t('Learn these keys'))))];
  }

  function render() {
    const box = BX.$('editor');
    if (!box || !S.picked) return;
    const { id, tile } = S.picked;
    const dev = BX.device(id);
    if (S.set.size > 1) { draw(box, many(dev)); return; }
    const k = key(id, tile) || {};
    const code = codeOf(dev, tile);
    const one = (name, value) => save({ [name]: value });
    const learned = h('div.f', null, h('span', null, t('Real key')), h('div.row', null, h('span', { class: code ? 'b ok' : 'b warn' }, code ? dev.bindings[code].text : t('Not learned yet')),
      h('button.x.s', { id: 'learn', disabled: !dev.online, title: dev.online ? null : t('Plug the pad in first'), onclick: () => call('learn', id, [tile]) }, code ? t('Learn again') : t('Learn')),
      code && h('button.x.s', { id: 'forget', onclick: () => change('unbind', id, tile) }, t('Forget'))));
    const head = h('h2', null, BX.nameOf(id, tile), h('span.gap'), h('span.l', null, BX.partName(tile)));
    const where = [h('div.where', null, BX.picture(dev.layout, { mark: tile })), BX.dialogs.loud(dev, [tile])];
    if (!BX.pads.usable(k)) {
      draw(box, head, where, h('div.form', null, h('button.x.p.large', { id: 'what', onclick: BX.dialogs.what }, t('What should this key do?')), h('p.hint', null, t('Or press another key on the pad to choose it.')),
        h('div.row', null, h('button.x', { id: 'paste', disabled: !S.clip, onclick: paste, title: 'Ctrl+V' }, t('Paste'))), learned));
      return;
    }
    const does = { open: ['🌐', 'Opens a page'], profile: ['⇄', 'Changes to profile'] }[k.mode] || ['🔗', 'Calls an address'];
    draw(box, head, where, h('div.form', null,
      h('div.does', null, h('span.big', { 'aria-hidden': 'true' }, does[0]), h('div', null, h('b', null, t(does[1])), h('div.mono', null, k.mode === 'profile' ? k.profile : BX.pads.short(k))), h('button.x.s', { id: 'what', onclick: BX.dialogs.what }, t('Change'))),
      h('button.x.p.large', { id: 'test', onclick: () => call('fire', id, tile) }, `▶ ${t('Try it')}`),
      field(t('Name on the key'), input('label', k, { maxlength: S.limits.label, placeholder: BX.partName(tile) })),
      swatches(t('Colour'), 'color', k.color, one, t('No colour')),
      dev.layout.leds && swatches(t('Light while pressed'), 'pushColor', k.pushColor, one, t('White')),
      h('div.row', null, h('button.x', { id: 'copy', onclick: copy, title: 'Ctrl+C' }, t('Copy')), h('button.x', { id: 'paste', disabled: !S.clip, onclick: paste, title: 'Ctrl+V' }, t('Paste')), h('button.x.d', { id: 'clear', onclick: clear, title: t('Del') }, t('Clear'))),
      more(dev, k), learned));
  }

  BX.editor = { render, clear, copy, paste, goodUrl };
})();
