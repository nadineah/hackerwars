// A theme's CSS exactly as the extension puts it on a page (src/content/apply.ts, compileCss): through its own sanitizer,
// kept out of video players, and with anything that could hide or block a player left off every element that contains one.
// The extension finds players in script and marks them (data-ww-player, and data-ww-holds-player on what contains one): the CSS
// keeps clear of the marks, so a page needs them too (PLAYER_MARKER, run by cdp.mjs before a theme goes on).
// Themes are looked at and photographed in this form, so what we check is what people get.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setPlayerMarker } from './cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(here, '../..');
// (one file per run, so two runs at once do not read each other's half-written bundle)
const out = path.join(here, `.cache/extension-css-${process.pid}.mjs`);
process.on('exit', () => { try { fs.rmSync(out); } catch { /* already gone */ } });
const esbuild = createRequire(path.join(REPO, 'package.json'))('esbuild');
esbuild.buildSync({
  stdin: { contents: `export { sanitizeCss } from './src/shared/validate'; export { MEDIA_BOUNDARY, mediaExclusion, HOLDS_PLAYER_EXCLUSION, PLAYER_ATTR, HOLDS_ATTR } from './src/content/media'; export { scrollbarReset } from './src/shared/scrollbars';`, resolveDir: REPO, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
});
const ext = await import(pathToFileURL(out).href + `?${Date.now()}`);

/** `css` has its pictures written in already (the extension writes them in after this step; the result is the same). */
export function asExtension(css) {
  // (the sanitizer reads at most 80,000 characters: pictures are set aside first, as the extension's picture tokens are)
  const held = [];
  const light = css.replace(/url\("data:image\/webp;base64,[^"]+"\)/g, (m) => { held.push(m); return `url("ww-asset-art:${String(held.length - 1).padStart(12, '0')}")`; });
  const done = ext.sanitizeCss(`${light}\n${ext.scrollbarReset(light)}`, ext.mediaExclusion(ext.MEDIA_BOUNDARY), ext.HOLDS_PLAYER_EXCLUSION);
  return done.replace(/url\("?ww-asset-art:(\d{12})"?\)/g, (_, i) => held[Number(i)]);
}

/**
 * The extension's own player recognition and marking (src/content/media.ts, bundled for the page), run on a page before a
 * theme goes on and kept up to date as the page changes, as the extension's page observer does.
 */
const mediaBundle = esbuild.buildSync({
  stdin: {
    contents: `import { recogniseMediaPlayers, markMediaPlayers, playersMayHaveChanged, PLAYER_DEFINING_ATTRIBUTES } from './src/content/media';
window.__wwMedia = { recogniseMediaPlayers, markMediaPlayers, playersMayHaveChanged, PLAYER_DEFINING_ATTRIBUTES };`,
    resolveDir: REPO, loader: 'ts',
  },
  bundle: true, format: 'iife', platform: 'browser', write: false, logLevel: 'error',
}).outputFiles[0].text;
export const PLAYER_MARKER = `${mediaBundle};(() => {
  const m = window.__wwMedia;
  m.recogniseMediaPlayers();
  m.markMediaPlayers();
  if (window.__wwMarker) return;
  window.__wwMarker = new MutationObserver((records) => {
    const added = records.flatMap((r) => [...r.addedNodes].filter((n) => n.nodeType === 1));
    if (added.length) m.recogniseMediaPlayers(added);
    if (m.playersMayHaveChanged(records)) m.markMediaPlayers();
  });
  window.__wwMarker.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: m.PLAYER_DEFINING_ATTRIBUTES });
})()`;
setPlayerMarker(PLAYER_MARKER);
