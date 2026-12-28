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
import { joinScripts, scriptName, scriptPages, scriptParts, SENSITIVE_SEGMENT } from '../../theme-core/src';

export interface DesignScript {
  /** The script, as it was written. */
  code: string;
  /** What it does, in a sentence or two (shown when approval is asked). */
  about: string;
  /** What the latest change to it does, in a sentence (shown when approval of a changed script is asked: owner, 2026-12-26, the dialog showed the old description after a widget was added). */
  change?: string;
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
export const withCode = (was: DesignScript | undefined, code: string, about: string, siteCode = false, change = ''): DesignScript | undefined => {
  const text = code.trim();
  if (!text) return undefined;
  // (no word on what it does: the one it had stays, which is better than none)
  const says = about.trim().slice(0, 600) || (was?.about ?? '');
  // (what changed is said of a text that differs from the one before; the same text again keeps what was said of it)
  const changed = was?.code && was.code !== text.slice(0, MAX_SCRIPT_CHARS) ? change.trim().slice(0, 300) : was?.code ? (was.change ?? '') : '';
  return { code: text.slice(0, MAX_SCRIPT_CHARS), about: says, ...(changed ? { change: changed } : {}), ...(siteCode ? { siteCode: true } : {}), ...(was?.off ? { off: true } : {}), ...(was?.approved?.length ? { approved: was.approved } : {}) };
};

/** May a script be written for this request? 'setup': Interactive Effects is ticked, but Chrome's own switch for user scripts is off. */
export type ScriptSetting = 'on' | 'setup' | 'off';
/** What an answer says about the design's script: its text and what it does; null takes the saved one away; absent leaves it. */
export type ScriptSaid = { code: string; about: string; siteCode?: boolean; change?: string; /** Which of the design's scripts this is (absent: "main"). An empty code with a name takes that one away. */ name?: string } | null;

/** Is this script in the design as it was sent? (Not when the design's scripts would have been too long with it: withSaid.) */
export function scriptTaken(now: DesignScript | undefined, said: NonNullable<ScriptSaid>): boolean {
  if (!said.code.trim()) return true;
  const name = scriptName(said.name) || 'main';
  const sent = scriptParts(joinScripts([{ name, about: '', code: said.code }]))[0]?.code ?? '';
  return scriptParts(now?.code ?? '').some((p) => p.name === name && p.code === sent);
}
export const TOO_LONG = `together the design's scripts would be over ${MAX_SCRIPT_CHARS.toLocaleString('en-US')} characters`;

/**
 * A design's script after an answer about ONE of its scripts (theme-core scriptParts: the design's scripts are one
 * text, in sections): that one is added, replaced or, with no code, taken away, and the others stay as they are. The
 * one worked on comes first, so it is what the user sees first when asked to approve (owner, 2026-12-26). Approvals
 * stay with the design, as in withCode; undefined when no script is left.
 */
export function withSaid(was: DesignScript | undefined, said: NonNullable<ScriptSaid>): DesignScript | undefined {
  const name = scriptName(said.name) || 'main';
  const had = scriptParts(was?.code ?? '', was?.about ?? '');
  const others = had.filter((p) => p.name !== name);
  const code = said.code.trim();
  const now = code ? [{ name, about: said.about.replace(/\s+/g, ' ').trim(), code }, ...others] : others;
  if (!now.length) return undefined;
  // (over the limit together: the change is not taken, and whoever sent it is told, scriptTaken. Cut at the limit, a
  // script the design has would end in the middle and stop working)
  if (code && joinScripts(now).length > MAX_SCRIPT_CHARS) return was;
  const about = now.length === 1 ? now[0].about : now.map((p) => `${p.name}: ${p.about}`).join(' ');
  // (what this change does, for the approval dialog: the AI's own words, or at least which script it was)
  const change = said.change?.trim() || (!was?.code ? '' : !code ? `Removes the script "${name}".` : had.some((p) => p.name === name) ? `Changes the script "${name}".` : `Adds the script "${name}": ${said.about.trim()}`);
  return withCode(was, joinScripts(now), about, !!said.siteCode || (!!was?.siteCode && others.length > 0), change);
}

/**
 * The script fields of an AI's answer (the chat's submit_design, Edit Mode's edit_page): a script is taken only when
 * this request may have one, and a claim that one is needed only while Chrome's switch is not on.
 */
export function scriptAnswer(out: Record<string, unknown>, setting: ScriptSetting | undefined, siteCode: boolean | undefined): { script?: ScriptSaid; needsJavascript?: boolean } {
  if (setting === 'setup') return out.needs_javascript === true ? { needsJavascript: true } : {};
  if (setting !== 'on' || typeof out.script !== 'string') return {};
  const code = out.script.trim().slice(0, MAX_SCRIPT_CHARS);
  const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const name = scriptName(out.script_name);
  // (no text: with a name, that one script is taken away; with none, all of them)
  if (!code) return { script: name ? { code: '', about: '', name } : null };
  return { script: { code, about: line(out.script_about, 600), ...(name ? { name } : {}), ...(line(out.script_change, 300) ? { change: line(out.script_change, 300) } : {}), ...(siteCode && out.script_site_code === true ? { siteCode: true } : {}) } };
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

/** The mark a running script leaves on the page (a data- attribute of the page's root, by design): the text that runs. */
export const scriptMark = (designId: string): string => `wwScript${designId.replace(/[^a-z0-9]/gi, '')}`;
/** Where the last lines a script logged are kept on the page: a meta element in the head (its content changing restyles nothing). */
export const scriptLogName = (designId: string): string => `${scriptMark(designId)}Log`;
/** The name its code runs under, as an error's own account of where it happened says it. */
const sourceName = (designId: string): string => `ww-script-${designId.replace(/[^a-z0-9]/gi, '')}.js`;

/**
 * The script as it is given to Chrome. Around the person's script there is only what switching it off needs, and
 * what telling its maker that it failed needs:
 * - it does not start twice on one page (a mark on the page says which text is running);
 * - it starts only where its design applies (belongsTest: a page-only design's page; an installed theme's own pages,
 *   never a sign-in, security or payment page);
 * - `whimsy.signal` is aborted and `whimsy.onStop` callbacks run when the design is switched off, changed or left,
 *   so the script can take its listeners, timers and elements away;
 * - each of the design's scripts (theme-core scriptParts) runs by itself: one that throws leaves the others running;
 * - a script whose first line names its pages (theme-core scriptPages: "//#ww-pages: /document") starts only on those,
 *   and is stopped (its own whimsy.signal) when a single-page site moves on to a page that is not one of them, and
 *   started when it comes to one (the address is looked at twice a second, only when some script names its pages);
 * - an error it throws, at its start or later (in a listener, a timer), is counted on the page beside the mark, with
 *   the first one's message, so the page's checks can say so (2026-12-26: the AI could not tell whether a script it
 *   had written ran at all, and said it worked). Only errors that happened in this script's own code are counted;
 * - what it logs (console.log and the like, inside the script) is also kept on the page, the last few lines, short:
 *   the page's checks pass them to the AI, which is how it finds out what its script met on the page instead of
 *   guessing (owner, 2026-12-26: "it can't just guess at fixes"). The browser's own console gets them as always;
 * - an observer of the script's that feeds itself is stopped. Seen 2026-12-26 on Google Docs: a widget's script
 *   watched the whole page for changes and wrote its number into the page inside that watcher, which called the
 *   watcher again, without end: the tab froze, and with it the turn. A MutationObserver made by the script that runs
 *   more than 300 times within a second is disconnected, and that is counted as an error of the script's.
 */
export function wrapped(d: Pick<Design, 'id' | 'scope' | 'path' | 'community'>, code: string, hash: string): string {
  const mark = scriptMark(d.id);
  const source = sourceName(d.id);
  return `(() => {
  const root = document.documentElement, mark = ${JSON.stringify(mark)}, hash = ${JSON.stringify(hash)};
  if (!(${belongsTest(d)})(location.pathname)) return 'no';
  if (root.dataset[mark] === hash) return 'on';
  root.dataset[mark] = hash;
  const stop = new AbortController();
  delete root.dataset[mark + 'Errors'];
  delete root.dataset[mark + 'Error'];
  document.addEventListener(${JSON.stringify(stopEvent(d.id))}, () => { stop.abort(); if (root.dataset[mark] === hash) { delete root.dataset[mark]; delete root.dataset[mark + 'Errors']; delete root.dataset[mark + 'Error']; } }, { once: true });
  const failed = (e) => { try { const n = Number(root.dataset[mark + 'Errors'] || 0) + 1; root.dataset[mark + 'Errors'] = String(n); if (n === 1) root.dataset[mark + 'Error'] = String((e && e.message) || e).slice(0, 200); } catch (x) {} };
  const mine = (e) => String((e && e.stack) || '').includes(${JSON.stringify(source)});
  addEventListener('error', (ev) => { if (ev.filename === ${JSON.stringify(source)} || mine(ev.error)) failed(ev.error || ev.message); }, { signal: stop.signal });
  addEventListener('unhandledrejection', (ev) => { if (mine(ev.reason)) failed(ev.reason); }, { signal: stop.signal });
  const logged = [];
  let writing = 0;
  const write = () => { writing = 0; try { let m = document.head.querySelector('meta[name="' + mark + 'Log"]'); if (!m) { m = document.createElement('meta'); m.name = mark + 'Log'; document.head.appendChild(m); } m.content = JSON.stringify(logged); } catch (x) {} };
  const words = (a) => { if (typeof a === 'string') return a; try { return a instanceof Error ? String(a.message) : JSON.stringify(a); } catch (x) { return String(a); } };
  const said = Object.create(console);
  for (const kind of ['log', 'info', 'warn', 'error', 'debug']) said[kind] = (...args) => { try { logged.push(args.map(words).join(' ').slice(0, 160)); if (logged.length > 8) logged.shift(); if (!writing) writing = setTimeout(write, 200); } catch (x) {} console[kind](...args); };
  stop.signal.addEventListener('abort', () => { try { document.head.querySelector('meta[name="' + mark + 'Log"]')?.remove(); } catch (x) {} }, { once: true });
  const Watcher = class extends MutationObserver {
    constructor(fn) {
      let runs = 0, since = 0;
      super((records, self) => {
        const now = Date.now();
        if (now - since > 1000) { since = now; runs = 0; }
        if (++runs > 300) { self.disconnect(); failed(new Error('A MutationObserver of this script ran over 300 times in a second and was stopped: what it does changes the very part it watches, which calls it again without end. Write outside the part it observes, or only when the value differs.')); return; }
        return fn(records, self);
      });
    }
  };
  const parts = [
${scriptParts(code)
  .map((p) => `    { name: ${JSON.stringify(p.name)}, pages: ${JSON.stringify(scriptPages(p.code))}, run: (whimsy, console, MutationObserver) => {
${p.code}
    } },`)
  .join('\n')}
  ];
  const here = (pages) => { if (!pages.length) return true; const p = '/' + location.pathname.split('/').filter(Boolean).join('/'); return pages.some((b) => p === b || p.startsWith(b + '/')); };
  const going = new Map();
  const begin = (part) => {
    const own = new AbortController();
    going.set(part, own);
    const whimsy = { signal: own.signal, onStop: (fn) => own.signal.addEventListener('abort', () => { try { fn(); } catch (e) { console.error('[Web Whimsy] script', e); } }, { once: true }) };
    try { part.run(whimsy, said, Watcher); } catch (e) { failed(e); console.error('[Web Whimsy] script ' + part.name, e); }
  };
  const sync = () => { for (const part of parts) { const own = going.get(part); if (here(part.pages)) { if (!own) begin(part); } else if (own) { going.delete(part); own.abort(); } } };
  stop.signal.addEventListener('abort', () => { for (const own of going.values()) own.abort(); going.clear(); }, { once: true });
  sync();
  if (parts.some((part) => part.pages.length)) { let was = location.pathname; const moved = setInterval(() => { if (location.pathname !== was) { was = location.pathname; sync(); } }, 500); stop.signal.addEventListener('abort', () => clearInterval(moved), { once: true }); }
  return 'on';
})();
//# sourceURL=${source}`;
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
