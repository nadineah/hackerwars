/**
 * The design engine's hands in the extension (src/engine/orchestrator.ts Host): the tab's content script for the
 * scene, the preview and the checks; the sandbox page for code; storage for pictures; a guarded screenshot. Every
 * call is bound to the tab and the site the session started on: if the tab is closed or has moved to another site,
 * nothing more is shown, read or photographed there.
 */
import type { PictureDone, PictureWork } from '../content/picture';
import type { DesignJob, DesignJobResult } from '../engine/kit';
import { SessionEnded, type Host, type Shot } from '../engine/orchestrator';
import type { Anchors, Bind, DraftAnswer, MaskAnswer, PageCall } from '../engine/pageCalls';
import { captureRefusal } from '../engine/privacy';
import { ledgerLine, totalsOf, type SessionLedger } from '../engine/ledger';
import type { Box, Scene } from '../engine/types';
import type { CaptureMessage, CaptureResponse, Design } from '../shared/types';

export interface HostDeps {
  tabId: number;
  /** The site the session is for (scheme, host, port). */
  origin: string;
  session: string;
  /** The design the draft stands in for: everything but its stylesheet and edits (a new one has an id already). */
  shell: Design;
  reviewConsent: boolean;
  sandbox(job: DesignJob, ms: number, memoryMb?: number): Promise<DesignJobResult>;
  capture(msg: CaptureMessage): Promise<CaptureResponse>;
  storeArt(p: { svg: string; still?: string; w: number; h: number; about: string }): Promise<string>;
  artSvg(token: string): Promise<string | null>;
  render?: Host['render'];
  paint?: Host['paint'];
  progress(text: string): void;
}

/** How long a draft stays on the page without news from the engine. */
const DRAFT_TTL_MS = 60_000;
const KEEP_EVERY_MS = 20_000;

const originOf = (url: string | undefined): string => {
  try {
    return url && /^https?:/.test(url) ? new URL(url).origin : '';
  } catch {
    return '';
  }
};

/** A short mark of a screenshot, to tell "the same view again" (not a secret, not reversible to the picture). */
function fingerprintOf(data: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(data.length / 4096));
  for (let i = 0; i < data.length; i += step) h = Math.imul(h ^ data.charCodeAt(i), 16777619) >>> 0;
  return `${data.length}:${h.toString(16)}`;
}

/** What the person is told when the page a session was for is gone. */
export const PAGE_GONE = 'The page changed while Web Whimsy was working (it was reloaded, or went to another page), so nothing was saved. Try again on the page you want to change.';

export interface EngineHost extends Host {
  /** Is the tab still showing the very page the session began on? */
  still(): Promise<boolean>;
  /** The session's numbers as last reported (kept when the session throws). */
  ledger(): SessionLedger | null;
  /** Takes the draft off the page and stops keeping it alive. */
  close(): Promise<void>;
}

export function makeEngineHost(d: HostDeps): EngineHost {
  let last: SessionLedger | null = null;
  let stamp = Date.now();
  let drafting = false;
  let keeper: ReturnType<typeof setInterval> | null = null;
  /** The document the session is bound to, from its first look at the page: every later call is for that one only. */
  let bind: Bind | null = null;

  /** The tab, only while it is still on the session's site. */
  const tabNow = async (): Promise<chrome.tabs.Tab | null> => {
    const tab = await chrome.tabs.get(d.tabId).catch(() => undefined);
    return tab && originOf(tab.url) === d.origin && !!d.origin ? tab : null;
  };
  const page = async <T>(call: PageCall): Promise<T | null> => {
    if (!(await tabNow())) {
      if (bind) throw new SessionEnded(PAGE_GONE);
      return null;
    }
    const answer = (await chrome.tabs.sendMessage(d.tabId, { type: 'ww:engine', call: bind ? { ...call, bind } : call }).catch(() => null)) as (T & { gone?: boolean }) | null;
    // the page was reloaded or went elsewhere on the same site: the session ends, whatever it was about to do
    if (answer && typeof answer === 'object' && answer.gone === true) throw new SessionEnded(PAGE_GONE);
    return answer ?? null;
  };
  /** Before anything that reads or photographs the page outside those calls: it is still the session's page. */
  const sure = async (): Promise<void> => {
    if (!(await page<{ ok: boolean }>({ call: 'ping' }))?.ok) throw new SessionEnded(PAGE_GONE);
  };

  return {
    ledger: () => last,
    async close() {
      if (keeper) clearInterval(keeper);
      keeper = null;
      if (!drafting) return;
      drafting = false;
      // (to the tab itself, wherever it is now: a draft is never left behind)
      await chrome.tabs.sendMessage(d.tabId, { type: 'ww:engine', call: { call: 'end', session: d.session } }).catch(() => undefined);
    },
    async still() {
      try {
        await sure();
        return true;
      } catch {
        return false;
      }
    },
    async scene(max, near) {
      const s = await page<Scene>({ call: 'scene', ...(max ? { max } : {}), ...(near ? { near } : {}) });
      if (s && !bind && s.doc && typeof s.at === 'string') bind = { doc: s.doc, at: s.at };
      return s;
    },
    async baseline(selectors) {
      await page({ call: 'baseline', selectors });
    },
    async preview(design, quality) {
      // each step is newer than the last, and never newer than a save that follows it
      stamp = Math.max(stamp + 1, Date.now());
      const a = await page<DraftAnswer>({ call: 'draft', design: { ...d.shell, css: design.css, edits: design.edits, enabled: true, updatedAt: stamp }, session: d.session, ttlMs: DRAFT_TTL_MS, quality });
      if (!a) return { ok: false, why: 'the tab was closed or is on another site now' };
      if (a.ok) {
        drafting = true;
        // while the model thinks, the draft is kept showing; if this worker stops, it goes by itself
        keeper ??= setInterval(() => void page({ call: 'keep', session: d.session, ttlMs: DRAFT_TTL_MS }).catch(() => undefined), KEEP_EVERY_MS);
      }
      return a;
    },
    sandbox: d.sandbox,
    async picture(work: PictureWork): Promise<PictureDone> {
      await sure();
      // (an SVG is read and cleaned in the page's isolated world, as the picture tool does; the page cannot touch it)
      return (await chrome.tabs.sendMessage(d.tabId, { type: 'ww:picture', work }).catch(() => null)) ?? { ok: false, error: 'The page did not answer: pictures are drawn with the page open.' };
    },
    storeArt: d.storeArt,
    artSvg: d.artSvg,
    async lookup(name, input) {
      await sure();
      const r = (await chrome.tabs.sendMessage(d.tabId, { type: 'ww:look', name, input }).catch(() => null)) as { text?: string } | null;
      return r?.text ?? 'The page did not answer.';
    },
    async screenshot(target, role): Promise<Shot> {
      await sure();
      const tab = await chrome.tabs.get(d.tabId).catch(() => undefined);
      if (!tab) return { ok: false, why: 'the tab was closed' };
      // typed text is blanked for every screenshot; the page says if something private is showing
      const mask = await page<MaskAnswer>({ call: 'mask', on: true });
      try {
        if (!mask) return { ok: false, why: 'the page did not answer' };
        const refusal = captureRefusal({ consent: role === 'designer' || d.reviewConsent, incognito: tab.incognito, active: tab.active, url: tab.url ?? '', sessionOrigin: d.origin, pageSays: mask.sensitive });
        if (refusal) return { ok: false, why: refusal };
        const r = (await chrome.tabs.sendMessage(d.tabId, { type: 'ww:look', name: 'screenshot', input: target === 'view' ? { view: true } : { selector: target } }).catch(() => null)) as { text: string; shot?: CaptureMessage['crop'] } | null;
        if (!r?.shot) return { ok: false, why: r?.text ?? 'the page did not answer' };
        // (capture itself checks that this tab is the one showing, before and after, and that its address did not change)
        const cap = await d.capture({ type: 'ww:capture', tabId: d.tabId, crop: r.shot });
        if (!cap.ok) return { ok: false, why: cap.error };
        const after = await chrome.tabs.get(d.tabId).catch(() => undefined);
        if (!after || originOf(after.url) !== d.origin || after.url !== tab.url) return { ok: false, why: 'the tab changed while it was photographed' };
        // the picture is used only if everything was still blank after it was taken: a field or frame that appeared
        // meanwhile, a mask that wore off, a page that did not answer, all mean it is thrown away
        const still = mask.token ? await page<{ ok: boolean }>({ call: 'masked', token: mask.token }) : null;
        if (!still?.ok) return { ok: false, why: 'the page changed while it was photographed' };
        return { ok: true, data: cap.data, box: [r.shot.x, r.shot.y, r.shot.w, r.shot.h], fingerprint: fingerprintOf(cap.data) };
      } finally {
        await chrome.tabs.sendMessage(d.tabId, { type: 'ww:engine', call: { call: 'mask', on: false } }).catch(() => undefined);
        await chrome.tabs.sendMessage(d.tabId, { type: 'ww:look', name: 'shotDone' }).catch(() => undefined);
      }
    },
    async groupsAt(region: Box, selectors: string[]) {
      return (await page<string[]>({ call: 'at', region, selectors })) ?? [];
    },
    async colourVariables(names: string[]) {
      const got = await page<string[]>({ call: 'colours', names });
      // (only names that were asked about count: the page's word is not taken for any other)
      return Array.isArray(got) ? got.filter((n) => typeof n === 'string' && names.includes(n)) : [];
    },
    async anchors(selectors: string[]) {
      // (checked like anything a page says: only counts and selectors of the right shape are kept)
      const got = await page<Anchors>({ call: 'anchors', selectors });
      if (!got || typeof got.at !== 'string' || !got.ways || typeof got.ways !== 'object') return null;
      const ways: Anchors['ways'] = {};
      for (const [sel, w] of Object.entries(got.ways).slice(0, 200)) {
        if (!w || !Number.isInteger(w.n) || w.n < 1 || !Array.isArray(w.alts)) continue;
        ways[sel] = { n: w.n, alts: w.alts.filter((x): x is string => typeof x === 'string' && x.length <= 600).slice(0, 4) };
      }
      return { at: got.at.slice(0, 120), ways };
    },
    ...(d.render ? { render: d.render } : {}),
    ...(d.paint ? { paint: d.paint } : {}),
    progress(doing, ledger) {
      last = ledger;
      const all = totalsOf(ledger.requests);
      const tokens = all.input + all.cachedInput + all.cacheWrite + all.output + all.thoughts;
      d.progress(`${doing} · ${Math.round(tokens / 100) / 10}k tokens${all.usd > 0 ? ` · about ${all.usd < 0.01 ? '<$0.01' : `$${all.usd.toFixed(2)}`}` : ''}`);
    },
  };
}

export { ledgerLine };
