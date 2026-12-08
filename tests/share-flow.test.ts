// Sharing a theme: automatic checks, AI (here a stand-in), refusals and second looks, and the pictures that come along.
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'ww-share-'));

import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import * as moderation from '../web/src/lib/repo/moderation';
import * as themes from '../web/src/lib/repo/themes';
import { acceptPicture, themePicture } from '../web/src/lib/pictures';
import { checkPicture, readVerdict, type Verdict } from '../web/src/lib/picture-check';
import * as share from '../web/src/lib/share';
import { bringIn, fetchPictures, forSharing } from '../src/community/pictures';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const why = async (fn: () => unknown): Promise<string> => {
  try {
    await fn();
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const fine: Verdict = { ok: true, reason: 'fine', mayBePrivate: false };
const no = (reason: string): Verdict => ({ ok: false, reason, mayBePrivate: false });
const png = (color: string, w = 800) => sharp({ create: { width: w, height: 500, channels: 3, background: color } }).png().toBuffer();

(async () => {
  const db = testDb();
  const ann = (await accounts.createUser(db, { email: 'ann@example.com' }));
  const mod = (await accounts.createUser(db, { email: 'mod@example.com' }));
  await db.put('config', { id: 'admins', emails: ['mod@example.com'] });
  await db.put('config', { id: 'door', emails: ['ann@example.com', 'bea@example.com'] });

  // ---- what the AI says, read strictly
  const said = (v: unknown, stop = 'end_turn') => readVerdict({ stop_reason: stop, content: [{ type: 'thinking' }, { type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }] });
  ok('a clear yes is a yes', said({ allowed: true, reason: 'fine', may_be_private: true }).ok && said({ allowed: true, reason: 'fine', may_be_private: true }).mayBePrivate);
  ok('anything else is a no', [said({ allowed: true, reason: 'sexual' }), said({ allowed: 'true', reason: 'fine' }), said({ allowed: false, reason: 'fine' }), said('yes, allow it'), said({ allowed: true, reason: 'fine' }, 'refusal'), said({ allowed: true, reason: 'fine' }, 'max_tokens'), readVerdict(null), readVerdict({})].every((v) => !v.ok));
  ok('when it cannot be asked, nothing gets through', /try again/i.test(await why(() => checkPicture(Buffer.from('x'), 'art', { key: 'k', fetch: (async () => new Response('', { status: 529 })) as unknown as typeof fetch }))));

  // ---- pictures
  let asked = 0;
  const check = (v: Verdict) => async () => (asked++, v);
  const good = await acceptPicture(db, ann.id, await png('#aabbcc'), 'art', check(fine));
  ok('a fine picture is kept, under its fingerprint', good.hash.length === 64);
  const bad = await png('#112233');
  ok('a bad one is not, and says why', /sexual/.test(await why(() => acceptPicture(db, ann.id, bad, 'avatar', check(no('sexual'))))) && (await db.find('media', null)).length === 1);
  asked = 0;
  ok('...and is not looked at (or paid for) again', (await why(() => acceptPicture(db, ann.id, bad, 'avatar', check(fine)))) !== '' && asked === 0);
  ok('the moderators can see who tried', (await moderation.listModerationLog(db, mod.id)).some((l) => l.action === 'refused-picture'));
  await why(async () => acceptPicture(db, ann.id, await png('#445566'), 'preview', check(no('child_safety'))));
  ok('...the worst stands out', (await moderation.listModerationLog(db, mod.id)).some((l) => l.action.startsWith('URGENT')));
  ok('...and they cannot share until someone has looked', !!(await db.get('people', ann.id))!.sharingPaused);
  await db.put('people', { ...(await db.get('people', ann.id))!, sharingPaused: null });
  let n = 0;
  while (!(await why(async () => acceptPicture(db, ann.id, await png('#00' + (1000 + n).toString(16).padStart(4, '0')), 'avatar', check(fine)))) && n < 40) n++;
  ok('only so many an hour', n > 5 && n < 16, n);
  await db.drop('counts');

  // ---- sharing
  const meta = (title: string) => ({ title, description: 'Soft and cozy.', hostname: 'en.wikipedia.org', tags: ['cozy'], appearance: 'light', license: 'cc-by-4.0' });
  const licenseOk = await why(() => themes.createDraft(db, ann.id, meta('x1'), { css: 'a{color:red}', pathScope: { mode: 'all' } }));
  const { LICENSES } = await import('../theme-core/src');
  const draft = async (title: string, css: string) => {
    const t = await themes.createDraft(db, ann.id, { ...meta(title), license: LICENSES[0].id }, { css, pathScope: { mode: 'all' } });
    const pic = await acceptPicture(db, ann.id, await png('#' + createHash('md5').update(title).digest('hex').slice(0, 6)), 'preview', check(fine));
    (await themes.addPreview(db, ann.id, t.id, pic.id, 'after', 'A preview'));
    return t;
  };
  void licenseOk;
  const yes = { permissionConfirmed: true };
  const live = async (slug: string) => (await themes.getPublishedThemeBySlug(db, slug)) !== null;
  let read = '';
  const words = (v: Verdict): share.WordsCheck => async (_what, text) => (asked++, (read = text), v);

  const t1 = await draft('Cozy Pages', `body{background:url("ww-pic:${good.hash}")}`);
  await share.shareTheme(db, ann.id, t1.id, yes, words(fine));
  ok('passes: published straight away', (await live('cozy-pages')));
  ok('the AI read everything people will see', ['Cozy Pages', 'Soft and cozy.', 'A preview', 'ww-pic:'].every((x) => read.includes(x)), read);
  const t2 = await draft('Missing Art', `body{background:url("ww-pic:${'0'.repeat(64)}")}`);
  asked = 0;
  ok('a picture nobody looked at stops it, before any AI is asked', /missing/.test(await why(() => share.shareTheme(db, ann.id, t2.id, yes, words(fine)))) && asked === 0 && !(await live('missing-art')));
  const unsafe = await draft('Unsafe', '@import "x";');
  asked = 0;
  ok('so does an unsafe design', (await why(() => share.shareTheme(db, ann.id, unsafe.id, yes, words(fine)))) !== '' && asked === 0);

  const t3 = await draft('Rude Theme', 'a{color:red}');
  ok('refused: not published, and told why', /hateful/.test(await why(() => share.shareTheme(db, ann.id, t3.id, yes, words(no('hate'))))) && !(await live('rude-theme')));
  asked = 0;
  ok('trying again unchanged asks nobody and changes nothing', /hateful/.test(await why(() => share.shareTheme(db, ann.id, t3.id, yes, words(fine)))) && asked === 0);
  ok('only a moderator decides a second look', ((await share.appeal(db, ann.id, t3.id, 'It is a pun')), (await why(() => share.resolveAppeal(db, ann.id, t3.id, true)))) !== '');
  ok('...who sees what was asked', (await share.listAppeals(db, mod.id)).length === 1 && (await share.listAppeals(db, mod.id))[0].note === 'It is a pun');
  ok('...meanwhile it waits', /looking/.test(await why(() => share.shareTheme(db, ann.id, t3.id, yes, words(fine)))));
  (await share.resolveAppeal(db, mod.id, t3.id, true));
  ok('found fine: published', (await live('rude-theme')) && (await share.listAppeals(db, mod.id)).length === 0);

  const t4 = await draft('Worse Theme', 'b{color:red}');
  await why(() => share.shareTheme(db, ann.id, t4.id, yes, words(no('scam'))));
  (await share.appeal(db, ann.id, t4.id, ''));
  (await share.resolveAppeal(db, mod.id, t4.id, false));
  ok('turned down: stays off, and cannot be asked again', !(await live('worse-theme')) && (await why(() => share.appeal(db, ann.id, t4.id, 'please'))) !== '' && (await why(() => share.shareTheme(db, ann.id, t4.id, yes, words(fine)))) !== '');
  await themes.saveDraftVersion(db, ann.id, t4.id, { css: 'b{color:green}', pathScope: { mode: 'all' } });
  await share.shareTheme(db, ann.id, t4.id, yes, words(fine));
  ok('changed, it is checked afresh', (await live('worse-theme')));

  const t5 = await draft('Sneaky', 'i{color:red}');
  ok('swapped while it was being read: not published', /changed/.test(await why(() => share.shareTheme(db, ann.id, t5.id, yes, async () => (await themes.saveDraftVersion(db, ann.id, t5.id, { css: 'i{color:blue}', pathScope: { mode: 'all' } }), fine)))) && !(await live('sneaky')));
  const t6 = await draft('Worst', 'u{color:red}');
  await why(() => share.shareTheme(db, ann.id, t6.id, yes, words(no('child_safety'))));
  await db.put('people', { ...(await db.get('people', ann.id))!, sharingPaused: null });
  ok('the worst cannot be appealed', (await why(() => share.appeal(db, ann.id, t6.id, 'x'))) !== '' && (await share.listAppeals(db, mod.id)).length === 0);
  ok('words on a public listing or profile are read before they are saved', /hateful/.test(await why(() => share.requireFineWords('a profile', 'x', words(no('hate'))))));

  // ---- downloading: the pictures come along
  const data = (await themePicture(db, good.hash))!;
  ok('a published theme’s picture can be downloaded', !!data && createHash('sha256').update(data).digest('hex') === good.hash);
  const site = (body: Buffer | null) => (async () => new Response(body ? new Uint8Array(body) : null, { status: body ? 200 : 404 })) as unknown as typeof fetch;
  const payload = (await themes.getVersionPayload(db, t1.id))!;
  const kept: Record<string, { data: string }> = {};
  const css = await bringIn(payload.css, await fetchPictures([good.hash], 'https://x.example', site(data)), async (i) => void Object.assign(kept, i));
  ok('it arrives with the theme and is kept in the browser', /ww-asset-art:[a-f0-9]{12}/.test(css) && !css.includes('ww-pic') && Object.values(kept)[0].data.startsWith('data:image/webp;base64,'), css);
  const before = Object.keys(kept).length;
  const about = (await themes.getVersionSummary(db, t1.id))!;
  ok('what anyone may know about a theme names its pictures, without its CSS', about.pictures.join() === good.hash && !('css' in about) && about.hash === payload.hash, about);
  const got = () => themes.hasDownloaded(db, ann.id, t1.id);
  const before1 = await got();
  await db.put('accounts', { id: ann.id, themes: { had: [t1.id] } });
  const after1 = await got();
  await db.put('accounts', { id: ann.id, frozen: true, themes: { had: [t1.id] } });
  ok('its CSS is for whoever downloaded it (and is not suspended)', !before1 && after1 && !(await got()));
  await db.put('accounts', { id: ann.id });
  ok('a swapped picture is refused', /not the one/.test(await why(() => fetchPictures([good.hash], 'https://x.example', site(Buffer.from('other'))))) && /download/.test(await why(() => fetchPictures([good.hash], 'https://x.example', site(null)))) && Object.keys(kept).length === before);
  await db.put('people', { ...(await db.get('people', mod.id))!, createdAt: 0 });
  (await moderation.createReport(db, mod.id, t1.id, 'harmful', ''));
  ok('a reported theme takes its pictures with it', !(await live('cozy-pages')) && (await themePicture(db, good.hash)) === null);

  // ---- two people with the same picture, and one leaves
  const bea = (await accounts.createUser(db, { email: 'bea@example.com' }));
  const same = await png('#654321');
  const first = await acceptPicture(db, bea.id, same, 'art', check(fine));
  const only = await acceptPicture(db, bea.id, await png('#987654'), 'art', check(fine));
  await acceptPicture(db, ann.id, same, 'art', check(fine));
  const shared = await draft('Same Picture', `body{background:url("ww-pic:${first.hash}")}`);
  await share.shareTheme(db, ann.id, shared.id, yes, words(fine));
  await accounts.deleteAccount(db, bea.id);
  ok('when one leaves, the other’s theme keeps its picture', (await themePicture(db, first.hash)) !== null);
  ok('...and pictures only they used go with them', (await db.get('pictures', only.hash)) === null);

  // ---- sharing from the extension
  const T = 'ww-asset-art:0123456789ab';
  const out = forSharing(`a{background:url("${T}")}`, new Map([[T, { data: 'data:image/webp;base64,AAAA', w: 1, h: 1, prompt: '' }]]));
  ok('a design’s painted picture is sent along', out.pictures.length === 1 && out.css.includes(T));
  const gone = forSharing(`a{background:url("${T}")}`, new Map());
  ok('one that is gone becomes nothing', gone.pictures.length === 0 && !gone.css.includes('ww-asset'));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
