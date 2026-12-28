// The site's admission review, tried on themes of the seed (seed/themes.json) before they go anywhere: each is
// handed in the way a person's upload is (an ordinary account, its CSS, script, pictures and screenshots), the
// review's checks are run on it, and what each check said is printed. Only ever on a local database: it refuses to run
// without FIRESTORE_EMULATOR_HOST. With OPENAI_MODERATION_KEY and OPENAI_SCRIPT_REVIEW_KEY set, the text, picture and
// script checks are the real ones (a few cents); without them those checks say they are not set up.
//   SEED_ONLY=a,b FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 NODE_ENV=development DATA_DIR=<a scratch folder> node scripts/run.mjs review-trial
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { processImage, storeMedia } from '../src/lib/media';
import { db as openDb } from '../src/lib/server';
import { createUser, updateProfile } from '../src/lib/repo/accounts';
import * as themes from '../src/lib/repo/themes';
import { latestRuns, processSubmission, submitTheme } from '../src/lib/review/pipeline';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('review-trial runs on a local database only (set FIRESTORE_EMULATOR_HOST)');
const root = path.resolve('seed');
const only = new Set((process.env.SEED_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean));
if (!only.size) throw new Error('Name the themes to try: SEED_ONLY=a,b');
type Seed = { file: string; title: string; hostname: string; pathScope: never; description: string; tags: string[]; appearance: never; license: string; compatNotes: string; previewAlt: string; pictures?: { file: string; hash: string }[]; script?: { file: string; about: string } };
const seeds = (JSON.parse(readFileSync(path.join(root, 'themes.json'), 'utf8')) as Seed[]).filter((s) => only.has(s.file.replace(/\.css$/, '')));

(async () => {
  const db = openDb();
  const stamp = Date.now().toString(36);
  const user = await createUser(db, { email: `trial-${stamp}@whimsyweb.invalid`, name: 'Review trial' });
  await updateProfile(db, user.id, { username: `trial-${stamp}`, displayName: 'Review trial', bio: '' });
  let failed = 0;
  for (const s of seeds) {
    const slug = s.file.replace(/\.css$/, '');
    let css = readFileSync(path.join(root, 'themes', s.file), 'utf8');
    for (const p of s.pictures ?? []) {
      const img = await processImage(readFileSync(path.join(root, 'pictures', p.file)), 'art');
      // (kept the way an uploaded picture is, and named in the CSS by what it comes to here: as the seed does)
      const hash = createHash('sha256').update(img.data).digest('hex');
      if (!(await db.get('pictures', hash))) await storeMedia(db, user.id, img, hash);
      css = css.split(`ww-pic:${p.hash}`).join(`ww-pic:${hash}`);
    }
    const script = s.script ? { code: readFileSync(path.join(root, 'themes', s.script.file), 'utf8').trim(), about: s.script.about } : null;
    // (a title of its own: the same title twice under different owners is fine, but the trial may be run again)
    const t = await themes.createDraft(db, user.id, { title: `${s.title} (trial ${stamp})`.slice(0, 60), description: s.description, hostname: s.hostname, tags: s.tags, appearance: s.appearance, license: s.license, compatNotes: s.compatNotes }, { css, pathScope: s.pathScope, changeNotes: 'Initial release.', ...(script ? { script } : {}) });
    for (const role of ['before', 'after'] as const) {
      const file = ['png', 'jpg'].map((ext) => path.join(root, 'previews', `${slug}-${role}.${ext}`)).find((f) => existsSync(f));
      if (!file) throw new Error(`Missing preview for ${slug} (${role})`);
      const { id: mediaId } = await storeMedia(db, user.id, await processImage(readFileSync(file), 'preview'));
      await themes.addPreview(db, user.id, t.id, mediaId, role, `${s.previewAlt} ${role}`);
    }
    const sub = await submitTheme(db, user.id, t.id, { permissionConfirmed: true, acceptTerms: true });
    await processSubmission(db, sub.id);
    const after = await db.get('submissions', sub.id);
    const runs = await latestRuns(db, sub.id);
    // What stands in the way of publishing: a check that must pass and did not. The two picture checks cannot run here:
    // the known-material check (hash) has its provider on the live site only, and picture moderation (images) is
    // skipped until that one has passed. They are named apart and not counted against the theme.
    const stuck = [...runs.values()].filter((r) => r.blocking && r.result !== 'PASSED');
    const here = stuck.filter((r) => r.check !== 'hash' && !(r.check === 'images' && r.result === 'SKIPPED')).map((r) => r.check);
    console.log(`\n${s.title}: ${after?.status}${here.length ? `  BLOCKED by: ${here.join(', ')}` : ''}${after?.blocking && !here.length ? '  (held here only by the two picture checks, which this machine cannot run)' : ''}${after?.flagged ? '  (flagged: a reviewer looks at it)' : ''}${after?.checkErrors ? '  (a check failed to run)' : ''}`);
    for (const [check, r] of runs) {
      console.log(`  ${check.padEnd(11)} ${r.result.padEnd(9)} ${r.provider || ''}${r.costUsd ? `  $${r.costUsd.toFixed(4)}` : ''}${r.error ? `  error: ${String(r.error).slice(0, 160)}` : ''}`);
      for (const f of (r.findings ?? []).slice(0, 8)) console.log(`      - ${JSON.stringify(f).slice(0, 260)}`);
    }
    if (after?.status !== 'PENDING_REVIEW' || here.length || after.checkErrors) failed++;
  }
  console.log(failed ? `\n${failed} would NOT reach a reviewer cleanly` : '\nAll reached the reviewer\'s queue; nothing stands in the way but the two picture checks (known material, then picture moderation), which only the live site can run.');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
