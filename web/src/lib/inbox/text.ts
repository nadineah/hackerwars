/**
 * Email made safe to show: plain text only. HTML is never rendered; tags are dropped (with what is inside scripts, styles
 * and the head), so no image, font or anything else is ever loaded, and no link is followed. Links stay as text the
 * admin can read (React shows them as text, never clickable); in safety mail they are removed altogether. Characters
 * that hide or reorder text (zero-width, direction overrides) are removed, so what is shown is what is there.
 */

export const MAX_TEXT = 20_000;

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', bull: '•', middot: '·' };

/** Decodes HTML character references (named, decimal, hex); what is not one stays as it is. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Zero-width characters, direction overrides and other invisible controls (not tabs or new lines). */
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f­​-‏‪-‮⁠-⁤⁦-⁯﻿]/g;
/**
 * Anything that leads somewhere, for safety mail: any scheme (https://, mailto:, data:, …), www., and bare domains with or
 * without a path (bad.example/x). Email addresses stay (who wrote, who to answer): a domain right after @ is not removed.
 * Removing too much (a file name like notes.txt) is the safe way to be wrong here.
 */
const LINK = /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s<>"'`]+|\b(?:mailto|tel|sms|data|javascript|vbscript|file|ftp|blob|about|intent|ms-[a-z-]+):[^\s<>"'`]+|\bwww\.[^\s<>"'`]+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]{0,62})\.)+[a-z]{2,24}\b(?:[/?#:][^\s<>"'`]*)?/gi;

/** A tag, with quoted attribute values that may hold ">" (a tag left open at the very end counts too). */
const TAG = /<\/?[a-z!?][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*(?:>|$)/gi;
/** Elements whose content is never text to show; an unclosed one runs to the end (shown: less, never more). */
const HIDDEN_ELEMENTS = /<(script|style|head|title|template|noscript|svg|math|iframe|object|embed|textarea|xmp|plaintext)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;

/** An email body (HTML or plain text) as safe plain text. */
export function safeText(body: string, opts: { restricted?: boolean; max?: number } = {}): string {
  let s = body.length > 2_000_000 ? body.slice(0, 2_000_000) : body;
  // any tag at all makes it HTML (an address in angle brackets, <ada@example.com>, is not a tag)
  const html = /<\/?[a-z][a-z0-9-]*(?:[\s/>]|$)|<!--|<!doctype/i.test(s);
  if (html) {
    s = s
      .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
      .replace(HIDDEN_ELEMENTS, '')
      // a link keeps where it goes, as text: "words (address)"
      .replace(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi, (_m, d: string, q: string, b: string, inner: string) => {
        const href = d ?? q ?? b ?? '';
        const words = inner.replace(TAG, '').trim();
        return words && decodeEntities(words) !== decodeEntities(href) ? `${inner} (${href})` : href;
      })
      .replace(/<img\b[^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*(?:>|$)/gi, '[image not shown]')
      .replace(/<(br|hr)\b[^>]*>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|pre|table|section|article|header|footer)\s*>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<\/t[dh]\s*>/gi, '\t')
      .replace(TAG, '');
    s = decodeEntities(s);
  }
  s = s.replace(/\r\n?/g, '\n').replace(HIDDEN, '');
  if (opts.restricted) s = s.replace(LINK, '[link removed]');
  s = s
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const max = opts.max ?? MAX_TEXT;
  return s.length > max ? `${s.slice(0, max)}\n\n[cut: the rest is in Zoho]` : s;
}

/** Text already kept, made restricted (an ordinary message moved to Safety): its links removed too. */
export const restrictText = (text: string): string => text.replace(/\r\n?/g, '\n').replace(HIDDEN, '').replace(LINK, '[link removed]');

/** A header or field as plain text on one line (names, subjects). */
export const oneLine = (s: string, max = 300): string => safeText(decodeEntities(s), { max }).replace(/\s+/g, ' ').slice(0, max);

/** "Name" <a@b.c>, a@b.c, Name <a@b.c> (HTML-escaped too, as Zoho's list gives them): each address and its name. */
export function parseAddresses(raw: string): { name: string; address: string }[] {
  const s = decodeEntities(raw ?? '');
  const out: { name: string; address: string }[] = [];
  // commas inside quotes do not separate
  const parts: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    if ((ch === ',' || ch === ';') && !quoted) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  for (const p of parts) {
    const angle = /<\s*([^<>\s]+@[^<>\s]+)\s*>/.exec(p);
    const bare = /([^\s<>"',;]+@[^\s<>"',;]+\.[^\s<>"',;]+)/.exec(p);
    const address = (angle?.[1] ?? bare?.[1] ?? '').toLowerCase();
    if (!address) continue;
    const name = angle ? p.slice(0, angle.index).replace(/["']/g, '').trim() : '';
    out.push({ name: oneLine(name, 100), address: address.slice(0, 254) });
  }
  return out;
}

/** Message-IDs in a header (<…>), lower-cased, at most a few dozen. */
export const messageIds = (h: string | undefined): string[] => [...new Set((h ?? '').match(/<[^<>\s]{3,250}>/g) ?? [])].map((x) => x.toLowerCase()).slice(0, 50);
