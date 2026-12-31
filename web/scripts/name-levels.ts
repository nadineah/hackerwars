// One-off (owner, 2026-12-31): the Studio's Ultra themes were called "… · Bold" for a few hours while Ultra was not
// offered (it is now, in Advanced mode). This gives each of them the name the seed list has: the title, the level's
// tag, the words under its screenshots, and its link (back to the one it always had; the "-bold" link made that day
// is removed). The CSS is not touched.
// Shows what it would do; with --apply it does it. Repeatable: a theme that is right is left as it is.
//   node scripts/run.mjs name-levels [--apply]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { db as openDb } from '../src/lib/server';
import { putTheme } from '../src/lib/repo/themes';
import { touchGallery } from '../src/lib/repo/gallery';
import { slugify } from '../src/lib/validation';
import type { MetaSnapshot } from '../src/lib/tables';

const apply = process.argv.includes('--apply');
const seeds = (JSON.parse(readFileSync(path.resolve('seed', 'themes.json'), 'utf8')) as { title: string; hostname: string; tags: string[] }[]).filter((s) => s.tags.includes('ultra'));
const asBold = (title: string): string => title.replace(/· Ultra$/, '· Bold');
/** A listing as the seed names it: its title, "ultra" where the level's tag said "bold", and the screenshots' words. */
const named = <M extends Pick<MetaSnapshot, 'title' | 'tags' | 'previews'>>(m: M, title: string): M => ({
  ...m,
  title,
  tags: m.tags.includes('ultra') ? m.tags : m.tags.map((x) => (x === 'bold' ? 'ultra' : x)),
  previews: m.previews.map((p) => ({ ...p, alt: p.alt.replace(/· Bold theme\s*$/, '· Ultra theme') })),
});

(async () => {
  const db = openDb();
  const studio = (await db.find('people', ['username', '==', 'whimsyweb-studio']))[0];
  if (!studio?.official) throw new Error('The Web Whimsy Studio account was not found.');
  const all = await db.find('themes', ['ownerId', '==', studio.id]);
  let changed = 0;
  let missing = 0;
  for (const s of seeds) {
    const found = all.find((t) => t.hostname === s.hostname && (t.title === s.title || t.title === asBold(s.title)));
    if (!found) {
      console.log(`not in the library: ${s.title}`);
      missing++;
      continue;
    }
    const next = named(found, s.title);
    const slug = /-bold(-\d+)?$/.test(found.slug) && found.title !== s.title ? slugify(s.title) : found.slug;
    if (JSON.stringify([next.title, next.tags, next.previews, slug]) === JSON.stringify([found.title, found.tags, found.previews, found.slug])) continue;
    console.log(`${found.status.padEnd(11)} ${found.title}  ->  ${next.title}\n            tags ${found.tags.join(',')}  ->  ${next.tags.join(',')}\n            link ${found.slug}${slug === found.slug ? ' (kept)' : `  ->  ${slug}`}`);
    changed++;
    if (!apply) continue;
    await db.tx(async (t) => {
      const theme = await t.get('themes', found.id);
      if (!theme) return;
      let to = theme.slug;
      if (slug !== theme.slug) {
        const held = await t.get('slugs', slug);
        // (its old link is still there, pointing at it; anyone else's theme under that name keeps it)
        if (!held || held.to === theme.id) {
          to = slug;
          t.set('slugs', { id: slug, to: theme.id });
          t.remove('slugs', theme.slug);
        }
      }
      putTheme(t, { ...named(theme, s.title), slug: to, draftMeta: theme.draftMeta ? named(theme.draftMeta, s.title) : theme.draftMeta });
      if (theme.status === 'published') touchGallery(t);
    });
  }
  console.log(`${changed} of the ${seeds.length} Ultra themes ${apply ? 'named again' : 'would be named again (nothing was changed: run with --apply)'}${missing ? `; ${missing} not found` : ''}.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
