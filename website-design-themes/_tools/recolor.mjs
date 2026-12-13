// Recolours a website through its own colour variables (read by discover.mjs): each rule that sets a colour is answered,
// under the same selector, with the theme's colour for it. Greys follow the theme's ramp from page to ink; the site's brand
// colour becomes the theme's accent; warnings and other meaningful colours stay what they are.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { along, fromLch, lch, parse, piecewise, print } from './color.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Where a grey of a light page sits between ink (0) and the page (1), and the same for a dark page. */
const FROM_LIGHT = [[0, 0], [0.17, 0.03], [0.49, 0.35], [0.65, 0.5], [0.84, 0.75], [0.92, 0.87], [0.96, 0.93], [0.98, 0.965], [1, 1]];
const FROM_DARK = [[0, 1], [0.17, 0.985], [0.22, 0.965], [0.28, 0.93], [0.37, 0.87], [0.5, 0.75], [0.7, 0.45], [0.85, 0.25], [1, 0]];

const inHue = (h, [a, b]) => (a <= b ? h >= a && h <= b : h >= a || h <= b);

/**
 * palette: { dark, ramp: [[t, hex]...] (t: 0 ink .. 1 page), accent, link?, accentInk? }
 * site: { default: 'light'|'dark', darkSel, lightSel, brand: [h0,h1], link?: [h0,h1], skip?, scope?: [[regex, replacement]], keep?: regex of variable names never changed }
 */
export function recolor(siteName, site, palette, { only, extra = {} } = {}) {
  const rules = JSON.parse(fs.readFileSync(path.join(here, 'sites', `${siteName}.vars.json`), 'utf8'));
  const wantMode = palette.dark ? 'dark' : 'light';
  const modeOf = (sel) => (site.darkSel?.test(sel) ? 'dark' : site.lightSel?.test(sel) ? 'light' : site.default);
  const accent = lch(parse(palette.accent));
  const link = lch(parse(palette.link ?? palette.accent));

  const map = (name, [r, g, b, a], mode, named = true) => {
    if (site.keep?.test(name) || (site.names && !site.names.test(name))) return null;
    const [L, C, H] = lch([r, g, b]);
    // (a site that names its colours by use: its raw greys are left alone, they mean different things in its two modes)
    if (site.named && !named && !(site.brand && inHue(H, site.brand) && C >= 0.07)) return null;
    if (C < (site.greyChroma ?? 0.035)) {
      const t = piecewise(mode === 'dark' ? FROM_DARK : FROM_LIGHT, L);
      return print(along(palette.ramp, t), a);
    }
    const toward = site.brand && inHue(H, site.brand) ? accent : site.link && inHue(H, site.link) ? link : null;
    if (!toward) {
      // a tinted grey (a bluish panel) still follows the ramp; a real colour stays
      if (C < 0.07 && !site.keepTints) return print(along(palette.ramp, piecewise(mode === 'dark' ? FROM_DARK : FROM_LIGHT, L)), a);
      return null;
    }
    // the site's brand at its usual lightness becomes the accent; lighter and darker versions of it keep their distance
    const ref = site.brandL ?? 0.6;
    const l = Math.min(0.97, Math.max(0.12, toward[0] + (L - ref) * 0.85));
    return print(fromLch([l, toward[1] * Math.min(1.15, Math.max(0.35, C / (site.brandC ?? 0.2))), toward[2]]), a);
  };

  // what each variable is in the mode the theme is made for
  const wanted = new Map();
  for (const r of rules) {
    if (site.skip?.test(r.sel) || modeOf(r.sel) !== wantMode) continue;
    for (const [k, v] of Object.entries(r.vars)) if (!wanted.has(k)) wanted.set(k, map(k, v, wantMode, (site.named ? site.named.test(k) : true)) ?? print(v.slice(0, 3), v[3]));
  }
  const bySelector = new Map(); // "var:value" -> selectors
  for (const r of rules) {
    if (site.skip?.test(r.sel) || (only && !only.test(r.sel))) continue;
    const mode = modeOf(r.sel);
    let sel = r.sel;
    for (const [from, to] of site.scope ?? []) sel = sel.replace(from, to);
    for (const [k, v] of Object.entries(r.vars)) {
      const named = (site.named ? site.named.test(k) : true);
      const out = k in extra ? extra[k] : mode === wantMode || site.scoped?.test(r.sel) ? map(k, v, mode, named) : (wanted.get(k) ?? map(k, v, mode, named));
      if (!out) continue;
      const key = `${k}:${out}`;
      if (!bySelector.has(key)) bySelector.set(key, new Set());
      bySelector.get(key).add(sel);
    }
  }
  // the same answer under several selectors is written once
  const blocks = new Map();
  for (const [decl, sels] of bySelector) {
    const s = [...sels].sort().join(',');
    if (!blocks.has(s)) blocks.set(s, []);
    blocks.get(s).push(decl);
  }
  return [...blocks].map(([s, decls]) => `${s}{${decls.map((d) => `${d}!important`).join(';')}}`).join('\n');
}

/**
 * The same recolouring for one part of the page only (a header in the theme's dark colour, say): every colour the site
 * defines for the mode given, answered with `palette`, under `selector`.
 */
export function recolorScope(siteName, site, palette, selector, mode = site.default) {
  const whole = recolor(siteName, { ...site, scope: undefined, scoped: undefined }, { ...palette, dark: mode === 'dark' });
  const decls = new Map();
  const modeOf = (sel) => (site.darkSel?.test(sel) ? 'dark' : site.lightSel?.test(sel) ? 'light' : site.default);
  for (const block of whole.split('\n')) {
    const m = /^(.*)\{(.*)\}$/.exec(block);
    if (!m) continue;
    // (selectors of this mode, or of both: the recolouring already made them agree)
    if (!m[1].split(',').some((s) => modeOf(s) === mode)) continue;
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (!decls.has(d.slice(0, i))) decls.set(d.slice(0, i), d.slice(i + 1)); }
  }
  return `${selector}{${[...decls].map(([k, v]) => `${k}:${v.replace(/!important$/, '')}!important`).join(';')}}`;
}
