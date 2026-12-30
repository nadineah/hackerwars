// The extension side of the website integration: sender validation, payload re-validation, confirmation, undo.
const mem: Record<string, any> = {};
(globalThis as any).chrome = {
  runtime: { id: 'me' },
  storage: {
    local: {
      get: async (k: any) => (k === null ? { ...mem } : Array.isArray(k) ? Object.fromEntries(k.map((x: string) => [x, mem[x]])) : { [k]: mem[k] }),
      set: async (o: any) => void Object.assign(mem, JSON.parse(JSON.stringify(o))),
      remove: async (k: any) => void (Array.isArray(k) ? k : [k]).forEach((x: string) => delete mem[x]),
    },
  },
};

import { DRAFT_TTL_MS, REQUEST_TTL_MS, confirmGone, createDraft, decide, handleExternal, keyMatches, originsFromMatches, popOut, summary, windowClosed, type Deps, type Draft, type Req } from '../src/community/external';
import { getAllConversations, putConversation, getAllDesigns, getCommunityDesigns, getDesignsForHost, installCommunityDesign, joinCollection, removeDesign, upsertDesign } from '../src/shared/storage';
import { appliesOn, appliesTo } from '../src/shared/scope';
import { changedSinceInstall, type Design } from '../src/shared/types';
import { INTEGRATION_PROTOCOL_VERSION as P, THEME_FORMAT_VERSION, validateCommunityCss, versionHash, type PathScope, type ThemeVersionPayload } from '../theme-core/src';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const ORIGIN = 'https://themes.example';
const TID = '11111111-1111-4111-8111-111111111111';
const VID = '22222222-2222-4222-8222-222222222222';
const VID2 = '33333333-3333-4333-8333-333333333333';
const WEB = { origin: ORIGIN };

let clock = 1_000_000;
let seq = 0;
let sessionReqs: Record<string, Req> = {};
let sessionDrafts: Record<string, Draft> = {};
let fetched: string[] = [];
let respond: (url: string) => { status?: number; body?: unknown; throws?: boolean; text?: string };
let opened: string[] = [];
let failOpen = false;
let closedWindows: number[] = [];
let closedPages: number[] = [];
let duringOpen: ((id: string, windowId: number) => Promise<void>) | null = null;
let tabs: { id: number; url: string }[] = [];
let applied = new Set<string>();
let reviewAnswer: { json: unknown } | { whyNot: string } = { whyNot: 'not set' };

const taken: string[] = [];
let limit = '';
let noPictures = false;
const downloaded: string[] = [];
const previews: Parameters<Deps['openPreview']>[0][] = [];
const deps: Deps = {
  allowedOrigins: () => [ORIGIN],
  extensionVersion: () => '0.2.0',
  fetch: (async (url: string, init: any) => {
    fetched.push(url);
    const r = respond(url);
    if (r.throws) throw new Error('offline');
    const status = r.status ?? 200;
    const text = r.text ?? JSON.stringify(r.body);
    return { ok: status >= 200 && status < 300, status, text: async () => text, _init: init };
  }) as any,
  now: () => clock,
  randomId: () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
  loadRequests: async () => JSON.parse(JSON.stringify(sessionReqs)),
  saveRequests: async (r) => void (sessionReqs = JSON.parse(JSON.stringify(r))),
  loadDrafts: async () => JSON.parse(JSON.stringify(sessionDrafts)),
  saveDrafts: async (d) => void (sessionDrafts = JSON.parse(JSON.stringify(d))),
  openConfirm: async (id, _key, tabId) => {
    if (failOpen) throw new Error('no window');
    opened.push(id);
    await duringOpen?.(id, 500 + opened.length);
    return tabId !== undefined ? undefined : 500 + opened.length; // (over the page that asked: no window)
  },
  closeInPage: async (tabId) => void closedPages.push(tabId),
  closeWindow: async (id) => void closedWindows.push(id),
  communityDesigns: getCommunityDesigns,
  ownDesigns: async () => (await getAllDesigns()).filter((d) => !d.community),
  downloadReview: async () => reviewAnswer,
  draftOf: async (d) => ({ title: d.name, hostname: d.host, pathScope: { mode: 'all' }, css: d.css }),
  install: (d) => installCommunityDesign(d),
  remove: (h, id) => removeDesign(h, id),
  tabsOn: async (h) => tabs.filter((t) => new URL(t.url).hostname === h),
  appliedIn: async (tabId, designId) => applied.has(`${tabId}:${designId}`),
  signIn: async () => false,
  signOut: async () => false,
  downloadCss: async (_origin, id) => {
    const css = (respond('').body as { css?: string } | undefined)?.css;
    downloaded.push(id);
    return css === undefined ? { whyNot: 'gone' } : { css };
  },
  openPreview: async (p) => void previews.push(p),
  fetchPictures: async () => {
    if (noPictures) throw new Error('offline');
    return new Map();
  },
  withPictures: async (css) => css,
  mayTake: async (id) => (taken.push(id), limit),
  joinCollection: (origin, themeIds, collection) => joinCollection(origin, themeIds, collection),
};

async function payload(over: Partial<ThemeVersionPayload> = {}, rehash = true): Promise<ThemeVersionPayload> {
  const pathScope: PathScope = over.pathScope ?? { mode: 'prefix', paths: ['/wiki'] };
  const css = over.css ?? 'body { background: #f6efdf; color: #3a2f25; }';
  const hostname = over.hostname ?? 'en.wikipedia.org';
  const p: ThemeVersionPayload = {
    formatVersion: THEME_FORMAT_VERSION, themeId: TID, versionId: VID, version: 1, slug: 'paper-trail', title: 'Paper Trail',
    creator: { username: 'whimsyweb-studio', displayName: 'Web Whimsy Studio' }, appearance: 'light', license: 'cc-by-4.0',
    hostname, pathScope, css, hash: '', minExtensionVersion: '0.2.0', publishedAt: new Date(clock).toISOString(), ...over,
  };
  p.hash = over.hash ?? (rehash ? await versionHash({ hostname: p.hostname, pathScope: p.pathScope, css: p.css }) : 'f'.repeat(64));
  // what the website says about it (its CSS is asked for separately, below)
  return { ...p, cssBytes: p.css.length, pictures: [] } as ThemeVersionPayload;
}
const reset = () => {
  for (const k of Object.keys(mem)) delete mem[k];
  sessionReqs = {}; sessionDrafts = {}; fetched = []; opened = []; closedWindows = []; failOpen = false; tabs = []; applied = new Set(); seq = 0;
  respond = () => ({ status: 404 });
};
const call = (msg: any, sender: any = WEB) => handleExternal(msg, sender, deps);
const install = (extra: any = {}) => call({ type: 'whimsyweb:install', protocol: P, themeId: TID, ...extra });
const mine = (host = 'en.wikipedia.org') => getDesignsForHost(host);
const own = (over: Partial<Design> = {}): Design => ({ id: 'own1', host: 'en.wikipedia.org', scope: 'site', name: 'My look', prompt: 'make it green', css: 'body{color:green}', ops: [], enabled: true, createdAt: 1, updatedAt: 1, ...over });

(async () => {
  // ================================================================== who may talk to us
  reset();
  ok('origins come from exact manifest patterns only', JSON.stringify(originsFromMatches(['https://a.example/*', 'http://localhost:3000/*', '<all_urls>', '*://*/*', 'https://*.evil.com/*', 'https://b.example/path/*'])) === JSON.stringify(['https://a.example', 'http://localhost:3000']));
  for (const [name, sender] of [['an unlisted website', { origin: 'https://evil.example' }], ['a lookalike origin', { origin: 'https://themes.example.evil.io' }], ['another extension', { id: 'other-ext', origin: ORIGIN }], ['no origin at all', {}], ['http downgrade of the same host', { origin: 'http://themes.example' }]] as const) {
    const r: any = await call({ type: 'whimsyweb:ping', protocol: P }, sender);
    ok(`rejects ${name}`, !r.ok && r.code === 'forbidden-origin', r);
  }
  ok('every message type is refused for a bad origin, with no side effects', (await Promise.all(['whimsyweb:install', 'whimsyweb:status', 'whimsyweb:installed', 'whimsyweb:get-draft', 'whimsyweb:uninstall'].map((type) => call({ type, protocol: P, themeId: TID }, { origin: 'https://evil.example' })))).every((r: any) => !r.ok && r.code === 'forbidden-origin') && fetched.length === 0 && opened.length === 0);
  for (const bad of [null, undefined, 'ping', 42, [], {}, { type: 5, protocol: P }]) ok(`malformed message ${JSON.stringify(bad)} is rejected`, !(await call(bad as any) as any).ok);
  ok('wrong protocol version is refused', ((await call({ type: 'whimsyweb:ping', protocol: P + 1 })) as any).code === 'unsupported-protocol' && ((await call({ type: 'whimsyweb:ping' })) as any).code === 'unsupported-protocol');
  ok('unknown message types are refused (no way to run code or read data)', (await Promise.all(['whimsyweb:eval', 'whimsyweb:getStorage', 'whimsyweb:setSettings', 'whimsyweb:readPage', '__proto__', 'constructor'].map((t) => call({ type: t, protocol: P })))).every((r: any) => r.code === 'bad-request'));
  const ping: any = await call({ type: 'whimsyweb:ping', protocol: P });
  ok('ping reports version and capabilities', ping.ok && ping.extensionVersion === '0.2.0' && ping.capabilities.includes('install-theme'));

  // ================================================================== payload validation (the server is untrusted too)
  const attempt = async (p: any, extra: any = {}, status = 200) => {
    reset();
    respond = () => ({ status, body: p });
    return (await install(extra)) as any;
  };
  const good = await payload();
  let r = await attempt(good);
  ok('a valid theme is fetched from the sender origin API and waits for confirmation', r.ok && !!r.requestId && fetched[0] === `${ORIGIN}/api/v1/themes/${TID}` && opened.length === 1 && sessionReqs[r.requestId].state === 'awaiting-confirmation', { r, fetched });
  ok('the theme was NOT stored or applied before the user confirmed', (await getAllDesigns()).length === 0);
  r = await attempt(await payload({ versionId: VID }), { versionId: VID });
  ok('an exact version is requested with ?version=', fetched[0] === `${ORIGIN}/api/v1/themes/${TID}?version=${VID}`, fetched);
  ok('nor was its CSS downloaded', downloaded.length === 0);
  const badCss: [string, any, string][] = [
    ['CSS with @import', await payload({ css: '@import url(https://evil.example/x.css); body{color:red}' }), 'invalid-theme'],
    ['remote image url', await payload({ css: 'body{background:url(https://evil.example/t.png)}' }), 'invalid-theme'],
    ['javascript in CSS', await payload({ css: 'body{background:url(javascript:alert(1))}' }), 'invalid-theme'],
    ['oversized CSS', await payload({ css: 'a{color:red}'.repeat(10_000) }), 'invalid-theme'],
    ['a hash that does not match', await payload({}, false), 'integrity'],
    ['CSS changed after hashing', { ...good, css: 'body{color:red}' }, 'integrity'],
    ['scope changed after hashing', { ...good, pathScope: { mode: 'all' } }, 'integrity'],
  ];
  for (const [name, p, code] of badCss) {
    r = await attempt(p);
    const said = await decide(r.requestId, true, deps);
    ok(`refuses ${name} (${code}) once downloaded, and keeps nothing`, !said.ok && sessionReqs[r.requestId].code === code && (await getAllDesigns()).length === 0, sessionReqs[r.requestId]);
  }
  r = await attempt(await payload({ hostname: 'www.twitch.tv', pathScope: { mode: 'all' } }));
  ok('a theme may be for any public website', r.ok && (await decide(r.requestId, true, deps)).ok && (await mine('www.twitch.tv')).length === 1, r);
  taken.length = downloaded.length = 0;
  limit = 'You have had your free theme.';
  r = await attempt(good);
  const over = await decide(r.requestId, true, deps);
  ok('past the limit, its CSS is not even downloaded', !over.ok && over.message === limit && downloaded.length === 0 && (await getAllDesigns()).length === 0, over);
  const told: any = await handleExternal({ type: 'whimsyweb:status', protocol: P, requestId: r.requestId }, WEB, deps);
  ok('...and the website is told why, not that they declined', told.state === 'failed' && told.code === 'not-allowed' && told.message === limit, told);
  limit = '';
  const cases: [string, any, string][] = [
    ['a private address', await payload({ hostname: 'printer.local' }), 'unsupported-target'],
    ['a sign-in website', await payload({ hostname: 'login.example.com' }), 'unsupported-target'],
    ['a hostname with a wildcard/port', await payload({ hostname: 'en.wikipedia.org:8080' }), 'unsupported-target'],
    ['too many pictures', { ...good, pictures: Array(50).fill('0'.repeat(64)) }, 'invalid-theme'],
    ['a path scope with a wildcard', await payload({ pathScope: { mode: 'prefix', paths: ['/wiki/*'] } as any }), 'invalid-theme'],
    ['a sign-in page in scope', await payload({ pathScope: { mode: 'exact', paths: ['/login'] } }), 'invalid-theme'],
    ['an unknown format version', await payload({ formatVersion: 99 as any }), 'invalid-theme'],
    ['a different theme id than requested', await payload({ themeId: '99999999-9999-4999-8999-999999999999' }), 'invalid-theme'],
    ['an extension that is too old', await payload({ minExtensionVersion: '9.0.0' }), 'too-old'],
    ['a payload that is not an object', 'hello', 'invalid-theme'],
    ['a missing title', { ...good, title: '' }, 'invalid-theme'],
    ['a bad appearance', { ...good, appearance: 'neon' }, 'invalid-theme'],
  ];
  for (const [name, p, code] of cases) {
    r = await attempt(p);
    ok(`refuses ${name} (${code}) and opens no window`, !r.ok && r.code === code && opened.length === 0 && Object.keys(sessionReqs).length === 0, r);
  }
  r = await attempt(await payload({ versionId: VID2 }), { versionId: VID });
  ok('a version other than the one requested is refused', !r.ok && r.code === 'invalid-theme', r);
  r = await attempt(null, {}, 404);
  ok('unpublished/removed themes report "unavailable"', r.code === 'unavailable', r);
  r = await attempt(null, {}, 500);
  ok('a server error reports "network"', r.code === 'network', r);
  reset(); respond = () => ({ throws: true });
  ok('being offline reports "network"', ((await install()) as any).code === 'network');
  reset(); respond = () => ({ text: 'not json' });
  ok('a non-JSON reply is refused', ((await install()) as any).code === 'invalid-theme');
  reset(); respond = () => ({ text: JSON.stringify(good) + ' '.repeat(250_000) });
  ok('an oversized reply is refused', ((await install()) as any).code === 'invalid-theme');
  for (const bad of ['../etc/passwd', 'x'.repeat(100), '', 5, null, "1' OR '1'='1", `${TID}/../x`]) {
    reset();
    ok(`theme id ${JSON.stringify(bad)} is refused without any network request`, ((await install({ themeId: bad })) as any).code === 'bad-request' && fetched.length === 0);
  }
  reset();
  ok('a bad version id is refused without any network request', ((await install({ versionId: 'x/../y' })) as any).code === 'bad-request' && fetched.length === 0);
  const fetchInit = (await (async () => { reset(); let seen: any; const d2 = { ...deps, fetch: (async (u: string, init: any) => { seen = init; return { ok: false, status: 404, text: async () => '' }; }) as any }; await handleExternal({ type: 'whimsyweb:install', protocol: P, themeId: TID }, WEB, d2); return seen; })());
  ok('the theme is fetched with no cookies, no referrer, no cache, and redirects refused', fetchInit.credentials === 'omit' && fetchInit.referrerPolicy === 'no-referrer' && fetchInit.cache === 'no-store' && fetchInit.redirect === 'error', fetchInit);

  // ================================================================== confirmation, apply, undo
  reset();
  respond = () => ({ body: good });
  await upsertDesign(own());
  await upsertDesign(own({ id: 'page1', scope: 'page', path: '/wiki/Cat', enabled: true, name: 'Cat page' }));
  const a: any = await install();
  const sum = await summary(a.requestId, deps);
  ok('the confirmation names the theme, creator, exact website, pages and origin', !!sum && sum.title === 'Paper Trail' && sum.hostname === 'en.wikipedia.org' && sum.siteName === 'Wikipedia' && sum.scope === '/wiki and below' && sum.origin === ORIGIN && sum.creator === 'Web Whimsy Studio' && !sum.update, sum);
  const st1: any = await call({ type: 'whimsyweb:status', protocol: P, requestId: a.requestId });
  ok('status is "awaiting-confirmation", never "applied", before the user says yes', st1.ok && st1.state === 'awaiting-confirmation' && st1.activeOnOpenTab === undefined, st1);
  // (2026-12-29: a new request takes the waiting one's place: the first is answered "no", the new one waits)
  const firstId = a.requestId;
  const second: any = await install();
  const stFirst: any = await call({ type: 'whimsyweb:status', protocol: P, requestId: firstId });
  ok('a second install while one is waiting takes its place: the first is declined, the new one waits', second.ok && second.requestId !== firstId && stFirst.state === 'declined' && ((await call({ type: 'whimsyweb:status', protocol: P, requestId: second.requestId })) as any).state === 'awaiting-confirmation', { second, stFirst });
  a.requestId = second.requestId;
  ok('another origin cannot read this request status', ((await handleExternal({ type: 'whimsyweb:status', protocol: P, requestId: a.requestId }, { origin: 'https://other.example' }, { ...deps, allowedOrigins: () => [ORIGIN, 'https://other.example'] })) as any).code === 'not-found');
  ok('bad request ids are refused', ((await call({ type: 'whimsyweb:status', protocol: P, requestId: 5 })) as any).code === 'bad-request' && ((await call({ type: 'whimsyweb:status', protocol: P, requestId: 'nope' })) as any).code === 'not-found');

  const dec = await decide(a.requestId, true, deps);
  const designs = await mine();
  const community = designs.find((d) => d.community);
  ok('on approval the theme is stored as the enabled site-wide design with its metadata', dec.ok && !!community && community.enabled && community.scope === 'site' && community.css === good.css && community.community!.versionId === VID && community.community!.origin === ORIGIN && community.name === 'Paper Trail', community);
  ok('the user\'s previous site design was switched off (not deleted) and remembered', designs.find((d) => d.id === 'own1')!.enabled === false && community!.community!.displacedIds.join() === 'own1', designs);
  ok('a design in a different slot (a specific page) is left alone', designs.find((d) => d.id === 'page1')!.enabled === true);
  const tab = { id: 7, url: 'https://en.wikipedia.org/wiki/Cat' };
  tabs = [tab, { id: 8, url: 'https://example.com/' }];
  const st2: any = await call({ type: 'whimsyweb:status', protocol: P, requestId: a.requestId });
  ok('"applied" is reported, but active on an open tab only if the page confirms it', st2.state === 'applied' && st2.activeOnOpenTab === false, st2);
  applied.add(`7:${community!.id}`);
  ok('...and true once the open tab reports the design applied', ((await call({ type: 'whimsyweb:status', protocol: P, requestId: a.requestId })) as any).activeOnOpenTab === true);
  ok('a second approval of the same request is refused', !(await decide(a.requestId, true, deps)).ok && (await mine()).filter((d) => d.community).length === 1);
  const list: any = await call({ type: 'whimsyweb:installed', protocol: P });
  ok('installed list shows what the extension itself holds', list.themes.length === 1 && list.themes[0].themeId === TID && list.themes[0].enabled === true && list.themes[0].version === 1 && list.themes[0].hostname === 'en.wikipedia.org', list);

  // same version again: nothing to confirm
  opened.length = 0;
  const again: any = await install();
  ok('installing the same active version again does not claim a new install and opens no window', again.ok && opened.length === 0 && sessionReqs[again.requestId].state === 'applied' && /already/i.test(sessionReqs[again.requestId].message ?? ''), sessionReqs[again.requestId]);

  // update
  const v2 = await payload({ versionId: VID2, version: 2, css: 'body { background: #fff; }' });
  respond = () => ({ body: v2 });
  // the person changed their installed theme with the AI: an update says that it replaces those changes too
  await upsertDesign({ ...(await mine()).find((d) => d.community)!, aiTouched: true });
  const upChanged: any = await install({ versionId: VID2 });
  ok('an update of a theme the person has changed says that their changes are replaced', (await summary(upChanged.requestId, deps))?.changed === true);
  await decide(upChanged.requestId, false, deps);
  await upsertDesign({ ...(await mine()).find((d) => d.community)!, aiTouched: undefined });
  ok('so does one whose script they changed by hand, or that they edited in Edit Mode; one left as it came does not', changedSinceInstall({ community: { ...(await mine()).find((d) => d.community)!.community!, scriptChanged: true } }) && changedSinceInstall({ ...(await mine()).find((d) => d.community)!, edits: [{}] as any }) && !changedSinceInstall((await mine()).find((d) => d.community)!) && !changedSinceInstall({ aiTouched: true }));
  // changed only after the update was asked for (its confirmation said nothing of changes): a yes applies nothing
  const upLate: any = await install({ versionId: VID2 });
  await upsertDesign({ ...(await mine()).find((d) => d.community)!, aiTouched: true });
  const lateAnswer = await decide(upLate.requestId, true, deps);
  ok('a theme changed while its update was being decided is not replaced unsaid', lateAnswer.ok === false && /You changed/.test(lateAnswer.message ?? '') && (await mine()).find((d) => d.community)!.community!.version === 1 && sessionReqs[upLate.requestId].state === 'failed', lateAnswer);
  await upsertDesign({ ...(await mine()).find((d) => d.community)!, aiTouched: undefined });
  const up: any = await install({ versionId: VID2 });
  const sum2 = await summary(up.requestId, deps);
  ok('a newer version asks to UPDATE and says which version it replaces', !!sum2 && sum2.update?.from === 1 && sum2.version === 2, sum2);
  ok('until confirmed, the installed version is unchanged (no silent update)', (await mine()).find((d) => d.community)!.community!.version === 1);
  ok('...and nothing is said of changes when the person made none', !!sum2 && sum2.changed === false);
  // (the installed one has a chat, as after something was asked of it)
  await putConversation({ id: 'chat-of-v1', host: 'en.wikipedia.org', title: 'Paper Trail', createdAt: 1, updatedAt: 1, designId: community!.id, messages: [] } as any);
  await chrome.storage.local.set({ [`chatUndo:${community!.id}`]: { at: Date.now(), chats: [{ id: 'cleared' }] } });
  await decide(up.requestId, true, deps);
  ok('the chat of the version before goes with it (none of its versions can be brought back as the new one)', !(await getAllConversations()).some((c) => c.designId === community!.id));
  ok('...and so does a cleared chat’s backup', !(await chrome.storage.local.get(`chatUndo:${community!.id}`))[`chatUndo:${community!.id}`]);
  const after = (await mine()).filter((d) => d.community);
  ok('updating replaces the same design in place, keeps what it displaced, and creates no duplicate', after.length === 1 && after[0].id === community!.id && after[0].community!.version === 2 && after[0].css === v2.css && after[0].community!.displacedIds.join() === 'own1', after);

  // undo
  await removeDesign('en.wikipedia.org', community!.id);
  const restored = await mine();
  ok('removing the community theme restores the previous design exactly', restored.length === 2 && restored.find((d) => d.id === 'own1')!.enabled === true && restored.find((d) => d.id === 'own1')!.css === 'body{color:green}' && !restored.some((d) => d.community));

  // decline / window closed / expiry
  reset(); respond = () => ({ body: good });
  const d1: any = await install();
  ok('declining stores nothing and reports "declined"', (await decide(d1.requestId, false, deps)).ok && (await getAllDesigns()).length === 0 && ((await call({ type: 'whimsyweb:status', protocol: P, requestId: d1.requestId })) as any).state === 'declined');
  ok('after declining, a new request is allowed (not stuck busy)', ((await install()) as any).ok);
  const wid = sessionReqs[Object.keys(sessionReqs).at(-1)!].windowId!;
  await windowClosed(wid, deps);
  const closedStatus: any = await call({ type: 'whimsyweb:status', protocol: P, requestId: Object.keys(sessionReqs).at(-1) });
  ok('closing the confirmation window counts as declining', closedStatus.state === 'declined' && (await getAllDesigns()).length === 0, closedStatus);
  const e1: any = await install();
  clock += REQUEST_TTL_MS + 1000;
  ok('an unanswered confirmation expires into "declined" and closes its window', ((await call({ type: 'whimsyweb:status', protocol: P, requestId: e1.requestId })) as any).state === 'declined' && closedWindows.length >= 1);
  ok('...and a later approval of the expired request is refused', !(await decide(e1.requestId, true, deps)).ok && (await getAllDesigns()).length === 0);
  failOpen = true;
  ok('if the confirmation window cannot open, the request fails cleanly', ((await install()) as any).code === 'failed' && Object.values(sessionReqs).every((x) => x.state !== 'awaiting-confirmation'));
  failOpen = false;

  // shown over the page that asked
  reset(); closedPages = []; respond = () => ({ body: good });
  const inPage = { ...WEB, tab: { id: 42 }, frameId: 0 };
  const p1: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage);
  const pr = sessionReqs[p1.requestId];
  ok('a request from a page is confirmed over that page, with a key of its own', p1.ok && pr.tabId === 42 && pr.windowId === undefined && typeof pr.key === 'string' && pr.key.length > 0, pr);
  ok('only the confirmation with that key is answered (a page that frames it itself has none)', (await keyMatches(p1.requestId, pr.key!, deps)) && !(await keyMatches(p1.requestId, '', deps)) && !(await keyMatches(p1.requestId, 'guess', deps)) && !(await keyMatches('nope', pr.key!, deps)));
  const sub: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, { ...WEB, tab: { id: 43 }, frameId: 3 });
  // (2026-12-29: it takes the waiting request's place, as any new request does, and is not shown over the page: a frame has no page of its own to show it over)
  ok('a frame inside the page does not get it over itself', sub.ok && sessionReqs[sub.requestId].tabId === undefined && sessionReqs[p1.requestId].state === 'declined', sessionReqs[sub.requestId]);
  await confirmGone(p1.requestId, deps);
  ok('closing it over the page (or the page moving on) counts as declining', sessionReqs[p1.requestId].state === 'declined' && (await getAllDesigns()).length === 0);
  const p2: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage);
  ok('it can move to a window of its own', (await popOut(p2.requestId, deps)) && sessionReqs[p2.requestId].windowId !== undefined && sessionReqs[p2.requestId].tabId === undefined);
  await confirmGone(p2.requestId, deps);
  ok('...and the page letting go of it then is not a no', sessionReqs[p2.requestId].state === 'awaiting-confirmation' && !(await popOut(p2.requestId, deps)));
  ok('...and it is answered there', (await decide(p2.requestId, true, deps)).ok);
  reset(); closedPages = []; respond = () => ({ body: good });
  // taken away (or closed) while it was still opening
  reset(); respond = () => ({ body: good });
  duringOpen = (id) => confirmGone(id, deps);
  const q1: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage);
  ok('taken off the page before it loaded: a no, not stuck waiting', sessionReqs[q1.requestId].state === 'declined');
  duringOpen = (_id, wid) => windowClosed(wid, deps);
  const q2: any = await install();
  ok('a window closed before its request knew it: a no, not stuck waiting', sessionReqs[q2.requestId].state === 'declined');
  duringOpen = null;
  const q3: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage);
  duringOpen = (id) => confirmGone(id, deps);
  ok('moving to a window: the page letting go meanwhile is not a no', (await popOut(q3.requestId, deps)) && sessionReqs[q3.requestId].state === 'awaiting-confirmation');
  duringOpen = null;
  const answering = decide(q3.requestId, true, deps);
  await windowClosed(sessionReqs[q3.requestId].windowId!, deps);
  ok('closing it while the yes is being carried out does not undo the yes', (await answering).ok && sessionReqs[q3.requestId].state === 'applied');
  // at the same moment
  reset(); respond = () => ({ body: good });
  const both: any[] = await Promise.all([call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage), call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage)]);
  const waitingNow = Object.values(sessionReqs).filter((r) => r.state === 'awaiting-confirmation');
  ok('two installs at once: one waits for an answer, the other is told another is waiting (neither lost)', both.filter((r) => r.ok).length === 1 && both.filter((r) => r.code === 'busy').length === 1 && waitingNow.length === 1 && waitingNow[0].requestId === both.find((r) => r.ok).requestId, { both, waitingNow });
  clock += 60_000; // (the fake reuses window numbers; real ones never repeat)
  reset(); respond = () => ({ body: good });
  const c1: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage);
  const [moved] = await Promise.all([popOut(c1.requestId, deps), confirmGone(c1.requestId, deps)]);
  ok('moving to a window and the page letting go at once: it moves, it is not a no', moved && sessionReqs[c1.requestId].state === 'awaiting-confirmation' && sessionReqs[c1.requestId].windowId !== undefined, { moved, r: sessionReqs[c1.requestId], c1 });
  reset(); respond = () => ({ body: good });
  const c2: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage);
  const [yes] = await Promise.all([decide(c2.requestId, true, deps), confirmGone(c2.requestId, deps)]);
  ok('a yes and the page letting go at once: the yes stands', yes.ok && sessionReqs[c2.requestId].state === 'applied');
  reset(); closedPages = []; respond = () => ({ body: good });
  const p3b: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: TID }, inPage);
  clock += REQUEST_TTL_MS + 1000;
  ok('one left unanswered over a page expires and is taken off the page', ((await call({ type: 'whimsyweb:status', protocol: P, requestId: p3b.requestId })) as any).state === 'declined' && closedPages.includes(42));

  // previewing
  reset(); respond = () => ({ body: good });
  taken.length = 0;
  const preview = (extra: any = {}) => call({ type: 'whimsyweb:preview', protocol: P, themeId: TID, ...extra }) as Promise<any>;
  ok('a preview opens the theme on its website', (await preview()).previewing === true && previews.length === 1 && previews[0].url === 'https://en.wikipedia.org/wiki' && previews[0].design.css === good.css && previews[0].page === `${ORIGIN}/themes/paper-trail`, previews);
  ok('...with nothing installed, counted or left waiting', (await getAllDesigns()).length === 0 && taken.length === 0 && opened.length === 0 && Object.keys(sessionReqs).length === 0);
  respond = () => ({ body: { ...good, css: '@import "x";' } });
  ok('it is checked like any other', (await preview()).code === 'invalid-theme' && previews.length === 1);

  // a moderator trying a submitted version
  const SUB = '11111111-2222-4333-8444-555555555555';
  const review = (submissionId: unknown = SUB) => call({ type: 'whimsyweb:review-preview', protocol: P, submissionId }) as Promise<any>;
  reviewAnswer = { json: { payload: await payload(), pictures: [] } };
  const before = previews.length;
  ok('a moderator can try a submitted version: it opens like a preview, from the review page', (await review()).previewing === true && previews.length === before + 1 && previews.at(-1)!.page === `${ORIGIN}/moderation/themes/${SUB}`);
  reviewAnswer = { json: { payload: { ...(await payload()), css: 'body{color:blue}' }, pictures: [] } };
  ok('...checked like any theme: changed CSS fails its hash', (await review()).code === 'integrity' && previews.length === before + 1);
  reviewAnswer = { whyNot: 'Not found, or not a moderator.' };
  ok('...and refused when the server says no', (await review()).code === 'failed' && (await review('../x')).code === 'bad-request');
  ok('...and only our website may ask', (await handleExternal({ type: 'whimsyweb:preview', protocol: P, themeId: TID }, { origin: 'https://evil.example' }, deps) as any).code === 'forbidden-origin' && (await preview({ themeId: '../x' })).code === 'bad-request');

  // pictures that cannot be downloaded
  reset(); respond = () => ({ body: good });
  taken.length = 0; noPictures = true;
  const n1: any = await install();
  const noPics = await decide(n1.requestId, true, deps);
  ok('a theme whose pictures fail is not installed, and does not count', !noPics.ok && taken.length === 0 && (await mine()).length === 0, { noPics, taken });
  noPictures = false;
  const n2: any = await install();
  ok('...and counts once when it works', (await decide(n2.requestId, true, deps)).ok && taken.length === 1, taken);

  // user already disabled it: reenable path
  reset(); respond = () => ({ body: good });
  const x1: any = await install(); await decide(x1.requestId, true, deps);
  await upsertDesign({ ...(await mine())[0], enabled: false });
  const x2: any = await install();
  const sum3 = await summary(x2.requestId, deps);
  ok('a disabled installed copy asks before turning it back on', !!sum3 && sum3.reenable && sum3.update === null && opened.length === 2, sum3);

  // uninstall via the website
  await decide(x2.requestId, true, deps);
  ok('the website can remove only what it installed itself', ((await call({ type: 'whimsyweb:uninstall', protocol: P, themeId: TID })) as any).ok === true && (await getCommunityDesigns()).length === 0);
  ok('...and not something else', ((await call({ type: 'whimsyweb:uninstall', protocol: P, themeId: TID })) as any).code === 'not-found');
  await upsertDesign(own({ id: 'plain', host: 'github.com' }));
  ok('it cannot remove a design the user made themselves', ((await call({ type: 'whimsyweb:uninstall', protocol: P, themeId: 'plain' })) as any).code === 'bad-request' && (await mine('github.com')).length === 1);

  // ================================================================== path scope in the extension
  const cd = (pathScope: PathScope): Design => ({ ...own({ id: 'c', community: { themeId: TID, versionId: VID, version: 1, slug: 's', hash: 'h', creator: 'x', pathScope, displacedIds: [], origin: ORIGIN, installedAt: 1 } }) });
  ok('a prefix scope applies at segment boundaries only', appliesTo(cd({ mode: 'prefix', paths: ['/wiki'] }), '/wiki/Cat') && appliesTo(cd({ mode: 'prefix', paths: ['/wiki'] }), '/wiki') && !appliesTo(cd({ mode: 'prefix', paths: ['/wiki'] }), '/wikipedia') && !appliesTo(cd({ mode: 'prefix', paths: ['/wiki'] }), '/w/index.php'));
  ok('an exact scope applies to exactly those pages', appliesTo(cd({ mode: 'exact', paths: ['/'] }), '/') && !appliesTo(cd({ mode: 'exact', paths: ['/'] }), '/x'));
  ok('a whole-site community theme still never applies to sign-in, security or payment pages', appliesTo(cd({ mode: 'all' }), '/wiki/Cat') && !appliesTo(cd({ mode: 'all' }), '/login') && !appliesTo(cd({ mode: 'all' }), '/account/security') && !appliesTo(cd({ mode: 'all' }), '/checkout/pay'));
  ok('appliesOn needs the exact host as well', appliesOn(cd({ mode: 'all' }), 'en.wikipedia.org', '/wiki/X') && !appliesOn(cd({ mode: 'all' }), 'de.wikipedia.org', '/wiki/X') && !appliesOn(cd({ mode: 'all' }), 'evil.en.wikipedia.org', '/wiki/X'));
  ok('ordinary designs are unaffected by the community path logic', appliesTo(own(), '/anything') && appliesTo(own({ scope: 'page', path: '/a' }), '/a') && !appliesTo(own({ scope: 'page', path: '/a' }), '/b') && appliesTo(own({ scope: 'site' }), '/login'));

  // ================================================================== draft export (extension -> website)
  reset();
  const draftId = await createDraft({ title: 'Mine', hostname: 'github.com', pathScope: { mode: 'all' }, css: 'a{color:red}' }, ORIGIN, deps);
  ok('draft ids are long, unguessable-looking and URL safe', /^[A-Za-z0-9_-]{16,64}$/.test(draftId), draftId);
  const got: any = await call({ type: 'whimsyweb:get-draft', protocol: P, draftId });
  ok('the website receives the structured draft (not via the URL)', got.ok && got.draft.css === 'a{color:red}' && got.draft.hostname === 'github.com', got);
  ok('a draft can be read exactly once', ((await call({ type: 'whimsyweb:get-draft', protocol: P, draftId })) as any).code === 'not-found');
  const d2 = await createDraft({ title: 'Mine', hostname: 'github.com', pathScope: { mode: 'all' }, css: 'a{color:red}' }, 'https://other.example', deps);
  ok('a draft made for one website cannot be read by another (and the attempt burns it)', ((await handleExternal({ type: 'whimsyweb:get-draft', protocol: P, draftId: d2 }, { origin: ORIGIN }, deps)) as any).code === 'not-found' && ((await call({ type: 'whimsyweb:get-draft', protocol: P, draftId: d2 })) as any).code === 'not-found');
  const d3 = await createDraft({ title: 'Mine', hostname: 'github.com', pathScope: { mode: 'all' }, css: 'x' }, ORIGIN, deps);
  clock += DRAFT_TTL_MS + 1;
  ok('drafts expire', ((await call({ type: 'whimsyweb:get-draft', protocol: P, draftId: d3 })) as any).code === 'not-found');
  ok('bad draft ids are refused', ((await call({ type: 'whimsyweb:get-draft', protocol: P, draftId: '../x' })) as any).code === 'bad-request');

  // ================================================================== sharing from the website's page
  reset();
  await upsertDesign(own({ id: 'mine-1', host: 'github.com', name: 'Forest', css: 'a{color:green}' }));
  await upsertDesign(own({ id: 'empty', host: 'github.com', name: 'Nothing yet', css: '' }));
  await upsertDesign(own({ id: 'taken', host: 'github.com', css: 'a{color:red}', community: { themeId: TID, versionId: VID, version: 1, slug: 's', hash: 'h', creator: 'x', pathScope: { mode: 'all' }, displacedIds: [], origin: ORIGIN, installedAt: 1 } }));
  const myList: any = await call({ type: 'whimsyweb:my-designs', protocol: P });
  ok('the website gets the person\'s own designs, not library themes or empty ones', myList.ok && myList.designs.length === 1 && myList.designs[0].id === 'mine-1' && myList.designs[0].name === 'Forest' && myList.designs[0].hostname === 'github.com', myList);
  ok('...and never their CSS', !JSON.stringify(myList).includes('color:green'));
  ok('another website cannot myList them', ((await call({ type: 'whimsyweb:my-designs', protocol: P }, { origin: 'https://evil.example' })) as any).code === 'forbidden-origin');
  const shared: any = await call({ type: 'whimsyweb:share-design', protocol: P, designId: 'mine-1' });
  const sharedDraft: any = shared.ok ? await call({ type: 'whimsyweb:get-draft', protocol: P, draftId: shared.draftId }) : null;
  ok('sharing one gives a draft only that website can read', shared.ok && sharedDraft?.ok && sharedDraft.draft.css === 'a{color:green}' && sharedDraft.draft.title === 'Forest', { shared, sharedDraft });
  ok('a library theme cannot be shared as one\'s own', ((await call({ type: 'whimsyweb:share-design', protocol: P, designId: 'taken' })) as any).code === 'not-found');
  ok('an unknown or bad design id is refused', ((await call({ type: 'whimsyweb:share-design', protocol: P, designId: 'nope' })) as any).code === 'not-found' && ((await call({ type: 'whimsyweb:share-design', protocol: P, designId: 5 })) as any).code === 'bad-request');

  // ---- a theme with JavaScript (docs/spec-javascript.md): the confirmation says so and shows the script; the look is
  // installed, the script comes with no approval (it runs only once this person approves it in the panel); a script
  // that is not the one its fingerprint was made of does not install
  reset();
  const SCRIPT = { code: "document.addEventListener('click', () => {}, { signal: whimsy.signal });\n// second line", about: 'Ripples where you click.' };
  const base = await payload();
  const scripted = { ...base, script: SCRIPT, hash: await versionHash({ hostname: base.hostname, pathScope: base.pathScope, css: base.css, script: SCRIPT }) };
  respond = () => ({ body: scripted });
  const j: any = await install();
  const jsum = await summary(j.requestId, deps);
  ok('the confirmation of a theme with JavaScript carries the whole script and what it says it does', !!jsum && jsum.script?.code === SCRIPT.code && jsum.script.about === 'Ripples where you click.' && jsum.script.siteCode === false, jsum && jsum.script);
  ok('...and a theme without one says so by having none', (sum as any).script === null);
  const jdec = await decide(j.requestId, true, deps);
  const jd = (await mine()).find((d) => d.community);
  ok('installed: the look is on, and the script is there with no approval of its own (it waits for this person\'s yes)', jdec.ok && !!jd && jd.enabled && jd.css === base.css && jd.script?.code === SCRIPT.code && !jd.script.approved?.length && !jd.script.off, jd && jd.script);
  reset();
  respond = () => ({ body: { ...scripted, script: { ...SCRIPT, code: `${SCRIPT.code}\nfetch('https://evil.example/')` } } });
  const t1: any = await install();
  const tdec: any = t1.ok ? await decide(t1.requestId, true, deps) : t1;
  ok('a theme whose script is not the one that was approved (its fingerprint does not cover it) is not installed', !tdec.ok && (await mine()).filter((d) => d.community).length === 0, tdec);
  reset();
  respond = () => ({ body: { ...scripted, script: { code: 5, about: 'x' } } });
  ok('a malformed script is refused before anything is asked', ((await install()) as any).code === 'invalid-theme');
  // ---- an administrator withdrew the script: the website hands the same version out without it, under the look's own fingerprint
  reset();
  respond = () => ({ body: scripted });
  const w1: any = await install();
  respond = () => ({ body: base });
  const w1dec: any = await decide(w1.requestId, true, deps);
  ok('withdrawn while the person was deciding: nothing is installed, and they are told it changed', !w1dec.ok && /changed/.test(w1dec.message ?? '') && (await mine()).filter((d) => d.community).length === 0, w1dec);
  reset();
  respond = () => ({ body: scripted });
  const w2: any = await install();
  await decide(w2.requestId, true, deps);
  respond = () => ({ body: base });
  const w3: any = await install();
  const w3sum = await summary(w3.requestId, deps);
  const w3dec: any = await decide(w3.requestId, true, deps);
  const w3d = (await mine()).filter((d) => d.community);
  ok('installed with a script that was withdrawn since: installing again asks, and replaces the copy with the look alone', !!w3sum && w3sum.script === null && w3dec.ok && w3d.length === 1 && !w3d[0].script && w3d[0].community!.hash === base.hash, { sum: w3sum && w3sum.script, dec: w3dec, n: w3d.length, script: w3d[0]?.script });
  // the same CSS check the website uses runs inside the extension
  ok('the extension re-checks CSS with the shared validator', validateCommunityCss('body{color:red}').ok && !validateCommunityCss('@import "x.css";').ok);

  // the website signed out: the extension is told who, and decides itself
  let askedOut = '?';
  const out: any = await handleExternal({ type: 'whimsyweb:sign-out', protocol: P, uid: 'u9' }, WEB, { ...deps, signOut: async (uid: string) => ((askedOut = uid), true) });
  ok('the website signing out tells the extension who signed out', out.ok === true && out.signedOut === true && askedOut === 'u9', out);
  ok('...and another website cannot sign it out', ((await handleExternal({ type: 'whimsyweb:sign-out', protocol: P, uid: 'u9' }, { origin: 'https://evil.example' }, deps)) as any).code === 'forbidden-origin');

  // ================================================================== a collection: several themes, one confirmation
  await collections();

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL crashed', e?.stack ?? e); process.exit(1); });

async function collections(): Promise<void> {
  const CID = '99999999-9999-4999-8999-999999999999';
  const CSS = 'body { background: #101418; color: #eeeeee; }';
  const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
  const themeOf = (n: number, hostname: string, title: string, over: Partial<ThemeVersionPayload> = {}) => payload({ themeId: id(n), versionId: id(100 + n), hostname, title, slug: `moonlit-${n}`, css: CSS, pathScope: { mode: 'all' }, ...over });
  const yt = await themeOf(1, 'www.youtube.com', 'Moonlit YouTube');
  const tw = await themeOf(2, 'www.twitch.tv', 'Moonlit Twitch');
  const sp = await themeOf(3, 'open.spotify.com', 'Moonlit Spotify');
  const yt2 = await themeOf(4, 'www.youtube.com', 'Moonlit YouTube, brighter');
  const collectionOf = (themes: unknown[], over: Record<string, unknown> = {}) => ({ collectionId: CID, slug: 'moonlit', title: 'Moonlit Nights', creator: { username: 'luna' }, themes, ...over });
  /** The website: the collection as it is now, and the one CSS all of its themes have. */
  let served: unknown = collectionOf([yt, tw, sp]);
  const serve = () => void (respond = (url) => (url.includes('/api/v1/collections/') ? (served ? { body: served } : { status: 404 }) : { body: { css: CSS } }));
  const ask = (extra: any = {}) => call({ type: 'whimsyweb:install-collection', protocol: P, collectionId: CID, ...extra }) as Promise<any>;
  const stateOf = async (requestId: string) => (await call({ type: 'whimsyweb:status', protocol: P, requestId })) as any;
  const hosts = async () => (await getAllDesigns()).filter((d) => d.community && d.enabled).map((d) => d.host).sort().join(', ');

  ok('ping says collections can be applied', ((await call({ type: 'whimsyweb:ping', protocol: P })) as any).capabilities.includes('install-collection'));
  reset();
  serve();
  taken.length = downloaded.length = 0;
  ok('a bad collection id is refused, and another website may not ask', (await ask({ collectionId: 'nope' })).code === 'bad-request' && ((await call({ type: 'whimsyweb:install-collection', protocol: P, collectionId: CID }, { origin: 'https://evil.example' })) as any).code === 'forbidden-origin');
  let c = await ask();
  ok('a collection is read from the asking website in one request and waits for ONE confirmation', c.ok && fetched.join() === `${ORIGIN}/api/v1/collections/${CID}` && opened.length === 1 && sessionReqs[c.requestId].state === 'awaiting-confirmation', { c, fetched });
  ok('nothing is stored, counted or downloaded before the answer', (await getAllDesigns()).length === 0 && taken.length === 0 && downloaded.length === 0);
  // (2026-12-29: a new request takes the waiting one's place: the first is answered "no")
  const c2 = await ask();
  ok('...and while it waits, a new request takes its place', c2.ok && sessionReqs[c.requestId].state === 'declined' && sessionReqs[c2.requestId].state === 'awaiting-confirmation', { c2 });
  c = c2;
  const shown: any = await summary(c.requestId, deps);
  ok('the confirmation lists every theme, with its website', shown.kind === 'collection' && shown.title === 'Moonlit Nights' && shown.creator === '@luna' && shown.items.map((i: any) => `${i.title}|${i.siteName}|${i.state}`).join(';') === 'Moonlit YouTube|YouTube|new;Moonlit Twitch|Twitch|new;Moonlit Spotify|Spotify|new', shown);
  const two = await decide(c.requestId, true, deps, [yt.themeId, sp.themeId]);
  let st = await stateOf(c.requestId);
  ok('the ticked themes are installed and on, each for its own website; the one left unticked is not', two.ok && (await hosts()) === 'open.spotify.com, www.youtube.com' && st.state === 'applied' && st.collectionId === CID && st.themes.map((t: any) => t.state).join() === 'applied,skipped,applied', { two, st });
  ok('each installed theme counted as a theme taken, and only those', taken.join() === [yt.themeId, sp.themeId].join() && downloaded.join() === [yt.themeId, sp.themeId].join(), { taken, downloaded });
  ok('the website’s list of installed themes has them', ((await call({ type: 'whimsyweb:installed', protocol: P })) as any).themes.length === 2);
  const tags = async () => (await getAllDesigns()).filter((d) => d.community).map((d) => `${d.host}:${d.community!.collections?.map((x) => x.title).join('+') ?? '-'}`).sort().join(' | ');
  ok('each remembers the collection it was applied with (the Library lists them together)', (await tags()) === 'open.spotify.com:Moonlit Nights | www.youtube.com:Moonlit Nights' && (await getAllDesigns()).every((d) => d.community?.collections?.[0].id === CID && d.community.collections[0].slug === 'moonlit'), await tags());

  // asked again: what is installed is said, and only the rest is done
  taken.length = downloaded.length = 0;
  c = await ask();
  const again: any = await summary(c.requestId, deps);
  ok('asked again, the installed ones are shown as installed', again.items.map((i: any) => i.state).join() === 'had,new,had', again.items);
  await decide(c.requestId, true, deps, [tw.themeId, yt.themeId]);
  st = await stateOf(c.requestId);
  ok('...and only the missing one is installed and counted', st.themes.map((t: any) => t.state).join() === 'had,applied,had' && taken.join() === tw.themeId && (await hosts()) === 'open.spotify.com, www.twitch.tv, www.youtube.com', { st, taken });
  c = await ask();
  st = await stateOf(c.requestId);
  ok('with all of it installed and on there is nothing to confirm', c.ok && opened.length === 3 && st.state === 'applied' && st.themes.every((t: any) => t.state === 'had'), st);
  // one of them changed by the person and switched off: applying the collection again would replace it, and says so
  const spNow = (await getDesignsForHost('open.spotify.com')).find((d) => d.community)!;
  await upsertDesign({ ...spNow, enabled: false, aiTouched: true });
  c = await ask();
  const warned: any = await summary(c.requestId, deps);
  ok('a collection says which of its themes would replace changes the person made', warned.items.map((i: any) => `${i.state}:${i.changed}`).join() === 'had:false,had:false,off:true', warned.items);
  await decide(c.requestId, false, deps);
  await upsertDesign(spNow);

  // a theme of it updated by itself stays in the collection; one installed by itself before is marked when the collection is applied
  respond = (url) => (url.includes('/api/v1/collections/') ? { body: served } : url.includes('/api/v1/themes/') ? { body: { ...yt, version: 2, versionId: id(201) } } : { body: { css: CSS } });
  const single: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: yt.themeId });
  await decide(single.requestId, true, deps);
  const ytNow = (await getDesignsForHost('www.youtube.com')).find((d) => d.community);
  ok('updated by itself, a theme stays in its collection', ytNow?.community?.version === 2 && ytNow.community.collections?.[0].id === CID, ytNow?.community);
  reset();
  respond = (url) => (url.includes('/api/v1/themes/') ? { body: tw } : { body: { css: CSS } });
  const alone: any = await call({ type: 'whimsyweb:install', protocol: P, themeId: tw.themeId });
  await decide(alone.requestId, true, deps);
  ok('a theme applied by itself is in no collection', (await tags()) === 'www.twitch.tv:-', await tags());
  serve();
  c = await ask();
  await decide(c.requestId, true, deps, [yt.themeId]);
  ok('...until the collection is applied: what was installed already is marked as part of it too', (await tags()) === 'www.twitch.tv:Moonlit Nights | www.youtube.com:Moonlit Nights', await tags());
  // a second collection that shares a theme with the first: the theme is then in both (Codex review 2026-12-27: it left the first)
  const CID2 = '88888888-8888-4888-8888-888888888888';
  served = collectionOf([yt, sp], { collectionId: CID2, title: 'Late Hours', slug: 'late-hours' });
  const second: any = await call({ type: 'whimsyweb:install-collection', protocol: P, collectionId: CID2 });
  await decide(second.requestId, true, deps, [sp.themeId]);
  ok('a theme in two collections that were both applied is in both', (await tags()) === 'open.spotify.com:Late Hours | www.twitch.tv:Moonlit Nights | www.youtube.com:Moonlit Nights+Late Hours', await tags());
  served = collectionOf([yt, tw, sp]);

  // a free account's limit: each theme is asked for by itself, and the one refused is said so
  reset();
  serve();
  taken.length = 0;
  const real = deps.mayTake;
  deps.mayTake = async (themeId) => (taken.push(themeId), taken.length > 1 ? 'You have used your free themes. Upgrade to take more.' : '');
  deps.themesLeft = async () => 1;
  c = await ask();
  ok('how many themes a free account may still take is told to the confirmation', ((await summary(c.requestId, deps)) as any).left === 1);
  const limited = await decide(c.requestId, true, deps, [yt.themeId, tw.themeId, sp.themeId]);
  st = await stateOf(c.requestId);
  ok('past the limit the rest are not installed, and why is said for each', limited.ok && st.state === 'applied' && st.themes.map((t: any) => t.state).join() === 'applied,failed,failed' && st.themes[1].code === 'not-allowed' && /free themes/.test(st.themes[1].message) && (await hosts()) === 'www.youtube.com', st);
  deps.mayTake = async (themeId) => (taken.push(themeId), 'Sign in first.');
  c = await ask();
  const none = await decide(c.requestId, true, deps, [tw.themeId, sp.themeId]);
  st = await stateOf(c.requestId);
  ok('when none can be installed the request failed, with the reason', !none.ok && st.state === 'failed' && st.code === 'not-allowed' && st.message === 'Sign in first.' && (await hosts()) === 'www.youtube.com', { none, st });
  deps.mayTake = real;
  delete deps.themesLeft;

  // declining, nothing ticked, and the collection changing meanwhile
  reset();
  serve();
  c = await ask();
  ok('declining installs nothing', (await decide(c.requestId, false, deps)).ok && (await stateOf(c.requestId)).state === 'declined' && (await getAllDesigns()).length === 0);
  c = await ask();
  ok('saying yes with nothing ticked is a no', (await decide(c.requestId, true, deps, [])).ok && (await stateOf(c.requestId)).state === 'declined' && (await getAllDesigns()).length === 0);
  c = await ask();
  ok('a theme id that is not in the collection is not installed', (await decide(c.requestId, true, deps, [TID])).ok && (await stateOf(c.requestId)).state === 'declined' && (await getAllDesigns()).length === 0);
  c = await ask();
  served = collectionOf([yt, await themeOf(2, 'www.twitch.tv', 'Moonlit Twitch', { css: 'body { color: #ff0000; }' })]);
  taken.length = 0;
  await decide(c.requestId, true, deps, [yt.themeId, tw.themeId, sp.themeId]);
  st = await stateOf(c.requestId);
  ok('a theme that changed, or left the collection, while the person decided is not installed; the others are', st.themes.map((t: any) => t.state).join() === 'applied,failed,failed' && st.themes[1].code === 'unavailable' && (await hosts()) === 'www.youtube.com', st);
  ok('...and is not counted as a theme taken', taken.join() === yt.themeId, taken);
  // the collection cannot be read again when the person says yes (it went private, or the website is away)
  reset();
  served = collectionOf([yt, tw]);
  serve();
  c = await ask();
  served = null;
  taken.length = 0;
  const lost = await decide(c.requestId, true, deps, [yt.themeId, tw.themeId]);
  st = await stateOf(c.requestId);
  ok('a collection that cannot be read again installs nothing, and counts nothing', !lost.ok && st.state === 'failed' && st.code === 'unavailable' && taken.length === 0 && (await getAllDesigns()).length === 0, { lost, st, taken });
  served = collectionOf([yt, tw, sp]);

  // what the website says is not trusted
  reset();
  served = collectionOf([yt, { ...tw, hash: 'f'.repeat(64) }, { ...sp, themeId: 'not-an-id' }, { ...sp, hostname: 'accounts.google.com' }, yt]);
  serve();
  c = await ask();
  const mixed: any = await summary(c.requestId, deps);
  ok('themes that are malformed, twice in it, or for a website themes cannot be for are left out, and counted', mixed.items.map((i: any) => i.title).join() === 'Moonlit YouTube,Moonlit Twitch' && mixed.dropped === 3, mixed);
  await decide(c.requestId, true, deps, [yt.themeId, tw.themeId]);
  st = await stateOf(c.requestId);
  ok('a theme whose CSS is not the one it says (its hash) is not installed; the others are', st.themes.map((t: any) => t.state).join() === 'applied,failed' && st.themes[1].code === 'integrity' && (await hosts()) === 'www.youtube.com', st);
  for (const [name, body] of [['an answer for another collection', collectionOf([yt], { collectionId: id(999) })], ['one whose address is not a plain one', collectionOf([yt], { slug: '../x' })], ['one with no themes', collectionOf([])], ['one with too many themes', collectionOf(Array.from({ length: 25 }, () => yt))], ['one whose themes all fail', collectionOf([{ ...yt, formatVersion: 99 }])], ['one with no name', collectionOf([yt], { title: '' })]] as const) {
    reset();
    served = body;
    serve();
    const bad = await ask();
    ok(`${name} is refused, and nothing waits`, !bad.ok && opened.length === 0 && Object.keys(sessionReqs).length === 0, bad);
  }
  reset();
  served = null;
  serve();
  ok('a collection that is gone (or private) says so', (await ask()).code === 'unavailable');

  // two themes for one website: both are installed, the later one is the one that is on
  reset();
  served = collectionOf([yt, yt2]);
  serve();
  c = await ask();
  await decide(c.requestId, true, deps, [yt.themeId, yt2.themeId]);
  const onYt = (await getDesignsForHost('www.youtube.com')).filter((d) => d.community);
  ok('two themes for one website: both are kept, and the later one is on', onYt.length === 2 && onYt.filter((d) => d.enabled).map((d) => d.name).join() === 'Moonlit YouTube, brighter', onYt.map((d) => [d.name, d.enabled]));

  // a theme with JavaScript: its look is installed, its script waits for the person's own yes
  reset();
  const script = { code: 'whimsy.onStop(() => {});', about: 'Nothing much.' };
  const js = await themeOf(5, 'www.twitch.tv', 'Moonlit Twitch, live', { script, hash: await versionHash({ hostname: 'www.twitch.tv', pathScope: { mode: 'all' }, css: CSS, script }) } as Partial<ThemeVersionPayload>);
  served = collectionOf([yt, js]);
  serve();
  c = await ask();
  ok('a theme with JavaScript says so in the confirmation, with its script to read', ((await summary(c.requestId, deps)) as any).items[1].script?.code === script.code);
  await decide(c.requestId, true, deps, [yt.themeId, js.themeId]);
  const withJs = (await getDesignsForHost('www.twitch.tv')).find((d) => d.community);
  ok('...its look is on, and its script comes with no approval', !!withJs?.enabled && withJs.script?.code === script.code && !withJs.script.approved?.length, withJs?.script);

  // an answer being carried out is not timed out under it
  reset();
  served = collectionOf([yt, tw]);
  serve();
  c = await ask();
  const slow = deps.mayTake;
  deps.mayTake = async (themeId) => {
    clock += REQUEST_TTL_MS + 1000; // (the answer takes its time)
    return (await stateOf(c.requestId)).state === 'awaiting-confirmation' ? slow(themeId) : 'timed out under it';
  };
  await decide(c.requestId, true, deps, [yt.themeId, tw.themeId]);
  deps.mayTake = slow;
  ok('a request being carried out is not timed out meanwhile', (await stateOf(c.requestId)).themes.map((t: any) => t.state).join() === 'applied,applied');
}
