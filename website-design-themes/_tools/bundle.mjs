// Writes a theme's CSS with its pictures written in, to try it by hand in a signed-in browser: node bundle.mjs <id part> <out.css>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildTheme, loadCollections, themeId, withPictures } from './build.mjs';
import { asExtension } from './extension.mjs';

const rules = await import(pathToFileURL(path.join(import.meta.dirname, '.cache/theme-core.mjs')).href);
for (const c of await loadCollections()) for (const t of c.themes) {
  if (!themeId(c, t).includes(process.argv[2])) continue;
  const b = await buildTheme(c, t, rules);
  const s = b.report.stats;
  console.log(b.report.ok ? 'ok' : 'INVALID', themeId(c, t), `${s.bytes}B, drawings ${s.dataUriChars}, pictures ${b.pictures.size}`, b.report.ok ? '' : JSON.stringify(b.report.errors.slice(0, 5)));
  fs.writeFileSync(process.argv[3], asExtension(withPictures(b)));
}
