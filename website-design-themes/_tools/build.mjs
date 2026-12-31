// Builds every theme from its source (collections/*.mjs) into its own folder, checked by the same rules the website and
// the extension apply, and copies the finished ones into the website library's seed.
//   node build.mjs [filter]        e.g. node build.mjs panda   |   node build.mjs ultra-youtube
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { recolor, recolorScope } from './recolor.mjs';
import { SITES } from './sites.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(here, '..');
const REPO = path.join(ROOT, '..');
const cache = path.join(here, '.cache');
const sharp = createRequire(path.join(REPO, 'web/package.json'))('sharp');

/** The shared theme rules (theme-core is TypeScript: bundled once per run). */
async function core() {
  const out = path.join(cache, 'theme-core.mjs');
  const esbuild = createRequire(path.join(REPO, 'package.json'))('esbuild');
  esbuild.buildSync({ entryPoints: [path.join(REPO, 'theme-core/src/index.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' });
  return import(pathToFileURL(out).href + `?${Date.now()}`);
}

/** An SVG drawing as a CSS url(): small, readable, and in the form the theme rules can inspect. */
export const drawingUrl = (svg) => `url("data:image/svg+xml,${svg.replace(/\s+/g, ' ').replace(/> </g, '><').replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`;

/** A picture exactly as the website keeps it (web/src/lib/media.ts, kind 'art'), so its fingerprint is the one a theme names. */
export async function asArt(png) {
  const pipeline = sharp(png, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true });
  let data = await pipeline.clone().webp({ quality: 90 }).toBuffer();
  for (const quality of [80, 65, 45]) {
    if (data.length <= 1_400_000) break;
    data = await pipeline.clone().webp({ quality }).toBuffer();
  }
  return data;
}

export const INTENSITIES = ['subtle', 'themed', 'bold', 'ultra'];
/** The word the public sees for an intensity (owner, 2026-12-31: Ultra is not offered in version 1, so its themes are called Bold; ids, folders and what the kits build stay "ultra"). */
export const shown = (intensity) => (intensity === 'ultra' ? 'bold' : intensity);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export async function loadCollections() {
  const dir = path.join(here, 'collections');
  const out = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.mjs') && !n.startsWith('_')).sort()) out.push((await import(pathToFileURL(path.join(dir, f)).href)).default);
  return out;
}
/** (a theme may name itself: `id`, which is then its folder too) */
export const themeId = (c, t) => t.id ?? `${c.slug}-${t.intensity}-${t.site}`;
export const themeDir = (c, t) => t.id ? path.join(ROOT, c.slug, t.id) : path.join(ROOT, c.slug, `${INTENSITIES.indexOf(t.intensity) + 1}-${t.intensity}-${t.site}`);

/** Builds one theme: its CSS (pictures named by fingerprint), the pictures, the drawings it used. */
export async function buildTheme(c, t, rules) {
  const site = SITES[t.site];
  const drawings = new Map();
  const pictures = new Map(); // name -> { hash, webp, png }
  const wanted = [];
  const ctx = {
    site,
    palette: t.palette ?? c.palette,
    recolor: (opts) => recolor(t.site, site, t.palette ?? c.palette, opts),
    /** The site's colours again for one part of the page, in another palette. */
    recolorIn: (selector, palette, mode) => recolorScope(t.site, site, palette, selector, mode),
    /** A drawing (SVG text) as a url(); `name` only files it under assets. */
    svg: (name, svg) => { drawings.set(name, svg); return drawingUrl(svg); },
    /** A painted picture, by name (the collection's `pictures`). */
    pic: (name) => { if (!wanted.includes(name)) wanted.push(name); return `url("ww-pic:@${name}@")`; },
  };
  let css = t.css(ctx);
  for (const name of wanted) {
    const file = path.join(cache, `${c.slug}-${name}.png`);
    const png = await c.pictures[name](sharp);
    fs.writeFileSync(file, png);
    const webp = await asArt(png);
    const hash = createHash('sha256').update(webp).digest('hex');
    pictures.set(name, { hash, webp, png });
    css = css.split(`ww-pic:@${name}@`).join(`ww-pic:${hash}`);
  }
  css = css.replace(/\n\s*\n+/g, '\n').trim() + '\n';
  const report = rules.validateCommunityCss(css);
  // the library keeps at most MAX_PICTURES painted pictures per theme and blanks the rest
  if (pictures.size > rules.MAX_PICTURES) { report.ok = false; report.errors.push({ code: 'too-many-pictures', message: `${pictures.size} pictures, the library keeps at most ${rules.MAX_PICTURES}` }); }
  // our own rule, on top of the library's: every decoration (a pseudo-element we add) lets clicks through
  for (const m of css.matchAll(/([^{}\n]+)\{([^{}]*content:""[^{}]*)\}/g)) {
    // (a layer behind the page, z-index 0 or below, is the exception: a click there reaches the page anyway)
    if (!/pointer-events:none/.test(m[2]) && !/z-index:(-1|0)[;}]|z-index:(-1|0)$/.test(m[2])) { report.ok = false; report.errors.push({ code: 'decoration-takes-clicks', message: `${m[1].trim().slice(0, 80)} has no pointer-events:none` }); }
  }
  const pathScope = t.pathScope ?? { mode: 'all' };
  // its script, if it has one ({ code, about }): scanned as the website scans an uploaded one
  const script = t.script ?? null;
  const findings = script ? rules.scriptFindings(script, site.hostname) : [];
  for (const f of findings.filter((x) => x.severity === 'block')) { report.ok = false; report.errors.push({ code: `script-${f.code}`, message: `The script: ${f.message}` }); }
  const hash = report.ok ? await rules.versionHash({ hostname: site.hostname, pathScope, css: report.css, ...(script ? { script } : {}) }) : '';
  return { css, report, drawings, pictures, hash, pathScope, site, script, findings };
}

/** The CSS as a browser needs it to look at a theme without the extension: pictures written in. */
export const withPictures = (built) => {
  let css = built.css;
  for (const { hash, webp } of built.pictures.values()) css = css.split(`ww-pic:${hash}`).join(`data:image/webp;base64,${webp.toString('base64')}`);
  return css;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const filter = process.argv[2] ?? '';
  const rules = await core();
  let bad = 0;
  for (const c of await loadCollections()) {
    for (const t of c.themes) {
      const id = themeId(c, t);
      if (!id.includes(filter)) continue;
      const b = await buildTheme(c, t, rules);
      const dir = themeDir(c, t);
      fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'theme.css'), b.css);
      for (const f of fs.readdirSync(path.join(dir, 'assets'))) fs.rmSync(path.join(dir, 'assets', f));
      for (const [name, svg] of b.drawings) fs.writeFileSync(path.join(dir, 'assets', `${name}.svg`), svg);
      for (const [name, p] of b.pictures) {
        fs.writeFileSync(path.join(dir, 'assets', `${name}.png`), p.png);
        fs.writeFileSync(path.join(dir, 'assets', `${name}.webp`), p.webp);
      }
      const meta = {
        formatVersion: rules.THEME_FORMAT_VERSION,
        id,
        title: t.title,
        collection: c.name,
        collectionSlug: c.slug,
        official: true,
        creator: { username: 'whimsyweb-studio', displayName: 'Web Whimsy Studio' },
        intensity: cap(shown(t.intensity)),
        site: b.site.name,
        hostname: b.site.hostname,
        pathScope: b.pathScope,
        appearance: t.appearance ?? ((t.palette ?? c.palette).dark ? 'dark' : 'light'),
        license: 'cc0',
        description: t.description,
        tags: [...new Set([c.slug, shown(t.intensity), ...(t.tags ?? c.tags)])].slice(0, 8),
        compatNotes: t.compatNotes ?? '',
        targetUrl: t.url,
        previewAlt: t.previewAlt ?? b.site.name,
        hash: b.hash,
        cssBytes: Buffer.byteLength(b.css),
        pictures: [...b.pictures].map(([name, p]) => ({ name, file: `assets/${name}.webp`, source: `assets/${name}.png`, hash: p.hash })),
        drawings: [...b.drawings.keys()].map((n) => `assets/${n}.svg`),
        screenshots: fs.existsSync(path.join(dir, 'screenshots')) ? fs.readdirSync(path.join(dir, 'screenshots')).map((f) => `screenshots/${f}`) : [],
        css: b.css,
        ...(b.script ? { script: b.script } : {}),
      };
      fs.writeFileSync(path.join(dir, 'theme.json'), JSON.stringify(meta, null, 2));
      if (b.script) fs.writeFileSync(path.join(dir, 'script.js'), b.script.code + '\n');
      const s = b.report.stats;
      console.log(b.report.ok ? 'ok  ' : 'FAIL', id, `${s.bytes}B of 60000, drawings ${s.dataUriChars} of 45000, pictures ${b.pictures.size}`, b.script ? `script ${b.script.code.length} of ${rules.MAX_SHARED_SCRIPT_CHARS} chars (the reviewer is shown: ${b.findings.map((f) => `${f.severity} ${f.code}`).join(', ') || 'nothing'})` : '', b.report.ok ? '' : JSON.stringify(b.report.errors.slice(0, 4)));
      if (!b.report.ok) bad++;
    }
  }
  process.exit(bad ? 1 : 0);
}
