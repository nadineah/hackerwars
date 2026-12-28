// Publishes the starter themes under the "Web Whimsy Studio" account. Repeatable: running it again creates no
// duplicates; a theme whose CSS changed gets a NEW version (older installs are untouched).
// Run against the Firestore emulator (FIRESTORE_EMULATOR_HOST set): npm run db:seed   (screenshots come from `npm run seed:capture`, already committed in seed/previews)
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { processImage, storeMedia } from '../src/lib/media';
import { db as openDb } from '../src/lib/server';
import { ensureOfficialAccount } from '../src/lib/repo/accounts';
import * as themes from '../src/lib/repo/themes';
import * as collections from '../src/lib/repo/collections';
import { validateCommunityCss, versionHash } from '../../theme-core/src';

interface Seed {
  file: string;
  title: string;
  hostname: string;
  pathScope: { mode: 'all' } | { mode: 'prefix' | 'exact'; paths: string[] };
  description: string;
  tags: string[];
  appearance: 'light' | 'dark' | 'mixed';
  license: string;
  compatNotes: string;
  previewAlt: string;
  /** Artwork the CSS names as url("ww-pic:<hash>"): a PNG in seed/pictures, and the fingerprint the CSS was written with. */
  pictures?: { file: string; hash: string }[];
  /** Not in the library any more (website-design-themes/library.json): taken offline, kept to be brought back. */
  retired?: boolean;
}

const root = path.resolve('seed');
const seeds = JSON.parse(readFileSync(path.join(root, 'themes.json'), 'utf8')) as Seed[];

/** Themes whose screenshots were taken again: their previews are replaced (SEED_REPLACE_PREVIEWS=a,b or all). */
const toReplace = new Set((process.env.SEED_REPLACE_PREVIEWS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const replacing = (slugBase: string): boolean => toReplace.has('all') || toReplace.has(slugBase);

/** The before and after screenshots, from seed/previews (a new one of a role replaces the old one: themes.addPreview). */
async function addPreviews(db: ReturnType<typeof openDb>, userId: string, id: string, s: Seed, slugBase: string): Promise<void> {
  for (const role of ['before', 'after'] as const) {
    // (a PNG from `npm run seed:capture`, or a JPEG for themes whose screenshots are taken by hand on signed-in sites)
    const file = ['png', 'jpg'].map((ext) => path.join(root, 'previews', `${slugBase}-${role}.${ext}`)).find((f) => existsSync(f)) ?? path.join(root, 'previews', `${slugBase}-${role}.png`);
    if (!existsSync(file)) throw new Error(`Missing preview ${file}. Run: npm run seed:capture`);
    const { id: mediaId } = await storeMedia(db, userId, await processImage(readFileSync(file), 'preview'));
    await themes.addPreview(db, userId, id, mediaId, role, `${s.previewAlt}${role === 'before' ? ' without the theme' : ` with the ${s.title} theme`}`);
  }
}

(async () => {
  const db = openDb();
  const studio = await ensureOfficialAccount(db, {
    email: process.env.STUDIO_EMAIL || 'studio@whimsyweb.invalid',
    username: 'whimsyweb-studio',
    displayName: 'Web Whimsy Studio',
    bio: 'The Web Whimsy team. Starter themes, tested on the live sites they target.',
  });
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let retired = 0;

  for (const s of seeds) {
    const slugBase = s.file.replace(/\.css$/, '');
    let css = readFileSync(path.join(root, 'themes', s.file), 'utf8');
    // A theme's own artwork (seed/pictures) is kept the way an uploaded picture is, and named in the CSS by what it comes to here.
    for (const p of s.pictures ?? []) {
      const img = await processImage(readFileSync(path.join(root, 'pictures', p.file)), 'art');
      const hash = createHash('sha256').update(img.data).digest('hex');
      if (!(await db.get('pictures', hash))) await storeMedia(db, studio.userId, img, hash);
      css = css.split(`ww-pic:${p.hash}`).join(`ww-pic:${hash}`);
    }
    const report = validateCommunityCss(css);
    if (!report.ok) throw new Error(`${s.title}: CSS is invalid: ${report.errors.map((e) => e.message).join('; ')}`);

    const existing = (await db.find('themes', ['ownerId', '==', studio.userId])).find((t) => t.title === s.title);
    // Retired (not in website-design-themes/library.json): taken offline the way an owner unpublishes, so it can be
    // republished from the dashboard; never created. Its files stay in the repo and in seed/.
    if (s.retired) {
      if (existing?.status === 'published') {
        await themes.unpublishByOwner(db, studio.userId, existing.id);
        retired++;
      }
      continue;
    }
    const input = { css, pathScope: s.pathScope, changeNotes: 'Initial release.' };
    let id: string;
    if (!existing) {
      const t = await themes.createDraft(db, studio.userId, { title: s.title, description: s.description, hostname: s.hostname, tags: s.tags, appearance: s.appearance, license: s.license, compatNotes: s.compatNotes }, input);
      id = t.id;
      created++;
    } else {
      id = existing.id;
      const t = await themes.getThemeForOwner(db, studio.userId, id);
      const latest = t.draft ?? t.current;
      const newHash = await versionHash({ hostname: s.hostname, pathScope: s.pathScope, css: report.css });
      await themes.updateMeta(db, studio.userId, id, { title: s.title, description: s.description, tags: s.tags, appearance: s.appearance, license: s.license, compatNotes: s.compatNotes });
      if (latest?.hash === newHash && t.status === 'published') {
        if (replacing(slugBase)) await addPreviews(db, studio.userId, id, s, slugBase);
        unchanged++;
        continue;
      }
      await themes.saveDraftVersion(db, studio.userId, id, { ...input, changeNotes: 'Updated style sheet.' });
      updated++;
    }

    // Screenshots: only added when the theme has none, so re-running never duplicates them, or when asked to replace
    // them (SEED_REPLACE_PREVIEWS: the seed names of re-shot themes, comma separated, or "all").
    const have = (await themes.getThemeForOwner(db, studio.userId, id)).previews.length;
    if (have === 0 || replacing(slugBase)) await addPreviews(db, studio.userId, id, s, slugBase);
    await themes.publish(db, studio.userId, id, { permissionConfirmed: true });
  }
  console.log(`Seed complete: ${created} created, ${updated} updated, ${unchanged} unchanged, ${retired} taken offline (retired).`);

  // The Studio's looks as collections (repo/collections.ts): a look is what its themes' titles begin with, before
  // " for <website>". Each look that has two or more published themes gets a collection of that name. One that is there
  // already keeps its name, words and order, and is only given the themes it lacks; nothing is ever taken out here.
  const looks = new Map<string, string[]>();
  for (const t of (await db.find('themes', ['ownerId', '==', studio.userId])).filter((x) => x.status === 'published').sort((a, b) => a.title.localeCompare(b.title))) {
    if (!t.title.includes(' for ')) continue;
    const look = t.title.split(' for ')[0].trim();
    looks.set(look, [...(looks.get(look) ?? []), t.id]);
  }
  const had = await collections.listOwnCollections(db, studio.userId);
  let bundled = 0;
  for (const [look, ids] of looks) {
    if (ids.length < collections.SHOWN_FROM) continue;
    const c = had.find((x) => x.title === look);
    const inIt = c?.all.map((t) => t.id) ?? [];
    const next = [...inIt, ...ids.filter((id) => !inIt.includes(id))];
    if (c && next.length === inIt.length) continue;
    await collections.saveCollection(db, studio.userId, { title: c?.title ?? look, description: c?.description ?? `The ${look} look, made for ${ids.length} websites.`, themeIds: next }, c?.id);
    bundled++;
  }
  console.log(`Collections: ${bundled} made or added to, ${looks.size} looks in all.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
