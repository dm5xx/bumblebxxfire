// Runs inside the recorded page: caption bar, mouse pointer, click ripple, highlight ring, and a mask for private paths.
// Everything lives in one popover, because only the top layer lies above an open <dialog>.
module.exports = function overlay({ captionHeight }) {
  if (window.__rec) return;
  const NS = 'http://www.w3.org/2000/svg';
  const box = document.createElement('div'), css = (e, s) => { e.style.cssText = s; return e; };
  box.popover = 'manual';
  css(box, 'position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;z-index:2147483647');
  const bar = css(document.createElement('div'), 'position:absolute;left:0;right:0;bottom:0;height:' + captionHeight + 'px;display:none;align-items:center;justify-content:center;text-align:center;background:#000;border-top:3px solid #32cd32;color:#fff;font:600 27px/1.25 "Segoe UI",system-ui,sans-serif;padding:0 36px;box-sizing:border-box;text-wrap:balance');
  const ring = css(document.createElement('div'), 'position:absolute;display:none;border:4px solid #ffb347;border-radius:12px;box-shadow:0 0 0 3px rgba(0,0,0,.55),0 0 22px 5px rgba(255,179,71,.55);box-sizing:border-box');
  const mouse = document.createElementNS(NS, 'svg');
  mouse.setAttribute('viewBox', '0 0 24 24');
  css(mouse, 'position:absolute;left:0;top:0;width:36px;height:36px;display:none;filter:drop-shadow(0 2px 3px #000)');
  const arrow = document.createElementNS(NS, 'path');
  arrow.setAttribute('d', 'M4 2 L4 19 L8.6 15 L11.6 22 L14.6 20.7 L11.7 13.9 L17.8 13.4 Z');
  arrow.setAttribute('fill', '#fff'); arrow.setAttribute('stroke', '#000'); arrow.setAttribute('stroke-width', '1.4');
  mouse.append(arrow); box.append(ring, bar, mouse); document.documentElement.append(box); box.showPopover();
  const raise = () => { box.hidePopover(); box.showPopover(); };
  let dialogs = 0, ringOn = null;
  const place = () => {
    const n = document.querySelectorAll('dialog[open]').length;
    if (n !== dialogs) { dialogs = n; raise(); }
    if (ringOn && ringOn.every(e => e.isConnected)) {
      const r = ringOn.map(e => e.getBoundingClientRect()), pad = 7, x = Math.min(...r.map(q => q.left)) - pad, y = Math.min(...r.map(q => q.top)) - pad;
      Object.assign(ring.style, { display: '', left: x + 'px', top: y + 'px', width: Math.max(...r.map(q => q.right)) + pad - x + 'px', height: Math.max(...r.map(q => q.bottom)) + pad - y + 'px' });
    } else ring.style.display = 'none';
    requestAnimationFrame(place);
  };
  place();
  // Folders of this PC.
  const clean = s => s.replace(/[A-Za-z]:\\(?:[^\\\n:*?\"<>|]+\\)+/g, '...\\');
  const mask = n => { for (const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); w.nextNode();) { const c = clean(w.currentNode.nodeValue); if (c !== w.currentNode.nodeValue) w.currentNode.nodeValue = c; } };
  new MutationObserver(l => { for (const m of l) mask(m.type === 'characterData' ? m.target.parentNode || document.body : m.target); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  mask(document.body);
  // What happens outside the computer (a radio transmits, a button is pressed) is shown as a sign.
  const sign = css(document.createElement('div'), 'position:absolute;display:none;font:700 20px/1 "Segoe UI",system-ui,sans-serif;padding:11px 18px;border-radius:10px;color:#000;box-shadow:0 0 0 3px #000,0 4px 14px #000');
  box.append(sign);
  const sheet = new CSSStyleSheet();
  const room = () => { sheet.replaceSync('body{padding-bottom:' + (captionHeight + 20) + 'px!important} #toasts{bottom:' + (captionHeight + 14) + 'px!important} dialog{margin-top:44px!important;margin-bottom:auto!important;max-height:calc(100vh - ' + (captionHeight + 64) + 'px)!important}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; };
  window.__rec = {
    room,
    caption: t => { bar.textContent = t; bar.style.display = t ? 'flex' : 'none'; },
    move: (x, y, ms) => { mouse.style.display = ''; mouse.style.transition = ms ? 'transform ' + ms + 'ms ease-in-out' : 'none'; mouse.style.transform = 'translate(' + (x - 6) + 'px,' + (y - 3) + 'px)'; },
    ripple: (x, y) => { const c = css(document.createElement('div'), 'position:absolute;left:' + (x - 30) + 'px;top:' + (y - 30) + 'px;width:60px;height:60px;border-radius:50%;border:5px solid #32cd32;box-sizing:border-box;background:rgba(50,205,50,.3)'); box.insertBefore(c, mouse); c.animate([{ transform: 'scale(.15)', opacity: 1 }, { transform: 'scale(1.1)', opacity: 0 }], 650).onfinish = () => c.remove(); },
    sign: (text, color, x, y) => { sign.style.display = text ? '' : 'none'; sign.textContent = text || ''; if (text) { Object.assign(sign.style, { background: color, left: x + 'px', top: y + 'px' }); sign.animate([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], 250); } },
    ring: els => { ringOn = els; },
    noMouse: () => { mouse.style.display = 'none'; },
  };
};
