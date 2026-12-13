// For a website whose colour variables cannot be read from its rules (they switch between light and dark inside each
// value): reads what every such variable comes to on the page, and files it as one rule under the selectors given.
//   node discover-computed.mjs <name> <url> "<name pattern>" "<selectors to answer under>" [dark]
import { save } from './discover.mjs';
import { launch } from './cdp.mjs';

const [name, url, pattern, selectors, mode] = process.argv.slice(2);
const b = await launch({ width: 1280, height: 800 });
try {
  await b.page.scheme(mode === 'dark');
  await b.page.goto(url, 7000);
  const vars = await b.page.eval(`(() => {
    const names = new Set(); const FROM = ${JSON.stringify(process.env.FROM_RULE ?? "")};
    const walk = (list) => { for (const r of list) { if (r.cssRules && !(r instanceof CSSStyleRule)) { walk(r.cssRules); continue; } if (r instanceof CSSStyleRule && (!FROM || new RegExp(FROM).test(r.selectorText))) for (const p of r.style) if (p.startsWith('--') && new RegExp(${JSON.stringify(pattern)}).test(p)) names.add(p); } };
    for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch {} }
    const cs = getComputedStyle(document.body);
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const out = {};
    for (const n of names) {
      const v = cs.getPropertyValue(n).trim();
      if (!v || /url\\(|gradient/.test(v) || !CSS.supports('color', v)) continue;
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = v; ctx.fillRect(0, 0, 1, 1);
      const px = ctx.getImageData(0, 0, 1, 1).data;
      if (px[3] > 0) out[n] = [px[0], px[1], px[2], Math.round((px[3] / 255) * 100) / 100];
    }
    return out;
  })()`);
  save(name, new Map([[selectors, { vars, refs: {} }]]), new Set(Object.keys(vars)));
} finally {
  await b.close();
}
