/**
 * Designs' JavaScript, run through Chrome's user scripts (docs/spec-javascript.md, shared/script.ts).
 *
 * What is registered with Chrome always follows what is stored: a design that is on, with a script that is not
 * switched off and whose exact text the person approved, has one registered script for its own website. Every change
 * to the stored designs is looked at here (designsChanged), so switching a design on or off, going back a version,
 * deleting it or approving its script need no call of their own. On pages already open, the old script is told to
 * stop and the new one is started.
 *
 * Chrome runs user scripts only when the person has turned on "Allow User Scripts" for the extension (Developer mode
 * before Chrome 138). Without it `chrome.userScripts` is not there: nothing is registered and nothing runs, and
 * everything else works as before.
 */
import type { Design } from '../shared/types';
import { getAllDesigns, getDesignsForHost, isSiteKey } from '../shared/storage';
import { running, scriptBelongs, scriptHash, wrapped } from '../shared/script';

interface UserScripts {
  getScripts(filter?: { ids?: string[] }): Promise<{ id: string; js: { code?: string }[] }[]>;
  register(scripts: object[]): Promise<void>;
  unregister(filter?: { ids?: string[] }): Promise<void>;
  configureWorld(props: { messaging?: boolean; csp?: string }): Promise<void>;
  execute?(injection: object): Promise<unknown>;
}
const api = (): UserScripts | undefined => (chrome as unknown as { userScripts?: UserScripts }).userScripts;

/** Can scripts run in this browser now (the permission is there and the person allowed user scripts)? */
export async function scriptsAvailable(): Promise<boolean> {
  try {
    await api()!.getScripts();
    return true;
  } catch {
    return false;
  }
}

/** Every stored design, without reading the pictures stored beside them (where the browser can list the keys). */
async function allDesigns(): Promise<Design[]> {
  const local = chrome.storage.local as unknown as { getKeys?: () => Promise<string[]> };
  if (!local.getKeys) return getAllDesigns();
  const keys = (await local.getKeys()).filter(isSiteKey);
  return keys.length ? (Object.values(await chrome.storage.local.get(keys)).flat() as Design[]) : [];
}

/** Beside the site's code (it sees the page's elements only), or inside it when the user allowed that and the script asked. */
const worldOf = (r: { siteCode: boolean }): 'MAIN' | 'USER_SCRIPT' => (r.siteCode ? 'MAIN' : 'USER_SCRIPT');

/** A design's script as Chrome is given it: for its own website only, in the user-script world. */
const registration = (d: Design, r: { code: string; hash: string; siteCode: boolean }) => ({
  id: d.id,
  matches: [`*://${d.host}/*`],
  js: [{ code: wrapped(d, r.code, r.hash) }],
  runAt: 'document_idle',
  world: worldOf(r),
});

/**
 * A script on trial (owner, 2026-12-26: "don't have approval mid turn but just let it do its thing and approve
 * after"). While the AI works on a request it may start the script it just wrote on the tab it is working in, to see
 * it run and put it right; the user is asked to approve the final text when the turn ends. A trial is started on that
 * one tab and nothing is registered with Chrome, so it does not come back on a reload, on another tab or on another
 * day: only an approved script does. Which design is on trial where is remembered here, to stop it when the script is
 * changed, set aside or taken away.
 */
const trials = new Map<string, { tabId: number; hash: string }>();
/**
 * Chrome may stop the background and start it again while a trial runs on a page: what is on trial is kept for the
 * browser session too, or Cancel could no longer find the page to stop the script on.
 */
const TRIALS_KEY = 'scriptTrials';
let kept: Promise<void> | null = null;
const trialsReady = (): Promise<void> =>
  (kept ??= (async () => {
    const was = ((await chrome.storage?.session?.get(TRIALS_KEY).catch(() => undefined)) ?? {})[TRIALS_KEY] as Record<string, { tabId: number; hash: string }> | undefined;
    for (const [id, t] of Object.entries(was ?? {})) if (!trials.has(id) && typeof t?.tabId === 'number' && typeof t.hash === 'string') trials.set(id, t);
  })());
const keepTrials = async (): Promise<void> => void (await chrome.storage?.session?.set({ [TRIALS_KEY]: Object.fromEntries(trials) }).catch(() => undefined));
/** A page that loads anew or is closed has no trial any more (a trial is never registered: it does not come back). */
async function tabGone(tabId: number): Promise<void> {
  await trialsReady();
  let any = false;
  for (const [id, t] of trials) if (t.tabId === tabId) any = trials.delete(id) || any;
  if (any) await keepTrials();
}

/** Stops a design's script on a tab (the one on trial, or any other). */
export async function stopOn(tabId: number, designId: string): Promise<void> {
  await trialsReady();
  await chrome.tabs.sendMessage(tabId, { type: 'ww:script:stop', designId }).catch(() => undefined);
  if (trials.get(designId)?.tabId === tabId) {
    trials.delete(designId);
    await keepTrials();
  }
}

/**
 * Starts a design's script on one tab as a trial. 'no': scripts cannot run here, or the page is not the design's, or
 * the design changed meanwhile. 'unreadable': the text is not JavaScript that can be read (a syntax error anywhere in
 * it), so nothing of it started.
 */
export async function tryOn(tabId: number, d: Design, preview = false): Promise<'on' | 'unreadable' | 'no'> {
  const us = api();
  if (!d.script?.code || !us?.execute || !(await scriptsAvailable())) return 'no';
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.url || !scriptBelongs(d, tab.url)) return 'no';
  const hash = await scriptHash(d.script.code, d.script.siteCode);
  await trialsReady();
  const was = trials.get(d.id);
  // (the same text is on trial there already: it is left running)
  if (was?.tabId === tabId && was.hash === hash) return 'on';
  // (on trial on another tab: stopped there first, or nothing would find it again once this tab takes its place)
  if (was && was.tabId !== tabId) await stopOn(was.tabId, d.id);
  await stopOn(tabId, d.id);
  let ended: unknown = 'on';
  try {
    await configure(us);
    const got = await us.execute({ target: { tabId }, js: [{ code: wrapped(d, d.script.code, hash) }], world: worldOf({ siteCode: !!d.script.siteCode }) });
    // (the wrapper says how it ended, shared/script.ts; of a text Chrome could not read there is no word at all)
    if (Array.isArray(got) && got.length) ended = (got[0] as { result?: unknown }).result ?? null;
  } catch (e) {
    console.warn('[Web Whimsy] scripts', e);
    return 'no';
  }
  if (ended === null) return 'unreadable';
  if (ended !== 'on') return 'no';
  trials.set(d.id, { tabId, hash });
  await keepTrials();
  // (set aside, switched off or taken away while it was being started: that change found no trial to stop yet)
  // (`preview`: a theme being previewed from the website is no stored design; the person said yes to its script on
  // the preview's bar, for that preview only: community/index.ts)
  const now = preview ? d : (await getDesignsForHost(d.host)).find((x) => x.id === d.id);
  const text = now?.enabled && now.script?.code && !now.script.off ? await scriptHash(now.script.code, now.script.siteCode) : '';
  if (text !== hash) {
    await stopOn(tabId, d.id);
    return 'no';
  }
  // (said on the page too: something is running there that the user has not read yet)
  // (not for a preview: its own bar says "effects on", and this note lay over that bar. Owner, 2026-12-29)
  if (!preview) void chrome.tabs.sendMessage(tabId, { type: 'ww:script:trial' }).catch(() => undefined);
  return 'on';
}

/** One change at a time: two quick saves must not register over each other. */
let chain: Promise<void> = Promise.resolve();
const inTurn = (work: () => Promise<void>): Promise<void> => (chain = chain.then(work).catch((e) => console.warn('[Web Whimsy] scripts', e)));

/** Scripts never talk to the extension (the default, said here so that it stays so). */
let configured = false;
async function configure(us: UserScripts): Promise<void> {
  if (configured) return;
  await us.configureWorld({ messaging: false });
  configured = true;
}

/**
 * Makes what is registered equal to what the stored designs ask for. Run when the background starts, after an update
 * (Chrome clears registered scripts then), and when the person has just allowed user scripts.
 */
export const syncScripts = (): Promise<void> =>
  inTurn(async () => {
    const us = api();
    if (!us || !(await scriptsAvailable())) return;
    await configure(us);
    const wanted = new Map<string, object & { js: { code: string }[] }>();
    for (const d of await allDesigns()) {
      const r = await running(d);
      if (r) wanted.set(d.id, registration(d, r));
    }
    const have = await us.getScripts();
    const gone = have.filter((s) => wanted.get(s.id)?.js[0].code !== s.js[0]?.code).map((s) => s.id);
    if (gone.length) await us.unregister({ ids: gone });
    const kept = new Set(have.filter((s) => !gone.includes(s.id)).map((s) => s.id));
    const add = [...wanted].filter(([id]) => !kept.has(id)).map(([, reg]) => reg);
    if (add.length) await us.register(add);
  });

/** The open tabs of a website. */
async function tabsOf(host: string): Promise<chrome.tabs.Tab[]> {
  try {
    return (await chrome.tabs.query({ url: `*://${host}/*` })).filter((t) => t.id !== undefined);
  } catch {
    return [];
  }
}

/** One design changed (or came, or went): its registration and its script on the open pages follow. */
async function designChanged(was: Design | undefined, now: Design | undefined): Promise<void> {
  const [before, after] = [await running(was), await running(now)];
  // a script on trial stops when it is no longer the design's script as it stands: set aside (Cancel), switched off,
  // taken away, or the design is gone or off. (A changed text is started anew by the turn that changed it; one the
  // user approved goes on: the registered script finds it running already.)
  await trialsReady();
  const trial = trials.get((now ?? was)!.id);
  if (trial) {
    const text = now?.enabled && now.script?.code && !now.script.off ? await scriptHash(now.script.code, now.script.siteCode) : '';
    if (text !== trial.hash) await stopOn(trial.tabId, (now ?? was)!.id);
  }
  const sameRun = before?.hash === after?.hash && was?.scope === now?.scope && was?.path === now?.path && was?.host === now?.host;
  if (sameRun) return;
  const d = (now ?? was)!;
  const us = api();
  let able = !!us && (await scriptsAvailable());
  if (able) {
    try {
      await configure(us!);
      if ((await us!.getScripts({ ids: [d.id] })).length) await us!.unregister({ ids: [d.id] });
      if (after && now) await us!.register([registration(now, after)]);
    } catch (e) {
      // Chrome refused: the script that was running is still stopped below, the new one is not started, and what is
      // registered is put right the next time the background starts (syncScripts)
      console.warn('[Web Whimsy] scripts', e);
      able = false;
    }
  }
  // pages already open: the script that was running stops; the one that may run now starts
  for (const tab of await tabsOf((was ?? d).host)) {
    if (before) await chrome.tabs.sendMessage(tab.id!, { type: 'ww:script:stop', designId: d.id }).catch(() => undefined);
    if (able && after && now && us!.execute && tab.url && scriptBelongs(now, tab.url)) {
      await us!.execute({ target: { tabId: tab.id! }, js: [{ code: wrapped(now, after.code, after.hash) }], world: worldOf(after) }).catch(() => undefined);
    }
  }
}

/** The stored designs of one website changed. */
export const designsChanged = (was: Design[], now: Design[]): Promise<void> =>
  inTurn(async () => {
    const [a, b] = [new Map(was.map((d) => [d.id, d])), new Map(now.map((d) => [d.id, d]))];
    for (const id of new Set([...a.keys(), ...b.keys()])) {
      if (!a.get(id)?.script && !b.get(id)?.script) continue;
      await designChanged(a.get(id), b.get(id));
    }
  });

/**
 * A page went to another address without loading anew: each design's script stops where the design no longer applies
 * and starts where it does (a page-only design's page; an installed theme's pages, never a sign-in, security or
 * payment page). One that is running already is not started twice (its mark on the page says so).
 */
export const pageMoved = (tabId: number, url: string): Promise<void> =>
  inTurn(async () => {
    const us = api();
    if (!us?.execute || !(await scriptsAvailable())) return;
    let host: string;
    try {
      host = new URL(url).hostname;
    } catch {
      return;
    }
    await trialsReady();
    for (const d of await getDesignsForHost(host)) {
      // (a script on trial here that does not belong on the page moved to: stopped, like an approved one)
      if (trials.get(d.id)?.tabId === tabId && !scriptBelongs(d, url)) {
        await stopOn(tabId, d.id);
        continue;
      }
      // (one's own whole-site design applies everywhere on the site: nothing to stop or start)
      if (d.scope !== 'page' && !d.community) continue;
      const r = await running(d);
      if (!r) continue;
      if (!scriptBelongs(d, url)) await chrome.tabs.sendMessage(tabId, { type: 'ww:script:stop', designId: d.id }).catch(() => undefined);
      else await us.execute({ target: { tabId }, js: [{ code: wrapped(d, r.code, r.hash) }], world: worldOf(r) }).catch(() => undefined);
    }
  });

/** Wires the above to the browser. Called once when the background starts. */
export function watchScripts(): void {
  // (asked for one by one: where one of these is missing, as in a test's stand-in browser, the rest still work)
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, ch] of Object.entries(changes)) {
      if (key.startsWith('site:')) void designsChanged((ch.oldValue as Design[] | undefined) ?? [], (ch.newValue as Design[] | undefined) ?? []);
    }
  });
  chrome.runtime?.onInstalled?.addListener(() => void syncScripts());
  chrome.tabs?.onUpdated?.addListener((tabId, info, tab) => {
    // (an address change with no load of its own: a single-page site moving on)
    if (info.url && tab.status === 'complete') void pageMoved(tabId, info.url);
    if (info.status === 'loading') void tabGone(tabId);
  });
  chrome.tabs?.onRemoved?.addListener((tabId) => void tabGone(tabId));
  void syncScripts();
}
