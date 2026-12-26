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
import { running, scriptBelongs, wrapped } from '../shared/script';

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
    for (const d of await getDesignsForHost(host)) {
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
  });
  void syncScripts();
}
