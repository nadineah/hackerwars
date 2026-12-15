// What looks wrong on the visible part of a page right now (one expression; run it in the page). Used by sweep.mjs after
// every hover, focus and click, so that tooltips, open menus, focused fields and side panels are checked, not only the
// page at rest. `__WW_LIGHT__` is replaced with true for a light theme, false for a dark one.
//   text   text whose contrast with what is painted under it is below WCAG AA (skips text on pictures and the account's
//          own event colours)
//   box    an opaque box of the wrong kind for the theme: a dark box on a light theme or a light one on a dark theme
//          (Google's own dark colours left over, a white panel on a dark theme)
//   frame  a visible frame from another site (no theme reaches inside it)
(() => {
  const LIGHT = __WW_LIGHT__;
  const parse = (s) => { const m = s && s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (t, u) => { const a = t[3]; return [t[0] * a + u[0] * (1 - a), t[1] * a + u[1] * (1 - a), t[2] * a + u[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const rgb = (c) => `rgb(${c.slice(0, 3).map(Math.round).join(',')})`;
  const pictures = new Set(['IMG', 'VIDEO', 'CANVAS', 'PICTURE', 'IFRAME', 'svg']);
  // the account's own colours (events, calendar colour swatches, profile pictures) are not the theme's to change
  const OWN = '[data-eventchip],[data-eventid],[role="gridcell"] [style*="background"],[aria-label*="Account"],img,.ww-art,#ww-theme';
  const where = (e) => {
    const bits = [];
    for (let p = e; p && p !== document.body && bits.length < 4; p = p.parentElement) {
      const label = p.getAttribute('aria-label') || p.getAttribute('role') || '';
      bits.unshift(p.tagName.toLowerCase() + (p.id ? '#' + p.id : '') + (typeof p.className === 'string' && p.className ? '.' + p.className.trim().split(/\s+/)[0] : '') + (label ? `[${label.slice(0, 24)}]` : ''));
    }
    return bits.join(' > ');
  };
  const box = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  const inView = (r) => r.width >= 2 && r.height >= 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  const found = [];

  // text
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n = 0;
  while (walker.nextNode() && n < 2500) {
    const node = walker.currentNode;
    const text = node.nodeValue.trim();
    if (text.length < 2 || !/[\p{L}\p{N}]/u.test(text)) continue;
    const el = node.parentElement;
    if (!el || seen.has(el) || el.closest(OWN)) continue;
    seen.add(el);
    const range = document.createRange(); range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (!inView(r) || r.width < 4) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible') continue;
    let alpha = 1; for (let e = el; e; e = e.parentElement) alpha *= parseFloat(getComputedStyle(e).opacity) || 1;
    if (alpha < 0.15) continue;
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const stack = document.elementsFromPoint(x, y);
    const at = stack.findIndex((e) => e === el || e.contains(el));
    if (at < 0) continue;
    n++;
    let picture = false; const layers = [];
    for (const e of stack.slice(at)) {
      if (pictures.has(e.tagName) || e.closest(OWN)) { picture = true; break; }
      const s = getComputedStyle(e);
      if (s.backgroundImage && s.backgroundImage !== 'none' && !/gradient/.test(s.backgroundImage)) { picture = true; break; }
      const c = parse(s.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; }
    }
    if (picture) continue;
    let bg = [255, 255, 255, 1];
    const root = parse(getComputedStyle(document.documentElement).backgroundColor);
    if (root && root[3] > 0) bg = over(root, bg);
    for (const c of layers.reverse()) bg = over(c, bg);
    let fg = parse(cs.color); if (!fg) continue;
    fg = over([fg[0], fg[1], fg[2], fg[3] * alpha], bg);
    const px = parseFloat(cs.fontSize);
    const need = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
    const got = ratio(fg, bg);
    if (got < need) found.push({ kind: 'text', key: `text|${text.slice(0, 30)}|${rgb(fg)}|${rgb(bg)}`, text: text.slice(0, 40), ratio: +got.toFixed(2), need, fg: rgb(fg), bg: rgb(bg), where: where(el), box: box(r) });
  }

  // boxes of the wrong kind
  for (const el of document.querySelectorAll('body *')) {
    if (pictures.has(el.tagName)) continue;
    const r = el.getBoundingClientRect();
    if (!inView(r) || r.width < 30 || r.height < 16 || r.width * r.height < 900) continue;
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible' || s.display === 'none') continue;
    const c = parse(s.backgroundColor);
    if (!c || c[3] < 0.85) continue;
    if (el.closest(OWN)) continue;
    const L = lum(c);
    const wrong = LIGHT ? L < 0.12 : L > 0.55;
    if (!wrong) continue;
    // only what can be seen: the middle of the box must be this box or inside it
    const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
    if (!top || !(top === el || el.contains(top))) continue;
    found.push({ kind: 'box', key: `box|${where(el)}|${rgb(c)}`, color: rgb(c), where: where(el), box: box(r) });
  }

  // frames from other sites
  for (const f of document.querySelectorAll('iframe')) {
    const r = f.getBoundingClientRect();
    if (!inView(r) || r.width < 120 || r.height < 60) continue;
    let other = true; try { other = !f.contentDocument; } catch { other = true; }
    if (other) found.push({ kind: 'frame', key: `frame|${(f.src || '').split('?')[0]}`, src: (f.src || '').split('?')[0], box: box(r) });
  }
  return found;
})()
