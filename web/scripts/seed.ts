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
import { bundleLooks } from './studio-collections';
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
  /** Its script, if it has one: the text is in seed/themes beside the CSS; `about` says what it does. */
  script?: { file: string; about: string };
  /** Not in the library any more (website-design-themes/library.json): taken offline, kept to be brought back. */
  retired?: boolean;
}

const root = path.resolve('seed');
/** SEED_ONLY=a,b: only these themes (their seed names) are looked at; every other theme and the collections are left as they are. */
const onlyThese = new Set((process.env.SEED_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const seeds = (JSON.parse(readFileSync(path.join(root, 'themes.json'), 'utf8')) as Seed[]).filter((s) => !onlyThese.size || onlyThese.has(s.file.replace(/\.css$/, '')));
if (onlyThese.size && seeds.length !== onlyThese.size) throw new Error(`SEED_ONLY names ${onlyThese.size} themes, ${seeds.length} of them are in seed/themes.json`);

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

    // (a theme is known by its title. The themes called "… · Ultra" were called "… · Bold" for a few hours on
    // 2026-12-31 (name-levels.ts puts a library right): one still under the other word is found and renamed here,
    // never made a second time. No look has both a Bold and an Ultra theme for one website.)
    const mine = await db.find('themes', ['ownerId', '==', studio.userId]);
    const other = s.title.replace(/· (Ultra|Bold)$/, (_, w) => (w === 'Ultra' ? '· Bold' : '· Ultra'));
    const existing = mine.find((t) => t.title === s.title) ?? mine.find((t) => t.title === other);
    // Retired (not in website-design-themes/library.json): taken offline the way an owner unpublishes, so it can be
    // republished from the dashboard; never created. Its files stay in the repo and in seed/.
    if (s.retired) {
      if (existing?.status === 'published') {
        await themes.unpublishByOwner(db, studio.userId, existing.id);
        retired++;
      }
      continue;
    }
    const script = s.script ? { code: readFileSync(path.join(root, 'themes', s.script.file), 'utf8').trim(), about: s.script.about } : null;
    const input = { css, pathScope: s.pathScope, changeNotes: 'Initial release.', ...(script ? { script } : {}) };
    let id: string;
    if (!existing) {
      const t = await themes.createDraft(db, studio.userId, { title: s.title, description: s.description, hostname: s.hostname, tags: s.tags, appearance: s.appearance, license: s.license, compatNotes: s.compatNotes }, input);
      id = t.id;
      created++;
    } else {
      id = existing.id;
      const t = await themes.getThemeForOwner(db, studio.userId, id);
      const latest = t.draft ?? t.current;
      const newHash = await versionHash({ hostname: s.hostname, pathScope: s.pathScope, css: report.css, ...(script ? { script } : {}) });
      await themes.updateMeta(db, studio.userId, id, { title: s.title, description: s.description, tags: s.tags, appearance: s.appearance, license: s.license, compatNotes: s.compatNotes });
      if (latest?.hash === newHash && t.status === 'published') {
        if (replacing(slugBase)) await addPreviews(db, studio.userId, id, s, slugBase);
        // (its listing changed all the same, a title or a tag: that went to the working copy above, and is published
        // here, or the public would keep the old words)
        const now = await db.get('themes', id);
        if (now && themes.metaChanged(now)) await themes.publish(db, studio.userId, id, { permissionConfirmed: true });
        unchanged++;
        continue;
      }
      await themes.saveDraftVersion(db, studio.userId, id, { ...input, changeNotes: script ? 'Updated.' : 'Updated style sheet.' });
      updated++;
    }

    // Screenshots: only added when the theme has none, so re-running never duplicates them, or when asked to replace
    // them (SEED_REPLACE_PREVIEWS: the seed names of re-shot themes, comma separated, or "all").
    const have = (await themes.getThemeForOwner(db, studio.userId, id)).previews.length;
    if (have === 0 || replacing(slugBase)) await addPreviews(db, studio.userId, id, s, slugBase);
    await themes.publish(db, studio.userId, id, { permissionConfirmed: true });
  }
  console.log(`Seed complete: ${created} created, ${updated} updated, ${unchanged} unchanged, ${retired} taken offline (retired).`);

  // the Studio's looks as collections (studio-collections.ts)
  if (onlyThese.size) return;
  const done = await bundleLooks(db, studio.userId);
  console.log(`Collections: ${done.made} made or added to, ${done.looks} looks in all.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
