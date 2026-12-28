/**
 * JavaScript a shared theme may carry (docs/spec-javascript.md). Used by the website (what is stored, hashed, checked
 * and shown to the administrator) and by the extension (what comes with an installed theme, always to be approved by
 * its user before it runs).
 *
 * `scriptFindings` reads a script's text and says what stands out. It is deterministic and it is not a proof: a
 * script can hide what it does from a reader like this one. It is the first of three looks (this, the AI's review,
 * the administrator's own), and what it calls a block can never be approved.
 */
export interface ThemeScript {
  code: string;
  /** What it does, in the maker's (or the AI's) words: shown beside what the checks found, never instead of it. */
  about: string;
  /** It asks to run inside the site's own JavaScript, not beside it. */
  siteCode?: boolean;
}

/**
 * What a shared script may be at most: far more than the effects people ask for need (they are 800 to 3,500), and
 * little enough to read. 50,000 since 2026-12-28 (the owner; it was 20,000): a widget with settings and its own
 * drawings filled 20,000 only with its comments cut, and comments are what a reviewer reads.
 */
export const MAX_SHARED_SCRIPT_CHARS = 50_000;

export interface ScriptFinding {
  code: string;
  message: string;
  /** block: never published. flag: an administrator must decide, in writing. info: for the reader. */
  severity: 'block' | 'flag' | 'info';
  /** The lines of the script it was seen on (1-based), the first few. */
  lines?: number[];
}

/** The web addresses written in a script. A script can still build one this does not see. */
export function addressesIn(code: string): string[] {
  const found = new Set<string>();
  for (const m of code.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) found.add(m[1].toLowerCase());
  for (const m of code.matchAll(/["'`]\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) found.add(m[1].toLowerCase());
  return [...found].filter((h) => h !== 'www.w3.org').sort();
}

/**
 * The script with its comments blanked (line breaks kept, so line numbers hold). Quotes are followed, so that "//" inside
 * a text is not taken for a comment. A regular expression with a quote or a slash-star in it can mislead this; that is
 * why what is found only in the blanked part is still shown to the reviewer, never dropped.
 */
export function withoutComments(code: string): string {
  let out = '';
  let quote = '';
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    const next = code[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') out += code[++i] ?? '';
      else if (c === quote || (c === '\n' && quote !== '`')) quote = '';
    } else if (c === '/' && (next === '/' || next === '*')) {
      const end = next === '/' ? code.indexOf('\n', i) : code.indexOf('*/', i + 2);
      const stop = end < 0 ? code.length : next === '/' ? end : end + 2;
      out += code.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop - 1;
    } else {
      out += c;
      if (c === '"' || c === "'" || c === '`') quote = c;
    }
  }
  return out;
}

const LOOKS: { code: string; severity: ScriptFinding['severity']; pattern: RegExp; message: string }[] = [
  { code: 'eval', severity: 'block', pattern: /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(\s*["'`]|set(?:Timeout|Interval)\s*\(\s*["'`]/, message: 'It builds code from text and runs it (eval, new Function, or a timer given text).' },
  { code: 'document-write', severity: 'block', pattern: /\bdocument\s*\.\s*write(?:ln)?\s*\(/, message: 'It writes into the page with document.write.' },
  { code: 'outside-script', severity: 'block', pattern: /createElement\s*\(\s*["'`]script["'`]|\bimportScripts\s*\(|\bimport\s*\(/, message: 'It loads or adds another script.' },
  // (a shared script contacts nobody: what a server does with what it is sent, or sends back next month, no review can see)
  { code: 'network', severity: 'block', pattern: /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bRTCPeerConnection\b|\bWebTransport\b/, message: 'It can send or fetch over the network. A shared script may not contact any website: what a website sends back, or does with what it is sent, can change after a theme is approved, where no review can see it. To share this theme, ask Web Whimsy in the theme\u2019s chat to take the connection out of the script, then share again. You can describe the connection in the theme\u2019s description: people who install the theme can ask Web Whimsy to add it to their own copy, where they see and approve it.' },
  { code: 'navigation', severity: 'flag', pattern: /\blocation\s*\.\s*(?:href|assign|replace)\b|\blocation\s*=|\bwindow\s*\.\s*open\s*\(|\.submit\s*\(/, message: 'It can send the page somewhere else, open a window or submit a form.' },
  { code: 'cookies', severity: 'flag', pattern: /\bdocument\s*\.\s*cookie\b|\bcookieStore\b/, message: 'It reads or writes the site’s cookies.' },
  { code: 'field-values', severity: 'flag', pattern: /\.value\b|\bFormData\b|input\[type=["']?password/, message: 'It reads what is in fields or forms.' },
  { code: 'keys', severity: 'flag', pattern: /\.key\b|\.code\b|\bkeyCode\b|\.data\b(?=[^\n]*(?:input|beforeinput))/, message: 'It looks at which keys are pressed, not only that one was.' },
  { code: 'clipboard', severity: 'flag', pattern: /\bnavigator\s*\.\s*clipboard\b|execCommand\s*\(\s*["'`](?:copy|paste)/, message: 'It uses the clipboard.' },
  { code: 'hidden', severity: 'flag', pattern: /\batob\s*\(|\bfromCharCode\b|\\x[0-9a-f]{2}\\x[0-9a-f]{2}\\x[0-9a-f]{2}|[A-Za-z0-9+/]{160,}={0,2}/, message: 'Part of it is written in a hidden form (encoded text or built-up characters).' },
  { code: 'storage', severity: 'info', pattern: /\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/, message: 'It keeps something in the site’s storage in the browser.' },
  { code: 'site-globals', severity: 'info', pattern: /\bunsafeWindow\b|\bwindow\s*\[\s*["'`]/, message: 'It reaches for the site’s own variables by name.' },
];

/** What stands out in a script, most serious first. */
export function scriptFindings(script: Pick<ThemeScript, 'code' | 'siteCode'>, hostname?: string): ScriptFinding[] {
  const out: ScriptFinding[] = [];
  const code = script.code;
  if (code.length > MAX_SHARED_SCRIPT_CHARS) out.push({ code: 'too-long', severity: 'block', message: `It is longer than a shared script may be (${code.length} characters; at most ${MAX_SHARED_SCRIPT_CHARS}).` });
  const bare = withoutComments(code);
  const linesWith = (text: string, p: RegExp): number[] => text.split('\n').flatMap((l, i) => (p.test(l) ? [i + 1] : []));
  for (const look of LOOKS) {
    const real = linesWith(bare, look.pattern);
    const inCode = real.length > 0 || look.pattern.test(bare);
    const at = inCode ? real : linesWith(code, look.pattern);
    if (!inCode && !at.length && !look.pattern.test(code)) continue;
    // (only in a comment it does nothing: not a refusal, but the reviewer still sees it)
    const onlyComment = !inCode && look.severity === 'block';
    out.push({ code: look.code, severity: onlyComment ? 'flag' : look.severity, message: onlyComment ? `Only in a comment, where it does nothing: ${look.message}` : look.message, ...(at.length ? { lines: at.slice(0, 8) } : {}) });
  }
  // the addresses written in it: its own website's are for the reviewer to see; any other is never published (a link
  // or a request to a place the maker controls can be harmless today and something else after approval)
  const hosts = addressesIn(code);
  const own = (h: string): boolean => !!hostname && (h === hostname || h.endsWith(`.${hostname}`) || hostname.endsWith(`.${h}`));
  // (an address in a comment leads nowhere: shown to the reviewer, not refused)
  const live = new Set(addressesIn(bare));
  const others = hosts.filter((h) => !own(h) && live.has(h));
  const noted = hosts.filter((h) => !own(h) && !live.has(h));
  if (others.length) out.push({ code: 'other-sites', severity: 'block', message: `It names other websites (${others.join(', ')}). A shared script may only name its own website${hostname ? ` (${hostname})` : ''}: what is at another address can change after a theme is approved. People who install the theme can ask Web Whimsy to add a link or connection to their own copy.` });
  if (hosts.some(own)) out.push({ code: 'addresses', severity: 'flag', message: `Addresses of its own website written in it: ${hosts.filter(own).join(', ')}.` });
  if (noted.length) out.push({ code: 'comment-addresses', severity: 'flag', message: `Other websites named only in comments, where they lead nowhere: ${noted.join(', ')}.` });
  if (script.siteCode) out.push({ code: 'site-code', severity: 'flag', message: 'It asks to run inside the site’s own code, where it can use everything the site can.' });
  const rank = { block: 0, flag: 1, info: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/**
 * A design may carry several scripts, each with a short name and one thing it does (owner, 2026-12-26: "do multiple
 * scripts but only the one switch to turn them off. review can divide the scripts into sections but just still shows
 * them all on one page"). They are kept, approved, switched off, shared and reviewed together, as ONE text: each
 * script begins with a line "//#ww-script: name | what it does". So everything that handles a design's script as a
 * text goes on as before, and whoever reads it sees the sections. Kept apart they can be changed one at a time (the AI
 * sends only the one it changes: a long chat no longer resends everything) and an error in one leaves the others
 * running. A text with no such line is one script, "main".
 */
/**
 * Where one script runs, when that is not every page its design applies to: its first line may read
 * "//#ww-pages: /document /spreadsheets", the starts of its pages' paths. No such line: every page. The line is part
 * of the script's own text, so it is shown, approved, shared and fingerprinted with it.
 * (2026-12-27: a word count made for Google Docs showed on Google Sheets too: both are docs.google.com.)
 */
const PAGES_LINE = /^\/\/#ww-pages:(.*)$/;
export function scriptPages(code: string): string[] {
  const first = code.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const m = PAGES_LINE.exec(first.trim());
  if (!m) return [];
  const paths = m[1].split(/[\s,]+/).filter((p) => /^\/[\w.~%/-]+$/.test(p)).map((p) => `/${p.split('/').filter(Boolean).join('/')}`);
  return [...new Set(paths)].filter((p) => p !== '/').slice(0, 12);
}

export interface ScriptPart {
  name: string;
  about: string;
  code: string;
}
const PART_LINE = /^\/\/#ww-script: ([a-z0-9][a-z0-9-]{0,29})(?: \| (.*))?$/;
/** A name for a script, from whatever was given: lower case, letters, digits and hyphens. */
export const scriptName = (given: unknown): string => String(given ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

/** The scripts in a design's script text, in the order they stand. `about`: what a text with no section line does (it is one script). */
export function scriptParts(code: string, about = ''): ScriptPart[] {
  const head: string[] = [];
  const found: { name: string; about: string; lines: string[] }[] = [];
  for (const line of code.split(/\r?\n/)) {
    const m = PART_LINE.exec(line.trimEnd());
    if (m) found.push({ name: m[1], about: m[2] ?? '', lines: [] });
    else if (found.length) found[found.length - 1].lines.push(line);
    else head.push(line);
  }
  const first = head.join('\n').trim();
  const parts = found.map((p) => ({ name: p.name, about: p.about, code: p.lines.join('\n').trim() })).filter((p) => p.code);
  return first ? [{ name: 'main', about: found.length ? '' : about, code: first }, ...parts.filter((p) => p.name !== 'main')] : parts;
}

/** The one text of several scripts (a section line in a script's own text would make two of it: such lines are taken out). */
export const joinScripts = (parts: ScriptPart[]): string =>
  parts
    .map((p) => `//#ww-script: ${scriptName(p.name) || 'main'}${p.about.trim() ? ` | ${p.about.replace(/\s+/g, ' ').trim().slice(0, 200)}` : ''}\n${p.code.split(/\r?\n/).filter((l) => !PART_LINE.test(l.trimEnd())).join('\n').trim()}`)
    .join('\n\n');

/** For showing a script text in sections on one page: each script with its name, what it does, and its lines numbered as in the whole text. */
export function scriptSections(code: string, about = ''): { name: string; about: string; from: number; lines: string[] }[] {
  const all = code.split(/\r?\n/);
  const out: { name: string; about: string; from: number; lines: string[] }[] = [];
  let cur: { name: string; about: string; from: number; lines: string[] } | null = null;
  all.forEach((line, i) => {
    const m = PART_LINE.exec(line.trimEnd());
    if (m) out.push((cur = { name: m[1], about: m[2] ?? '', from: i + 2, lines: [] }));
    else if (cur) cur.lines.push(line);
    else out.push((cur = { name: 'main', about, from: i + 1, lines: [line] }));
  });
  // the empty lines between two scripts belong to neither: a section ends with its last line of text
  for (const s of out) while (s.lines.length && !s.lines[s.lines.length - 1].trim()) s.lines.pop();
  return out.filter((s) => s.lines.length);
}
