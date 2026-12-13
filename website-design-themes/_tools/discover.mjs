// Reads a website's own colour variables: every rule that gives a custom property a plain colour, and where.
// A theme recolours the site by answering each of those rules with its own colours (recolor.mjs).
//   node discover.mjs <name> <url> [more urls...]      -> sites/<name>.vars.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Runs in the page. */
export const COLLECT = `(async () => {
  const texts = [];
  const sheets = [];
  let unread = 0;
  for (const sh of document.styleSheets) {
    try { sh.cssRules; sheets.push(sh); } catch {
      try {
        const css = await (await fetch(sh.href, { credentials: 'omit' })).text();
        const own = new CSSStyleSheet();
        own.replaceSync(css);
        sheets.push(own);
      } catch { unread++; }
    }
  }
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const seen = new Map();
  const colour = (v) => {
    v = v.trim();
    if (seen.has(v)) return seen.get(v);
    let out = null;
    if (v && v.length < 80 && !/var\\(|url\\(|gradient|^(inherit|initial|unset|none|auto|currentcolor|transparent)$/i.test(v) && CSS.supports('color', v)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      if (d[3] > 0) out = [d[0], d[1], d[2], Math.round((d[3] / 255) * 100) / 100];
    }
    seen.set(v, out);
    return out;
  };
  const rules = [];
  const used = new Set();
  const walk = (list, media) => {
    for (const r of list) {
      if (r.cssRules && !(r instanceof CSSStyleRule)) {
        const cond = r instanceof CSSMediaRule ? r.conditionText : r instanceof CSSSupportsRule ? null : r instanceof CSSLayerBlockRule ? media : undefined;
        if (r instanceof CSSMediaRule) { if (/prefers-color-scheme|prefers-contrast|forced-colors|print/.test(cond)) continue; walk(r.cssRules, media); }
        else if (cond !== undefined) walk(r.cssRules, media);
        continue;
      }
      if (!(r instanceof CSSStyleRule)) continue;
      const text = r.style.cssText;
      for (const m of text.matchAll(/var\\(\\s*(--[\\w-]+)/g)) used.add(m[1]);
      let vars = null;
      let refs = null;
      for (const p of r.style) {
        if (!p.startsWith('--')) continue;
        const value = r.style.getPropertyValue(p);
        const c = colour(value);
        if (c) (vars ??= {})[p] = c;
        else { const m = /^\\s*var\\(\\s*(--[\\w-]+)\\s*\\)\\s*$/.exec(value); if (m) (refs ??= {})[p] = m[1]; }
      }
      if (vars || refs) rules.push({ sel: r.selectorText, vars: vars ?? {}, refs: refs ?? {} });
      if (r.cssRules?.length) walk(r.cssRules, media);
    }
  };
  for (const sh of sheets) walk(sh.cssRules, null);
  // inline styles use variables too
  for (const e of document.querySelectorAll('[style*="var(--"]')) for (const m of e.getAttribute('style').matchAll(/var\\(\\s*(--[\\w-]+)/g)) used.add(m[1]);
  return { rules, used: [...used], unread };
})()`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, ...urls] = process.argv.slice(2);
  const b = await launch({ width: 1280, height: 800 });
  try {
    const merged = new Map();
    const used = new Set();
    for (const url of urls) {
      await b.page.goto(url, 7000);
      const got = await b.page.eval(COLLECT);
      for (const u of got.used) used.add(u);
      for (const r of got.rules) { const m = merged.get(r.sel) ?? { vars: {}, refs: {} }; Object.assign(m.vars, r.vars); Object.assign(m.refs, r.refs); merged.set(r.sel, m); }
      console.log(url, 'rules', got.rules.length, 'unread sheets', got.unread);
    }
    save(name, merged, used);
  } finally {
    await b.close();
  }
}

export function save(name, merged, used) {
  // only what something reads
  const rules = [];
  let n = 0;
  // a name that only stands for another counts as a colour when what it stands for is one, anywhere
  const literal = new Map();
  for (const { vars } of merged.values()) for (const [k, v] of Object.entries(vars)) if (!literal.has(k)) literal.set(k, v);
  const alias = new Map();
  for (const { refs } of merged.values()) for (const [k, v] of Object.entries(refs)) if (!alias.has(k)) alias.set(k, v);
  const resolve = (name, depth = 0) => literal.get(name) ?? (depth < 6 && alias.has(name) ? resolve(alias.get(name), depth + 1) : null);
  for (const [sel, { vars, refs }] of merged) {
    const kept = Object.fromEntries(Object.entries(vars).filter(([k]) => used.has(k)));
    const named = [];
    for (const [k, target] of Object.entries(refs)) { const c = used.has(k) && !(k in kept) ? resolve(target) : null; if (c) { kept[k] = c; named.push(k); } }
    if (Object.keys(kept).length) { rules.push({ sel, vars: kept, named }); n += Object.keys(kept).length; }
  }
  fs.mkdirSync(path.join(here, 'sites'), { recursive: true });
  fs.writeFileSync(path.join(here, 'sites', `${name}.vars.json`), JSON.stringify(rules));
  console.log(name, rules.length, 'rules', n, 'colours kept');
}
