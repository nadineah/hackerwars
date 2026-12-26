/**
 * JavaScript a design may carry (docs/spec-javascript.md). The script is the AI's or the person's own JavaScript and
 * runs through Chrome's user scripts (background/scripts.ts), in the user-script world of the pages of the design's
 * own website: it reaches the page as any user script does, and nothing of the extension.
 *
 * It runs only while the design is on, the script is not switched off, and the person approved this exact text: an
 * approval is the fingerprint of the text that was shown, so a changed script waits for a new one.
 */
import type { Design } from './types';
import { appliesOn } from './scope';
import { SENSITIVE_SEGMENT } from '../../theme-core/src';

export interface DesignScript {
  /** The script, as it was written. */
  code: string;
  /** What it does, in a sentence or two (shown when approval is asked). */
  about: string;
  /** It runs inside the site's own JavaScript (it can use the site's functions and variables), not beside it. */
  siteCode?: boolean;
  /** Switched off by the person: the look stays, the script does not run. */
  off?: boolean;
  /** Fingerprints (scriptHash) of the texts the person approved for this design, newest last. */
  approved?: string[];
}

export const MAX_SCRIPT_CHARS = 60_000;
/** Going back and forth between versions should not ask again for a text already approved: this many are kept. */
const APPROVALS_KEPT = 30;

/** The fingerprint of a script's exact text (SHA-256, hex), and of where it runs: inside the site's own code is another approval. */
export async function scriptHash(code: string, siteCode = false): Promise<string> {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(siteCode ? `${code}\u0000site` : code));
  return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The script with this text approved (and switched on: approving is asking for it to run). */
export const approve = (s: DesignScript, hash: string): DesignScript => {
  const { off: _off, ...rest } = s;
  return { ...rest, approved: [...(s.approved ?? []).filter((h) => h !== hash), hash].slice(-APPROVALS_KEPT) };
};

/**
 * A design's script after its text changed (the AI, a version brought back, a copy): the approvals stay, so a text
 * approved before runs again, and a new text does not.
 */
export const withCode = (was: DesignScript | undefined, code: string, about: string, siteCode = false): DesignScript | undefined => {
  const text = code.trim();
  if (!text) return undefined;
  return { code: text.slice(0, MAX_SCRIPT_CHARS), about: about.trim().slice(0, 600), ...(siteCode ? { siteCode: true } : {}), ...(was?.off ? { off: true } : {}), ...(was?.approved?.length ? { approved: was.approved } : {}) };
};

/** May a script be written for this request? 'setup': Interactive Effects is ticked, but Chrome's own switch for user scripts is off. */
export type ScriptSetting = 'on' | 'setup' | 'off';
/** What an answer says about the design's script: its text and what it does; null takes the saved one away; absent leaves it. */
export type ScriptSaid = { code: string; about: string; siteCode?: boolean } | null;

/**
 * The script fields of an AI's answer (the chat's submit_design, Edit Mode's edit_page): a script is taken only when
 * this request may have one, and a claim that one is needed only while Chrome's switch is not on.
 */
export function scriptAnswer(out: Record<string, unknown>, setting: ScriptSetting | undefined, siteCode: boolean | undefined): { script?: ScriptSaid; needsJavascript?: boolean } {
  if (setting === 'setup') return out.needs_javascript === true ? { needsJavascript: true } : {};
  if (setting !== 'on' || typeof out.script !== 'string') return {};
  const code = out.script.trim().slice(0, MAX_SCRIPT_CHARS);
  return { script: code ? { code, about: typeof out.script_about === 'string' ? out.script_about.replace(/\s+/g, ' ').trim().slice(0, 600) : '', ...(siteCode && out.script_site_code === true ? { siteCode: true } : {}) } : null };
}

export type ScriptState = 'none' | 'off' | 'waiting' | 'on';
/** Where a design's script stands: none, switched off, waiting for approval of its text, or approved and on. */
export async function scriptState(d: Pick<Design, 'script'>): Promise<ScriptState> {
  const s = d.script;
  if (!s?.code) return 'none';
  if (s.off) return 'off';
  return s.approved?.includes(await scriptHash(s.code, s.siteCode)) ? 'on' : 'waiting';
}

/** What runs for a design right now: its script's text and fingerprint; null when nothing may run. */
export async function running(d: Design | undefined): Promise<{ id: string; host: string; code: string; hash: string; siteCode: boolean } | null> {
  if (!d?.enabled || !d.script?.code || d.script.off) return null;
  const hash = await scriptHash(d.script.code, d.script.siteCode);
  return d.script.approved?.includes(hash) ? { id: d.id, host: d.host, code: d.script.code, hash, siteCode: !!d.script.siteCode } : null;
}

/** The event that tells a design's running script to stop (plain, with no detail: it is sent across script worlds). */
export const stopEvent = (designId: string): string => `ww-script-stop-${designId}`;

/** Does this design's script belong on this address? */
export const scriptBelongs = (d: Pick<Design, 'scope' | 'path' | 'host' | 'community'>, url: string): boolean => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && appliesOn(d, u.hostname, u.pathname);
  } catch {
    return false;
  }
};

/**
 * The test, as JavaScript text, of whether a design's script belongs on a path: the same rule its look goes by
 * (shared/scope.ts appliesTo). An installed theme: the pages it declares, and never a sign-in, security or payment
 * page. One's own design: its page when it is for one page, else the whole website.
 */
function belongsTest(d: Pick<Design, 'scope' | 'path' | 'community'>): string {
  const norm = "const p = (path.split(/[?#]/)[0] || '/').replace(/\\/{2,}/g, '/').replace(/\\/+$/, '') || '/';";
  if (d.community) {
    const sc = d.community.pathScope;
    const paths = JSON.stringify(sc.mode === 'all' ? [] : sc.paths.map((x) => (x.split(/[?#]/)[0] || '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/'));
    const inScope = sc.mode === 'all' ? 'true' : sc.mode === 'exact' ? `${paths}.includes(p)` : `${paths}.some((b) => b === '/' || p === b || p.startsWith(b + '/'))`;
    return `(path) => { ${norm} return !p.split('/').some((s) => ${SENSITIVE_SEGMENT.toString()}.test(s)) && ${inScope}; }`;
  }
  if (d.scope !== 'page') return '() => true';
  return `(path) => { ${norm} return p === ${JSON.stringify((d.path ?? '/').replace(/\/+$/, '') || '/')}; }`;
}

/**
 * The script as it is given to Chrome. Around the person's script there is only what switching it off needs:
 * - it does not start twice on one page (a mark on the page says which text is running);
 * - it starts only where its design applies (belongsTest: a page-only design's page; an installed theme's own pages,
 *   never a sign-in, security or payment page);
 * - `whimsy.signal` is aborted and `whimsy.onStop` callbacks run when the design is switched off, changed or left,
 *   so the script can take its listeners, timers and elements away.
 */
export function wrapped(d: Pick<Design, 'id' | 'scope' | 'path' | 'community'>, code: string, hash: string): string {
  const mark = `wwScript${d.id.replace(/[^a-z0-9]/gi, '')}`;
  return `(() => {
  const root = document.documentElement, mark = ${JSON.stringify(mark)}, hash = ${JSON.stringify(hash)};
  if (!(${belongsTest(d)})(location.pathname)) return;
  if (root.dataset[mark] === hash) return;
  root.dataset[mark] = hash;
  const stop = new AbortController();
  document.addEventListener(${JSON.stringify(stopEvent(d.id))}, () => { stop.abort(); if (root.dataset[mark] === hash) delete root.dataset[mark]; }, { once: true });
  const whimsy = { signal: stop.signal, onStop: (fn) => stop.signal.addEventListener('abort', () => { try { fn(); } catch (e) { console.error('[Web Whimsy] script', e); } }, { once: true }) };
  try {
    ((whimsy) => {
${code}
    })(whimsy);
  } catch (e) {
    console.error('[Web Whimsy] script', e);
  }
})();`;
}

/**
 * The web addresses written in a script, read from its text by the extension itself (shown when approval is asked,
 * beside the AI's own account of what the script does). A script can still build an address this does not see:
 * the list informs, it does not guarantee.
 */
export function addressesIn(code: string): string[] {
  const found = new Set<string>();
  for (const m of code.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) found.add(m[1].toLowerCase());
  for (const m of code.matchAll(/["'`]\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) found.add(m[1].toLowerCase());
  return [...found].filter((h) => h !== 'www.w3.org').sort();
}
