// Measures text contrast on the visible part of a page (WCAG 2 ratio). One expression; run it in the page.
// For each visible piece of text it looks at what is painted under the middle of it (elementsFromPoint), mixes the
// background colours there from the bottom up, and skips text that sits on a photo, video or painted background,
// since a ratio against those would mean nothing. Large text (24px, or 18.66px bold, after zoom) needs 3:1, other text 4.5:1.
(() => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const pictures = new Set(['IMG', 'VIDEO', 'CANVAS', 'PICTURE', 'IFRAME', 'svg', 'SVG']);
  const seen = new Set();
  let checked = 0, skipped = 0, aaa = 0;
  const fails = [], ratios = [], weak = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() && checked < 1500) {
    const node = walker.currentNode;
    const text = node.nodeValue.trim();
    if (text.length < 2 || !/[\p{L}\p{N}]/u.test(text)) continue;
    const el = node.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const range = document.createRange(); range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible' || parseFloat(cs.opacity) < 0.1) continue;
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const stack = document.elementsFromPoint(x, y);
    const at = stack.findIndex((e) => e === el || e.contains(el));
    if (at < 0) continue; // covered by something else, or not hit-testable
    // opacity on the way up dims the text too
    let alpha = 1; for (let e = el; e; e = e.parentElement) alpha *= parseFloat(getComputedStyle(e).opacity) || 1;
    if (alpha < 0.1) continue;
    let bg = null, picture = false;
    const layers = [];
    for (const e of stack.slice(at)) {
      if (pictures.has(e.tagName)) { picture = true; break; }
      const s = getComputedStyle(e);
      if (s.backgroundImage && s.backgroundImage !== 'none') { picture = true; break; }
      const c = parse(s.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; }
    }
    if (picture) { skipped++; continue; }
    bg = [255, 255, 255, 1];
    const root = parse(getComputedStyle(document.documentElement).backgroundColor);
    if (root && root[3] > 0) bg = over(root, bg);
    for (const c of layers.reverse()) bg = over(c, bg);
    let fg = parse(cs.color);
    if (!fg) continue;
    fg = over([fg[0], fg[1], fg[2], fg[3] * alpha], bg);
    const px = parseFloat(cs.fontSize) * zoom;
    const large = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    const got = ratio(fg, bg);
    checked++;
    ratios.push(got);
    if (got < (large ? 4.5 : 7)) { aaa++; if (got >= need) weak.push({ got: Math.round(got * 100) / 100, text: text.slice(0, 30), fg: cs.color, bg: `rgb(${bg.slice(0, 3).map(Math.round).join(",")})` }); }
    if (got < need) fails.push({ got: Math.round(got * 100) / 100, need, text: text.slice(0, 40), fg: cs.color, bg: `rgb(${bg.slice(0, 3).map(Math.round).join(',')})`, el: (el.tagName + '.' + String(el.className).split(' ')[0]).slice(0, 50) });
  }
  fails.sort((a, b) => a.got - b.got);
  ratios.sort((a, b) => a - b);
  const median = ratios.length ? Math.round(ratios[Math.floor(ratios.length / 2)] * 10) / 10 : 0;
  return { zoom, checked, skipped, failing: fails.length, belowAAA: aaa, median, worst: fails.slice(0, 10), weak: weak.slice(0, 12) };
})()
