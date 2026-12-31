/**
 * A design shown on the page while it is being written (docs/spec-claude-agent.md, section 7). The model writes its
 * CSS as plain text between <css> and </css> before it calls submit_design (text arrives piece by piece from every
 * model; a tool call's arguments arrive in one lump from Gemini). As the text comes, the rules that are whole so far
 * go to the page, and the model's own comments in the CSS say what it is working on, for the chat: neither costs a
 * token more.
 */

const OPEN = /<css>\s*/i;
const CLOSE = /<\/css>/i;

/** The CSS written so far in a reply's text (after <css>, up to </css> when that has come), or null when none was begun. */
export function cssWritten(text: string): { css: string; done: boolean } | null {
  const open = OPEN.exec(text);
  if (!open) return null;
  const rest = text.slice(open.index + open[0].length);
  const close = CLOSE.exec(rest);
  if (close) return { css: rest.slice(0, close.index).trim(), done: true };
  // (the closing tag may be half written: "</cs")
  return { css: rest.replace(/<\/?c?s?s?$/i, ''), done: false };
}

/** A picture the design names for the illustrator, on a line of its own before the CSS. */
export interface NamedPicture {
  name: string;
  describe: string;
  w?: number;
  h?: number;
  /** type="svg" on its line: drawn by the illustrator as an SVG even when painted pictures are allowed. */
  drawn?: boolean;
  /**
   * photo="2" on its line: it shows something from the user's own picture of that number ("Reference image 2"), so
   * whoever makes it is given that picture too, beside the words (owner, 2026-12-31: a pet was drawn from a description
   * alone, by a model that never saw the pet).
   */
  photo?: number;
}
const PICTURE = /<picture\b([^>]*)>([^<]{3,2000})<\/picture>/gi;

/** The pictures named so far in a reply's text (only those whose line is whole). */
export function picturesWritten(text: string): NamedPicture[] {
  const out: NamedPicture[] = [];
  for (const m of text.matchAll(PICTURE)) {
    const attr = (k: string) => new RegExp(`\\b${k}\\s*=\\s*["']?([\\w-]+)`, 'i').exec(m[1])?.[1];
    const name = attr('name');
    if (!name || !/^[a-z0-9][a-z0-9-]{0,39}$/i.test(name)) continue;
    const w = Number(attr('w'));
    const h = Number(attr('h'));
    const photo = Number(attr('photo'));
    out.push({ name: name.toLowerCase(), describe: m[2].replace(/\s+/g, ' ').trim(), ...(w > 0 ? { w } : {}), ...(h > 0 ? { h } : {}), ...(attr('type')?.toLowerCase() === 'svg' ? { drawn: true } : {}), ...(Number.isInteger(photo) && photo >= 1 && photo <= 8 ? { photo } : {}) });
  }
  return out;
}

/** A reply's words without the CSS it wrote and the pictures it named (what is left to say to the person). */
export const withoutCss = (all: string): string => {
  const text = all.replace(PICTURE, '');
  const open = OPEN.exec(text);
  if (!open) return text.trim();
  const close = CLOSE.exec(text.slice(open.index));
  return (text.slice(0, open.index) + (close ? text.slice(open.index + close.index + close[0].length) : '')).trim();
};

/**
 * The part of unfinished CSS that can be shown: up to the end of the last whole rule (a rule cut off in the middle
 * would be read by the browser together with whatever comes after it). Strings and comments are stepped over, so a
 * brace inside one is not a rule's end.
 */
export function wholeRules(css: string): string {
  let depth = 0;
  let end = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      if (close < 0) break;
      i = close + 1;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch) j += css[j] === '\\' ? 2 : 1;
      if (j >= css.length) break;
      i = j;
    } else if (ch === '{') depth++;
    else if (ch === '}') {
      depth = Math.max(0, depth - 1);
      if (depth === 0) end = i + 1;
    }
  }
  return css.slice(0, end);
}

/** The latest short comment in the CSS: what the model says it is styling now ("Video cards"), or ''. */
export function workingOn(css: string): string {
  let last = '';
  for (const m of css.matchAll(/\/\*([^*]|\*(?!\/))*\*\//g)) {
    const words = m[0].slice(2, -2).replace(/[=\-_*#~]{3,}/g, ' ').replace(/\s+/g, ' ').trim();
    // (its opening brief is not a step; a divider with no words says nothing)
    if (words.length >= 3 && words.length <= 60 && !/^(brief|plan|direction)\b/i.test(words)) last = words;
  }
  return last;
}
