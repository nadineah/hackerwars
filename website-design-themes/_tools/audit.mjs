// Audits themes for what reviewing them live taught us (../THEME-LESSONS.md): speed first, then the site's own effects,
// layout and surfaces. Static checks read each theme's CSS exactly as the extension applies it (extension.mjs).
//   node audit.mjs                 the library's themes (../library.json)
//   node audit.mjs <id part>...    some themes
//   node audit.mjs --live          also measure each theme on its live site (see audit-live.mjs)
// Writes ../audit/static.json and prints a summary; ../AUDIT.md is the running record kept by hand from these results.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { asExtension } from './extension.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const csstree = createRequire(path.join(ROOT, '../package.json'))('css-tree');

export function libraryIds() {
  const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'library.json'), 'utf8'));
  return Object.entries(lib).filter(([k]) => k !== 'about').flatMap(([, ids]) => ids);
}

export function themeFolders() {
  const out = new Map();
  for (const c of fs.readdirSync(ROOT)) {
    if (c.startsWith('_') || c.startsWith('.') || !fs.statSync(path.join(ROOT, c)).isDirectory()) continue;
    for (const t of fs.readdirSync(path.join(ROOT, c))) {
      const f = path.join(ROOT, c, t, 'theme.json');
      if (fs.existsSync(f)) out.set(JSON.parse(fs.readFileSync(f, 'utf8')).id, path.join(ROOT, c, t));
    }
  }
  return out;
}

/** The theme's own selector, without the extension's player guards (they are the same on every rule). */
const own = (sel) => sel.replace(/:where\(:not\(\[data-ww-player\],\[data-ww-player\] \*\)\)/g, '').replace(/:where\(:not\(\[data-ww-holds-player\]\)\)/g, '');

/** The last compound of a selector (what it styles), e.g. "div:hover" in "body .x > div:hover". */
const subject = (sel) => {
  const parts = sel.split(/\s*[>+~]\s*|\s+/).filter(Boolean);
  return parts[parts.length - 1] ?? '';
};
const UNIVERSAL = /^(\*|:where\([^)]*\)|:not\([^)]*\)|::?[a-z-]+(\([^)]*\))?)*$/i;

const PAINT_PROPS = /^(background|background-position|background-size|background-color|width|height|top|left|right|bottom|margin|padding|box-shadow|filter|border|border-radius|font-size|color|clip-path)$/;

/** Whether a rule sets a left or right margin (only those can make a 100% wide box wider than its parent). */
function sideMargin(decls) {
  const zero = (v) => !v || /^(0(px|%|em|rem)?|auto)(!important)?$/.test(v);
  if (!zero(decls['margin-left']) || !zero(decls['margin-right'])) return true;
  const m = (decls.margin ?? '').replace(/!important/, '').trim().split(/\s+/).filter(Boolean);
  const sides = m.length === 1 ? [m[0]] : m.length === 2 || m.length === 3 ? [m[1]] : m.length === 4 ? [m[1], m[3]] : [];
  return sides.some((v) => !zero(v));
}

function analyse(css) {
  const ast = csstree.parse(css, { parseValue: false, parseRulePrelude: false });
  const found = {
    universal: [], scopedUniversal: [], deepHas: [], childHas: [], fullScreenAnimated: [], pageScrollbarColor: [], paintAnimations: [],
    backdropFilters: 0, fixedBackgrounds: [], widthPlusMargin: [], bodyDivClear: [], headerShadow: [], translucentMain: [],
    selection: false, infiniteAnimations: 0, rules: 0,
  };
  const keyframes = new Map();
  csstree.walk(ast, {
    visit: 'Atrule',
    enter(node) {
      if (!/keyframes$/i.test(node.name) || !node.block) return;
      const props = new Set();
      csstree.walk(node.block, { visit: 'Declaration', enter: (d) => props.add(d.property.toLowerCase()) });
      keyframes.set(csstree.generate(node.prelude).trim(), [...props]);
    },
  });
  csstree.walk(ast, {
    visit: 'Rule',
    enter(rule) {
      if (this.atrule && /keyframes$/i.test(this.atrule.name)) return;
      // (rules for reduced motion only apply when a device asks for it: no cost otherwise)
      const reducedMotion = this.atrule && /prefers-reduced-motion/.test(csstree.generate(this.atrule.prelude ?? {type:'Raw',value:''}));
      found.rules++;
      const prelude = csstree.generate(rule.prelude);
      const decls = {};
      csstree.walk(rule.block, { visit: 'Declaration', enter: (d) => { decls[d.property.toLowerCase()] = csstree.generate(d.value).toLowerCase(); } });
      const selectors = prelude.split(/,(?![^(]*\))/).map((s) => own(s.trim()));
      const shown = selectors.join(', ').slice(0, 160);
      for (const sel of selectors) {
        const subj = subject(sel.replace(/::?(before|after|selection|placeholder|-webkit-[a-z-]+)$/i, ''));
        if (/::selection/.test(sel)) found.selection = true;
        // matches every element: nothing but *, pseudo-classes without a type, or a pseudo-element on its own (not :root, which is one element)
        const whole = sel.trim();
        if (reducedMotion) continue;
        if (!/:root/.test(whole) && UNIVERSAL.test(whole.replace(/::?(before|after|selection|placeholder|-webkit-[a-z-]+)$/i, ''))) found.universal.push(whole.slice(0, 120));
        else if (subj === '*' || UNIVERSAL.test(subj) && !/:root/.test(subj)) found.scopedUniversal.push(whole.slice(0, 120));
        for (const m of sel.matchAll(/:has\(([^)]*)\)/g)) (m[1].trim().startsWith('>') ? found.childHas : found.deepHas).push(sel.slice(0, 140));
        if (/^(html|body|:root|\*)$/.test(subj) && decls['scrollbar-color']) found.pageScrollbarColor.push(sel);
        // (Calendar's kit gives the side panel's tooltips, boxes on <body>, their colours back: then it is fine)
        if (/^body\s*>\s*div$/.test(sel.trim()) && /transparent|none/.test(decls['background-color'] ?? decls.background ?? '') && !/suEOdc/.test(css)) found.bodyDivClear.push(sel);
        if (/header-background/.test(sel) && decls['box-shadow'] && !/inset 0 0 0 \d{3,}/.test(decls['box-shadow'])) found.headerShadow.push(sel.slice(0, 120));
        if (/\[role="?main"?\]$/.test(sel.trim()) && /rgba\([^)]*,\s*0?\.\d+\)|#[0-9a-f]{8}\b/.test(decls['background-color'] ?? decls.background ?? '')) found.translucentMain.push(`${sel}: ${decls['background-color'] ?? decls.background}`);
      }
      const anim = decls.animation ?? decls['animation-name'];
      if (anim && anim !== 'none') {
        if (/infinite/.test(anim)) found.infiniteAnimations++;
        const fixed = decls.position === 'fixed';
        const big = /^0(px)?$/.test(decls.inset ?? '') || ((decls.width ?? '').match(/100(vw|%)/) && (decls.height ?? '').match(/100(vh|%)/));
        if (fixed && big) found.fullScreenAnimated.push(shown);
        for (const [name, props] of keyframes) {
          if (!new RegExp(`(^|[\\s,])${name.replace(/[-]/g, '\\-')}([\\s,]|$)`).test(anim)) continue;
          const bad = props.filter((p) => PAINT_PROPS.test(p));
          if (bad.length) found.paintAnimations.push(`${name} (${bad.join(', ')}) on ${shown.slice(0, 90)}`);
        }
      }
      if (decls['backdrop-filter'] && decls['backdrop-filter'] !== 'none') found.backdropFilters++;
      if (/\bfixed\b/.test(decls.background ?? '') || decls['background-attachment'] === 'fixed') found.fixedBackgrounds.push(shown.slice(0, 90));
      if (/^100%/.test(decls.width ?? '') && sideMargin(decls)) found.widthPlusMargin.push(shown);
    },
  });
  return found;
}

/** Each check: how bad (speed problems first), and what to do. */
export const CHECKS = [
  ['fullScreenAnimated', 'speed', 'Full-screen layer that animates. With transform/opacity only it is composited (no repaint) but blended over the window every frame; prefer small decorations in a few spots.'],
  ['universal', 'speed', 'Rule that matches every element: checked on every element, again on every page change.'],
  ['deepHas', 'speed', ':has() searching a whole subtree: re-checked on every page change. Use :has(> child) or another hook.'],
  ['pageScrollbarColor', 'layout', 'Page-wide scrollbar-color: overrides the site\'s own scrollbar styling. Harmless where the live audit shows no new scrollbars (bars off -> on); on Calendar it showed hidden sync bars, and that kit no longer sets it.'],
  ['paintAnimations', 'speed', 'Animation of a property that cannot run on the graphics card (redraws each frame). Prefer transform and opacity.'],
  ['widthPlusMargin', 'layout', 'width:100% with a margin: wider than its parent, the page can shift sideways.'],
  ['bodyDivClear', 'surfaces', 'Clears every body > div: also clears tooltips and popups that sit on <body>.'],
  ['headerShadow', 'site effects', 'box-shadow on Pinterest\'s header-background: replaces the dimming Pinterest puts there while search is open.'],
  ['translucentMain', 'surfaces', 'Translucent content card: the picture behind tints what is on it.'],
];

export function auditStatic(ids) {
  const folders = themeFolders();
  const results = {};
  for (const id of ids) {
    const dir = folders.get(id);
    if (!dir) { results[id] = { error: 'no such theme' }; continue; }
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'));
    const css = asExtension(meta.css);
    results[id] = { site: meta.site, intensity: meta.intensity, bytes: css.length, ...analyse(css) };
  }
  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const parts = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const all = [...themeFolders().keys()];
  const ids = parts.length ? all.filter((id) => parts.some((p) => id.includes(p))) : libraryIds();
  const results = auditStatic(ids);
  fs.mkdirSync(path.join(ROOT, 'audit'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'audit/static.json'), JSON.stringify(results, null, 2) + '\n');
  for (const [key, area, what] of CHECKS) {
    const hit = Object.entries(results).filter(([, r]) => r[key]?.length);
    if (!hit.length) { console.log(`ok    ${key}`); continue; }
    console.log(`FOUND ${key} (${area}): ${hit.length} themes. ${what}`);
    for (const [id, r] of hit) console.log(`        ${id}: ${r[key].slice(0, 3).join(' | ')}${r[key].length > 3 ? ` (+${r[key].length - 3})` : ''}`);
  }
  const sel = Object.entries(results).filter(([, r]) => r.selection).length;
  console.log(`info  ${sel} themes set ::selection; ${Object.values(results).reduce((n, r) => n + (r.backdropFilters || 0), 0)} backdrop-filters; fixed backgrounds in ${Object.values(results).filter((r) => r.fixedBackgrounds?.length).length} themes; infinite animations: ${Object.values(results).reduce((n, r) => n + (r.infiniteAnimations || 0), 0)}`);
}
