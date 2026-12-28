// Hands the finished themes to the website library's seed (web/seed), in the form web/scripts/seed.ts publishes from:
// the CSS, the artwork it names, a before and an after screenshot, and an entry in themes.json.
// Only themes that have both screenshots are handed over. Nothing is published by this: the seed is run on purpose, by the owner.
//   node seed.mjs [filter]        e.g. node seed.mjs moonlit   (only the themes whose id has it; the others stay as they are)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ROOT, INTENSITIES, loadCollections, themeDir, themeId } from './build.mjs';

const REPO = path.join(ROOT, '..');
const seed = path.join(REPO, 'web/seed');
const sharp = createRequire(path.join(REPO, 'web/package.json'))('sharp');
for (const d of ['themes', 'previews', 'pictures']) fs.mkdirSync(path.join(seed, d), { recursive: true });

const file = path.join(seed, 'themes.json');
const all = JSON.parse(fs.readFileSync(file, 'utf8'));
let handed = 0;
for (const c of await loadCollections()) {
  for (const t of [...c.themes].sort((a, b) => INTENSITIES.indexOf(a.intensity) - INTENSITIES.indexOf(b.intensity))) {
    const id = themeId(c, t);
    if (!id.includes(process.argv[2] ?? '')) continue;
    const dir = themeDir(c, t);
    const shots = ['before', 'after'].map((r) => path.join(dir, 'screenshots', `${r}.png`));
    if (!fs.existsSync(path.join(dir, 'theme.json')) || !shots.every((s) => fs.existsSync(s))) { console.log('not ready (no screenshots):', id); continue; }
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'));
    fs.writeFileSync(path.join(seed, 'themes', `${id}.css`), meta.css);
    // (the library takes previews up to 4 MB and shows them at most 1600 wide)
    for (const [i, role] of ['before', 'after'].entries()) await sharp(shots[i]).resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 90, mozjpeg: true }).toFile(path.join(seed, 'previews', `${id}-${role}.jpg`));
    const pictures = meta.pictures.map((p) => {
      const name = `${c.slug}-${p.name}.png`;
      fs.copyFileSync(path.join(dir, p.source), path.join(seed, 'pictures', name));
      return { file: name, hash: p.hash };
    });
    const entry = {
      file: `${id}.css`, title: meta.title, collection: meta.collection, intensity: meta.intensity, official: true,
      hostname: meta.hostname, pathScope: meta.pathScope, description: meta.description, tags: meta.tags, appearance: meta.appearance, license: meta.license,
      compatNotes: meta.compatNotes, targetUrl: meta.targetUrl, previewAlt: meta.previewAlt, ...(pictures.length ? { pictures } : {}),
      // (its script, if it has one: the text beside the CSS, and what it does in a sentence)
      ...(meta.script ? { script: { file: `${id}.js`, about: meta.script.about } } : {}),
    };
    if (meta.script) fs.writeFileSync(path.join(seed, 'themes', `${id}.js`), meta.script.code + '\n');
    const at = all.findIndex((e) => e.file === entry.file);
    if (at >= 0) all[at] = entry; else all.push(entry);
    handed++;
  }
}
// The library (../library.json) decides what is published: every other entry is retired, and the seed takes it offline
// (unpublished, not deleted). Its files stay here and in web/seed, so adding it back to the library brings it back.
const library = JSON.parse(fs.readFileSync(path.join(ROOT, 'library.json'), 'utf8'));
const kept = new Set(Object.entries(library).filter(([k]) => k !== 'about').flatMap(([, ids]) => ids));
for (const e of all) {
  if (kept.has(e.file.replace(/\.css$/, ''))) delete e.retired;
  else e.retired = true;
}
fs.writeFileSync(file, JSON.stringify(all, null, 2) + '\n');
console.log(`${handed} themes in web/seed (${all.length} entries in themes.json, ${all.filter((e) => !e.retired).length} in the library, the rest retired)`);
