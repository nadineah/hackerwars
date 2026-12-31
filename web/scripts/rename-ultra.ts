// One-off (owner, 2026-12-31): Ultra is not offered in version 1, so the Studio's own themes that say "Ultra" say
// "Bold": the title ("… · Ultra" becomes "… · Bold"), the tag, the words under its screenshots, and its link
// (the old link keeps working: it stays in `slugs`, pointing at the same theme). The CSS is not touched.
// Shows what it would do; with --apply it does it. Repeatable: a theme already renamed is left as it is.
//   node scripts/run.mjs rename-ultra [--apply]
import { db as openDb } from '../src/lib/server';
import { putTheme } from '../src/lib/repo/themes';
import { touchGallery } from '../src/lib/repo/gallery';
import { slugify } from '../src/lib/validation';
import type { MetaSnapshot } from '../src/lib/tables';

const apply = process.argv.includes('--apply');
const title = (s: string): string => s.replace(/· Ultra\s*$/, '· Bold');
const tags = (list: string[]): string[] => [...new Set(list.map((x) => (x === 'ultra' ? 'bold' : x)))];
const alt = (s: string): string => s.replace(/· Ultra theme\s*$/, '· Bold theme');
const meta = <M extends Pick<MetaSnapshot, 'title' | 'tags' | 'previews'>>(m: M): M => ({ ...m, title: title(m.title), tags: tags(m.tags), previews: m.previews.map((p) => ({ ...p, alt: alt(p.alt) })) });

(async () => {
  const db = openDb();
  const studio = (await db.find('people', ['username', '==', 'whimsyweb-studio']))[0];
  if (!studio?.official) throw new Error('The Web Whimsy Studio account was not found.');
  const all = await db.find('themes', ['ownerId', '==', studio.id]);
  let changed = 0;
  for (const found of all) {
    const says = JSON.stringify([found.title, found.tags, found.previews.map((p) => p.alt), found.draftMeta?.title, found.draftMeta?.tags, found.slug]);
    if (!/ultra/i.test(says)) continue;
    const next = meta(found);
    const newSlug = /-ultra(-\d+)?$/.test(found.slug) ? slugify(next.title) : found.slug;
    console.log(`${found.status.padEnd(11)} ${found.title}  ->  ${next.title}\n            tags ${found.tags.join(',')}  ->  ${next.tags.join(',')}\n            link ${found.slug}${newSlug === found.slug ? ' (kept)' : `  ->  ${newSlug}`}`);
    for (const k of ['description', 'compatNotes'] as const) if (/ultra/i.test(found[k] ?? '')) console.log(`            (its ${k} says Ultra, left as it is: ${found[k]})`);
    changed++;
    if (!apply) continue;
    await db.tx(async (t) => {
      const theme = await t.get('themes', found.id);
      if (!theme) return;
      let slug = theme.slug;
      if (/-ultra(-\d+)?$/.test(theme.slug)) {
        const base = slugify(title(theme.title));
        for (let i = 1; ; i++) {
          const s = i === 1 ? base : `${base}-${i}`;
          const taken = await t.get('slugs', s);
          if (!taken || taken.to === theme.id) {
            slug = s;
            break;
          }
        }
        t.set('slugs', { id: slug, to: theme.id });
      }
      putTheme(t, { ...meta(theme), slug, draftMeta: theme.draftMeta ? meta(theme.draftMeta) : theme.draftMeta });
      if (theme.status === 'published') touchGallery(t);
    });
  }
  console.log(`${changed} of the Studio's ${all.length} themes ${apply ? 'renamed' : 'would be renamed (nothing was changed: run with --apply)'}.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
