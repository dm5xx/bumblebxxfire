'use strict';
// Draws a pad as it looks on the desk, from its layout. Used everywhere a pad has to be recognised instead of read.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const s = (tag, props, ...children) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props || {})) if (v !== undefined && v !== null) el.setAttribute(k, v); el.append(...children.flat().filter(Boolean)); return el; };
  const C = 44; // one cell

  /** Layout of an own size {cols, rows, knobs}, the same as custom() in core/layouts.js. */
  BX.ownLayout = ({ cols, rows, knobs }) => {
    const top = knobs ? 1 : 0;
    return { id: 'custom', name: 'Own layout', cols: Math.max(cols, knobs), rows: rows + top, tiles: [
      ...Array.from({ length: knobs }, (_, n) => ['l', 'p', 'r'].map((p) => ({ id: `n${n}${p}`, x: n, y: 0, knob: n, part: { l: 'left', p: 'push', r: 'right' }[p] }))).flat(),
      ...Array.from({ length: cols * rows }, (_, i) => ({ id: `k${i}`, x: i % cols, y: Math.floor(i / cols) + top, part: 'key' }))] };
  };

  /** @param {object} l layout  @param {{mark?:string, done?:Set<string>, colors?:object}} o mark: tile that is asked for, done: learned tiles */
  BX.picture = (l, { mark = null, done = new Set(), colors = {} } = {}) => {
    const w = l.cols * C + 20, h = l.rows * C + 20;
    const parts = [s('rect', { x: 2, y: 2, width: w - 4, height: h - 4, rx: 12, class: 'body' })];
    if (l.lcd) parts.push(s('rect', { x: 12 + l.lcd.x * C, y: 12 + l.lcd.y * C, width: l.lcd.w * C - 4, height: l.lcd.h * C - 4, rx: 5, class: 'screen' }), s('path', { d: `M${20 + l.lcd.x * C} ${l.lcd.h * C - 2}l${C} -14 ${C / 2} 8 ${C} -16`, class: 'line' }));
    const knobs = new Map();
    for (const t of l.tiles) {
      const cx = 10 + t.x * C + C / 2, cy = 10 + t.y * C + C / 2;
      const state = `${t.id === mark ? ' mark' : ''}${done.has(t.id) ? ' done' : ''}`;
      if (t.knob !== undefined) {
        const k = knobs.get(t.knob) || { cx, cy, r: t.big ? 25 : 17, all: [], mark: null };
        k.all.push(t);
        if (t.id === mark) k.mark = t.part;
        knobs.set(t.knob, k);
        continue;
      }
      const fill = colors[t.id] ? { style: `fill:${colors[t.id]}` } : {};
      parts.push(t.part === 'round' ? s('circle', { cx, cy, r: 14, class: `cap${state}`, ...fill })
        : s('rect', { x: cx - 19, y: cy - 19, width: 38, height: 38, rx: l.midi ? 3 : 7, class: `cap${t.screen ? ' screen' : ''}${state}`, ...fill }));
      if (done.has(t.id) && t.id !== mark) parts.push(s('path', { d: `M${cx - 8} ${cy}l6 6 11 -12`, class: 'tick' }));
    }
    for (const k of knobs.values()) {
      const ready = k.all.every((t) => done.has(t.id));
      parts.push(s('circle', { cx: k.cx, cy: k.cy, r: k.r, class: `knob${k.mark ? ' mark' : ''}${ready ? ' done' : ''}` }), s('path', { d: `M${k.cx} ${k.cy - k.r + 11}v-9`, class: 'pointer' }));
      if (k.mark === 'left' || k.mark === 'right') {
        const d = k.mark === 'left' ? -1 : 1; // an arrow round the knob in the direction to turn
        parts.push(s('path', { d: `M${k.cx - (k.r - 2) * d} ${k.cy - k.r + 2}A${k.r + 4} ${k.r + 4} 0 0 ${d > 0 ? 1 : 0} ${k.cx + (k.r + 3) * d} ${k.cy + 6}m${-8 * d} -7l${8 * d} 8 ${5 * d} -10`, class: 'turn' }));
      }
      if (k.mark === 'push') parts.push(s('circle', { cx: k.cx, cy: k.cy, r: 6, class: 'push' }));
    }
    return s('svg', { viewBox: `0 0 ${w} ${h}`, class: 'pad', role: 'img', 'aria-hidden': 'true', style: `--w:${w}px` }, parts);
  };
})();
