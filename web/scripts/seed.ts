// Publishes the starter themes under the "Web Whimsy Studio" account. Repeatable: running it again creates no
// duplicates; a theme whose CSS changed gets a NEW version (older installs are untouched).
// Run against the Firestore emulator (FIRESTORE_EMULATOR_HOST set): npm run db:seed   (screenshots come from `npm run seed:capture`, already committed in seed/previews)
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { processImage, storeMedia } from '../src/lib/media';
import { db as openDb } from '../src/lib/server';
import { ensureOfficialAccount } from '../src/lib/repo/accounts';
import * as themes from '../src/lib/repo/themes';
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
}

const root = path.resolve('seed');
const seeds = JSON.parse(readFileSync(path.join(root, 'themes.json'), 'utf8')) as Seed[];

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

  for (const s of seeds) {
    const slugBase = s.file.replace(/\.css$/, '');
    const css = readFileSync(path.join(root, 'themes', s.file), 'utf8');
    const report = validateCommunityCss(css);
    if (!report.ok) throw new Error(`${s.title}: CSS is invalid: ${report.errors.map((e) => e.message).join('; ')}`);

    const existing = (await db.find('themes', ['ownerId', '==', studio.userId])).find((t) => t.title === s.title);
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
        unchanged++;
        continue;
      }
      await themes.saveDraftVersion(db, studio.userId, id, { ...input, changeNotes: 'Updated style sheet.' });
      updated++;
    }

    // Screenshots: only added when the theme has none, so re-running never duplicates them.
    const have = (await themes.getThemeForOwner(db, studio.userId, id)).previews.length;
    if (have === 0) {
      for (const role of ['before', 'after'] as const) {
        const file = path.join(root, 'previews', `${slugBase}-${role}.png`);
        if (!existsSync(file)) throw new Error(`Missing preview ${file}. Run: npm run seed:capture`);
        const { id: mediaId } = await storeMedia(db, studio.userId, await processImage(readFileSync(file), 'preview'));
        await themes.addPreview(db, studio.userId, id, mediaId, role, `${s.previewAlt}${role === 'before' ? ' without the theme' : ` with the ${s.title} theme`}`);
      }
    }
    await themes.publish(db, studio.userId, id, { permissionConfirmed: true });
  }
  console.log(`Seed complete: ${created} created, ${updated} updated, ${unchanged} unchanged.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
