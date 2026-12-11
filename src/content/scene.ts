/**
 * The page as the design engine sees it (spec §7.1, §9.1, §11.2): not its HTML, but its groups: elements that look
 * and work alike under one selector that finds them again (a header, 24 cards, the search field, body text), each
 * with what it is likely to be, where it is, and how it looks now. Nothing typed into a field is ever read, and only
 * short labels of headings and controls are taken, to tell groups apart.
 *
 * A kind is a guess with a confidence (roles and tags first, then shape and place); the selector and the count are
 * facts, read off the page as it is now.
 */
import type { Box, Flow, GroupKind, Scene, SceneGroup } from '../engine/types';
import { isSafeSelector } from '../shared/validate';
import { parseColor, toHex } from '../shared/contrast';
import { isEditable, isStableToken, ownText } from './identity';
import { alphaOf, isShown, paintsBox, type PaintStyle } from './visual';
import { pageTone } from './extract';
import { colourTokens, type Token } from './tokens';
import { classPartWay, hookWay, labelWay, looksHashed, perLoad, sturdyClass } from './sturdy';

/**
 * A link that shows the commonest link colour in the window, with a selector that finds a link of that colour again
 * (null: fewer than three links share a colour, or no selector leads to one).
 */
function textLink(vh: number): { el: Element; selector: string } | null {
  const tally = new Map<string, Element[]>();
  let looked = 0;
  for (const a of document.querySelectorAll('a[href]')) {
    if (looked >= 400) break;
    const r = a.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > vh || !a.textContent?.trim()) continue;
    looked++;
    const c = getComputedStyle(a).color;
    tally.set(c, [...(tally.get(c) ?? []), a]);
  }
  const top = [...tally].sort((x, y) => y[1].length - x[1].length)[0];
  if (!top || top[1].length < 3) return null;
  const [colour, els] = top;
  const ways: string[] = [];
  for (let n = els[Math.floor(els.length / 2)].parentElement, hops = 0; n && n !== document.body && hops < 12; n = n.parentElement, hops++) if (n.id && isStableToken(n.id)) ways.push(`#${n.id} a[href]`);
  // (the outermost named part first: its name lasts longer than that of a paragraph)
  ways.reverse();
  ways.push('main a[href]', 'a[href]');
  for (const way of ways) {
    const first = [...document.querySelectorAll(way)].slice(0, 40).find((x) => x.getClientRects().length > 0);
    if (first && getComputedStyle(first).color === colour) return { el: first, selector: way };
  }
  return null;
}

const SKIP = /^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|HEAD|TITLE|BASE|BR|WBR|WW-EDITOR|WW-ACT|OPTION|OPTGROUP|SOURCE|TRACK|PARAM)$/;
const VOID = /^(INPUT|IMG|BR|HR|TEXTAREA|SELECT|VIDEO|AUDIO|CANVAS|IFRAME|EMBED|OBJECT|SVG|PICTURE)$/i;
const MEDIA = /^(IMG|VIDEO|PICTURE|CANVAS|IFRAME|EMBED|OBJECT)$/;
const MAX_WALK = 6000;
const esc = (s: string) => CSS.escape(s);

export { looksHashed };

let revision = 0;
/** The newest scene's number (a batch made for an older one is checked more carefully). */
export const sceneRevision = (): number => revision;

interface Seen {
  el: Element;
  rect: DOMRect;
  cs: CSSStyleDeclaration;
  kind: GroupKind;
  sure: number;
}

const roleOf = (el: Element): string => (el.getAttribute('role') ?? '').toLowerCase();

/** What an element is likely to be, and how sure (roles and tags are surer than shape and place). */
function classify(el: Element, cs: CSSStyleDeclaration, r: DOMRect, vw: number, vh: number): { kind: GroupKind; sure: number } | null {
  const t = el.tagName;
  const role = roleOf(el);
  const pinned = cs.position === 'fixed' || cs.position === 'sticky';
  if (t === 'HEADER' || role === 'banner') return { kind: 'header', sure: 0.9 };
  if (t === 'NAV' || role === 'navigation') return { kind: 'navigation', sure: 0.9 };
  if (t === 'ASIDE' || role === 'complementary') return { kind: 'sidebar', sure: 0.8 };
  if (t === 'MAIN' || role === 'main') return { kind: 'main', sure: 0.9 };
  if (t === 'FOOTER' || role === 'contentinfo') return { kind: 'footer', sure: 0.9 };
  if (t === 'DIALOG' || /^(dialog|alertdialog|menu|listbox|tooltip)$/.test(role)) return { kind: 'raised-surface', sure: 0.85 };
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(t) || (el as HTMLElement).isContentEditable) {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    if (/^(hidden|checkbox|radio|range|color|file)$/.test(type)) return null;
    if (type === 'submit' || type === 'button' || type === 'reset') return { kind: 'button', sure: 0.9 };
    const search = type === 'search' || role === 'searchbox' || role === 'combobox' || !!el.closest('[role="search"],form[action*="search" i]') || /^(q|query|search|search_query|s)$/i.test(el.getAttribute('name') ?? '');
    return { kind: search ? 'search' : 'input', sure: search ? 0.8 : 0.9 };
  }
  if (t === 'BUTTON' || role === 'button' || role === 'tab' || role === 'menuitem') {
    const pill = r.height <= 44 && parseFloat(cs.borderTopLeftRadius) >= r.height / 2 - 1 && r.width < 220;
    return { kind: pill && role !== 'button' && t !== 'BUTTON' ? 'chip' : 'button', sure: 0.85 };
  }
  if (t === 'A' && el.hasAttribute('href')) {
    const pill = r.height <= 44 && r.height >= 20 && parseFloat(cs.borderTopLeftRadius) >= 8 && paintsBox(cs as unknown as PaintStyle);
    return { kind: pill ? 'chip' : 'link', sure: 0.8 };
  }
  if (/^H[1-6]$/.test(t) || role === 'heading') return { kind: 'heading', sure: 0.9 };
  if (MEDIA.test(t) || role === 'img') return r.width >= 24 && r.height >= 24 ? { kind: 'media', sure: 0.9 } : null;
  if (t === 'svg' || t === 'SVG') return r.width <= 48 && r.height <= 48 ? { kind: 'icon', sure: 0.7 } : { kind: 'media', sure: 0.6 };
  if (t === 'HR') return { kind: 'divider', sure: 0.9 };
  if (/^(UL|OL)$/.test(t)) return r.height >= 40 ? { kind: 'list', sure: 0.6 } : null;
  const paints = paintsBox(cs as unknown as PaintStyle);
  // shape and place: a bar across the top that stays; a tall strip at a side
  // a wrapper that fills the window from its top-left corner is the page in all but name: styled like any part, never
  // moved, sized or hidden as one (layout.ts)
  if (r.top <= 4 && r.left <= 4 && r.width >= vw * 0.98 && r.height >= vh * 0.98 && el.parentElement === document.body && !/^(MAIN|HEADER|NAV|ASIDE|FOOTER)$/.test(t)) return paints ? { kind: 'page', sure: 0.6 } : null;
  if (paints && r.top <= 4 && r.width >= vw * 0.6 && r.height <= 200 && r.height >= 32 && (pinned || r.top + scrollY <= 4)) return { kind: 'header', sure: 0.55 };
  if (paints && r.height >= vh * 0.6 && r.width <= vw * 0.35 && r.width >= 48 && (r.left <= 4 || r.right >= vw - 4)) return { kind: 'sidebar', sure: 0.5 };
  if (paints && (cs.position === 'fixed' || (cs.position === 'absolute' && (parseInt(cs.zIndex, 10) || 0) >= 100)) && r.width < vw * 0.9) return { kind: 'raised-surface', sure: 0.5 };
  const text = ownText(el, 60);
  if (text && !el.children.length) {
    const size = parseFloat(cs.fontSize) || 14;
    const faint = alphaOf(cs.color) < 0.75 || size < 12.5;
    return { kind: faint ? 'muted-text' : 'text', sure: 0.6 };
  }
  if (/^(P|BLOCKQUOTE|LABEL|FIGCAPTION|LI|TD|TH|DT|DD)$/.test(t) && (el.textContent ?? '').trim()) return { kind: 'text', sure: 0.6 };
  if (paints && r.width >= 24 && r.height >= 16) return { kind: 'surface', sure: 0.5 };
  return null;
}

/** The nearest part around an element that has a short selector of its own (an id, a landmark, a custom element). */
function keyedAncestor(el: Element): string {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    if (n.id && isStableToken(n.id) && !perLoad(n.id) && !looksHashed(n.id)) return `#${esc(n.id)}`;
    const tag = n.tagName.toLowerCase();
    if (/^(header|nav|main|aside|footer)$/.test(tag)) return tag;
    if (tag.includes('-') && /^[a-z][a-z0-9-]*$/.test(tag)) return tag;
    const cls = [...n.classList].filter(sturdyClass);
    if (cls.length && /^(section|article|form|ul|ol|div)$/.test(tag)) {
      const s = `${tag}.${esc(cls[0])}`;
      try {
        if (document.querySelectorAll(s).length <= 3) return s;
      } catch {
        /* next */
      }
    }
  }
  return '';
}

/**
 * The selector an element's group goes by: what finds it and the others like it again, without positions or made-up
 * classes. The sturdiest way that exists is taken: a name a person wrote (an id, a class of words, a landmark), then a
 * hook the developers left for their tests, then the lasting part of a machine-made class, and only then a
 * machine-made class as it is (`fragile`: it may stop matching when the site is next built).
 */
export function groupWay(el: Element): { selector: string; fragile?: true } | null {
  const tag = el.tagName.toLowerCase();
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null;
  const made = (selector: string) => ({ selector, fragile: true as const });
  const classes = [...el.classList];
  const sturdy = classes.filter(sturdyClass);
  // (a class that passes for a name and still looks like a hash: used when there is nothing better)
  const hashed = classes.filter((c) => isStableToken(c) && !sturdyClass(c));
  if (el.id && isStableToken(el.id) && !perLoad(el.id) && !looksHashed(el.id)) return { selector: `#${esc(el.id)}` };
  if (tag.includes('-')) return { selector: sturdy.length ? `${tag}.${esc(sturdy[0])}` : tag };
  if (/^(header|nav|main|aside|footer)$/.test(tag)) {
    // (a page may have several: its own class tells them apart)
    if (sturdy.length) return { selector: `${tag}.${esc(sturdy[0])}` };
    const up = keyedAncestor(el);
    const placed = up && !/^(header|nav|main|aside|footer)$/.test(up) ? `${up} > ${tag}` : tag;
    if (!hashed.length) return { selector: placed };
    // only a machine-made class of its own: the landmark by itself when it is the only one, else what lasts of it
    if (document.getElementsByTagName(tag).length === 1) return { selector: tag };
    const lasting = hookWay(el) ?? labelWay(el) ?? classPartWay(el);
    return lasting ? { selector: lasting } : made(`${tag}.${esc(hashed[0])}`);
  }
  const role = roleOf(el);
  if (sturdy.length) return { selector: `${tag}${sturdy.slice(0, 2).map((c) => `.${esc(c)}`).join('')}` };
  const lasting = hookWay(el) ?? classPartWay(el);
  if (lasting) return { selector: lasting };
  if (el.id && isStableToken(el.id) && !perLoad(el.id)) return made(`#${esc(el.id)}`);
  if (hashed.length) return made(`${tag}${hashed.slice(0, 2).map((c) => `.${esc(c)}`).join('')}`);
  if (tag === 'input') {
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    const name = el.getAttribute('name') ?? '';
    if (name && isStableToken(name)) return { selector: `input[name="${name}"]` };
    if (/^[a-z]+$/.test(type)) return { selector: `input[type="${type}"]` };
  }
  if (role && /^[a-z]+$/.test(role)) {
    const up = keyedAncestor(el);
    return { selector: `${up ? `${up} ` : ''}${tag}[role="${role}"]` };
  }
  // nothing of its own to go by: only for tags that say what they are (a bare div or span under some part is not a group)
  if (!/^(h[1-6]|a|button|p|li|input|textarea|select|label|hr|img|video|blockquote|figcaption|td|th|dt|dd|summary)$/.test(tag)) return null;
  const up = keyedAncestor(el);
  return { selector: up ? `${up} ${tag}` : tag };
}
export const groupSelector = (el: Element): string | null => groupWay(el)?.selector ?? null;

const hexOf = (c: string): string | undefined => {
  const p = parseColor(c);
  return p && p.a > 0.5 ? toHex(p) : undefined;
};
const box = (r: DOMRect): Box => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];

/** How a container lays out what is inside it (what the layout tools need to know before they order or arrange). */
export function flowOf(cs: CSSStyleDeclaration): Flow {
  const d = cs.display;
  if (/flex/.test(d)) return /^column/.test(cs.flexDirection) ? 'column' : 'row';
  if (/grid/.test(d)) return 'grid';
  if (/^(block|flow-root|list-item)$/.test(d)) return 'block';
  if (/^inline/.test(d)) return 'inline';
  return 'other';
}

/** Which of an element's ::before / ::after draw nothing now (an ornament can use them). */
function freeSlots(el: Element): ('::before' | '::after')[] {
  if (VOID.test(el.tagName) || el instanceof SVGElement) return [];
  const out: ('::before' | '::after')[] = [];
  for (const p of ['::after', '::before'] as const) {
    const c = getComputedStyle(el, p).content;
    if (!c || c === 'none' || c === 'normal') out.push(p);
  }
  return out;
}

const KIND_WEIGHT: Record<GroupKind, number> = { page: 100, header: 30, navigation: 26, sidebar: 26, main: 24, footer: 20, search: 28, 'raised-surface': 22, card: 22, surface: 14, heading: 18, text: 14, 'muted-text': 8, link: 12, button: 16, chip: 14, input: 14, icon: 6, media: 10, list: 6, divider: 4, other: 1 };
const KIND_ORDER: GroupKind[] = ['page', 'header', 'navigation', 'sidebar', 'main', 'footer', 'raised-surface', 'surface', 'card', 'search', 'input', 'button', 'chip', 'link', 'heading', 'text', 'muted-text', 'icon', 'media', 'list', 'divider', 'other'];
/** Kinds whose first member's words may be read as a label (controls and headings; never fields or running text). */
const LABELLED = new Set<GroupKind>(['heading', 'button', 'chip', 'link', 'navigation', 'header', 'sidebar', 'footer']);

/** The page's groups now. `max`: how many are listed (the most prominent first); `near`: only groups in this window box. */
export function buildScene(opts: { max?: number; near?: Box } = {}): Scene {
  revision++;
  const vw = document.documentElement.clientWidth || innerWidth;
  const vh = innerHeight;
  const max = Math.min(120, Math.max(8, opts.max ?? 60));
  const seen = new Map<string, Seen[]>();
  const fragile = new Set<string>();
  const colours = new Map<string, number>();
  const protectedBoxes: Box[] = [];
  let walked = 0;
  const visit = (el: Element, depth: number): void => {
    if (walked >= MAX_WALK || depth > 40 || SKIP.test(el.tagName) || !isEditable(el) || el.hasAttribute('data-ww-add')) return;
    walked++;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    // far below what is shown, only the page's frame matters: the walk stays near the window
    if (r.top > vh * 3 || r.bottom < -vh) return;
    const shown = isShown(cs, r);
    if (shown) {
      // (the page itself is the target "page", never a group: a group could be sized, shifted or hidden)
      const c = el === document.body ? null : classify(el, cs, r, vw, vh);
      if (c && (!opts.near || (r.left < opts.near[0] + opts.near[2] && r.right > opts.near[0] && r.top < opts.near[1] + opts.near[3] && r.bottom > opts.near[1]))) {
        const way = groupWay(el);
        const sel = way?.selector;
        if (sel && isSafeSelector(sel)) {
          if (way.fragile) fragile.add(sel);
          const list = seen.get(sel) ?? [];
          if (list.length < 40) list.push({ el, rect: r, cs, kind: c.kind, sure: c.sure });
          seen.set(sel, list);
        }
        const inWindow = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
        if (inWindow && protectedBoxes.length < 160 && ['search', 'input', 'button', 'chip', 'link', 'heading', 'text', 'media'].includes(c.kind) && r.width * r.height < vw * vh * 0.4) protectedBoxes.push(box(r));
        if (inWindow) {
          const area = Math.min(r.width * r.height, vw * vh);
          const bg = hexOf(cs.backgroundColor);
          if (bg) colours.set(bg, (colours.get(bg) ?? 0) + area);
          const fg = c.kind === 'text' || c.kind === 'heading' || c.kind === 'link' ? hexOf(cs.color) : undefined;
          if (fg) colours.set(fg, (colours.get(fg) ?? 0) + area * 0.2);
        }
      }
    }
    // media and fields have no insides worth reading
    if (MEDIA.test(el.tagName) || el instanceof SVGElement) return;
    for (const c of el.children) visit(c, depth + 1);
  };
  if (document.body) visit(document.body, 0);

  const scored: { g: SceneGroup; score: number }[] = [];
  const firsts = new Map<SceneGroup, Element>();
  // each candidate is looked up once on the whole page: only the most prominent few hundred are (a huge page with
  // thousands of distinct selectors would otherwise take long, again after every preview)
  const weight = (ms: Seen[]): number => KIND_WEIGHT[ms[0].kind] + Math.log2(1 + (Math.min(ms[0].rect.width * ms[0].rect.height, vw * vh) * Math.min(ms.length, 12)) / 400);
  const candidates = [...seen].sort((a, b) => weight(b[1]) - weight(a[1])).slice(0, 240);
  const dropped = seen.size - candidates.length;
  for (const [selector, members] of candidates) {
    let found: NodeListOf<Element>;
    try {
      found = document.querySelectorAll(selector);
    } catch {
      continue;
    }
    const first = members[0];
    const all = { length: found.length };
    // a selector that also reaches other kinds of element is not one group (one tag only)
    let mixed = false;
    for (let i = 0; i < found.length && i < 999 && !mixed; i++) mixed = found[i].tagName !== first.el.tagName;
    if (mixed) continue;
    // nor one that reaches far more than what was seen to be alike (a style on it would land on things never looked at)
    if (members.length < 40 && all.length > members.length * 4 + 3) continue;
    // the kind most members agree on
    const votes = new Map<GroupKind, number>();
    for (const m of members) votes.set(m.kind, (votes.get(m.kind) ?? 0) + m.sure);
    let kind = [...votes].sort((a, b) => b[1] - a[1])[0][0];
    // boxes that repeat are cards
    if (kind === 'surface' && members.length >= 3) kind = 'card';
    const r = first.rect;
    const cs = first.cs;
    const tag = first.el.tagName.toLowerCase();
    const holdsMedia = kind !== 'media' && kind !== 'page' && (() => {
      const m = first.el.querySelector('img,video,picture,canvas');
      if (!m) return false;
      const b = m.getBoundingClientRect();
      return b.width * b.height >= r.width * r.height * 0.4;
    })();
    const label = LABELLED.has(kind) && !first.el.closest('input,textarea,select,[contenteditable]') ? ownText(first.el, 24) || (kind === 'heading' || kind === 'button' || kind === 'link' || kind === 'chip' ? (first.el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24) : '') : '';
    const radius = Math.round(parseFloat(cs.borderTopLeftRadius) || 0);
    const g: SceneGroup = {
      id: '',
      kind,
      tag,
      selector,
      count: all.length,
      box: box(r),
      ...(members.length > 1 ? { boxes: members.slice(0, 12).map((m) => box(m.rect)) } : {}),
      ...(hexOf(cs.backgroundColor) ? { bg: hexOf(cs.backgroundColor) } : {}),
      ...(hexOf(cs.color) && kind !== 'media' ? { color: hexOf(cs.color) } : {}),
      ...(radius ? { radius } : {}),
      ...(['heading', 'text', 'muted-text', 'link', 'button', 'chip'].includes(kind) ? { font: Math.round(parseFloat(cs.fontSize) || 0) } : {}),
      ...(label ? { label } : {}),
      ...(['search', 'input', 'button', 'chip', 'link'].includes(kind) ? { interactive: true } : {}),
      ...(cs.position === 'fixed' || cs.position === 'sticky' ? { pinned: true } : {}),
      ...(kind === 'media' || holdsMedia ? { media: true } : {}),
      ...(/^(hidden|clip|auto|scroll)$/.test(cs.overflowX) || /^(hidden|clip|auto|scroll)$/.test(cs.overflowY) ? { clips: true } : {}),
      ...(cs.position === 'static' ? { static: true } : {}),
      free: freeSlots(first.el),
      ...(fragile.has(selector) ? { fragile: true } : {}),
      ...(first.el.children.length && !['block', 'inline', 'other'].includes(flowOf(cs)) ? { flow: flowOf(cs) } : {}),
      ...(first.el.parentElement ? { inFlow: flowOf(getComputedStyle(first.el.parentElement)) } : {}),
      sure: Math.round((members.reduce((s, m) => s + m.sure, 0) / members.length) * 100) / 100,
    };
    const inWindow = r.bottom > 0 && r.top < vh;
    const area = Math.min(r.width * r.height * Math.min(members.length, 12), vw * vh);
    firsts.set(g, first.el);
    scored.push({ g, score: KIND_WEIGHT[kind] + Math.log2(1 + area / 400) + (inWindow ? 6 : 0) + Math.min(6, Math.log2(1 + all.length)) });
  }
  scored.sort((a, b) => b.score - a.score);
  const kept = scored.slice(0, max).map((s) => s.g);
  kept.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  // which listed group each group lies inside (the nearest one around its first member)
  const owner = new Map<Element, string>();
  for (const g of kept) {
    const members = seen.get(g.selector) ?? [];
    for (const m of members) if (!owner.has(m.el)) owner.set(m.el, g.selector);
  }
  for (const g of kept) {
    for (let n = firsts.get(g)?.parentElement ?? null, hops = 0; n && n !== document.body && hops < 30; n = n.parentElement, hops++) {
      const sel = owner.get(n);
      if (sel && sel !== g.selector) {
        g.within = sel;
        break;
      }
    }
  }
  const palette = [...colours].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c]) => c);
  return {
    revision,
    host: location.hostname,
    path: location.pathname.replace(/\/+$/, '') || '/',
    viewport: { w: vw, h: vh, scrollY: Math.round(scrollY), pageH: Math.round(document.documentElement.scrollHeight), dpr: devicePixelRatio || 1 },
    tone: pageTone().tone,
    palette,
    groups: kept,
    protected: protectedBoxes,
    pageFree: document.body ? freeSlots(document.body) : [],
    ...(() => {
      let tokens: Token[] = [];
      try {
        // the parts whose colours matter most: one of each kind, the page's own wrapper first
        const order: GroupKind[] = ['page', 'main', 'header', 'navigation', 'sidebar', 'surface', 'card', 'raised-surface', 'footer', 'heading', 'text', 'link', 'button', 'chip', 'muted-text', 'search'];
        const parts: { el: Element; selector: string }[] = [];
        for (const kind of order) for (const g of kept.filter((x) => x.kind === kind).slice(0, kind === 'surface' ? 3 : 1)) if (firsts.get(g)) parts.push({ el: firsts.get(g)!, selector: g.selector });
        // links in running text are seldom a group of their own (they carry no class), and their colour is what a
        // recolour most visibly misses: the variable behind the commonest link colour in the window is listed too
        const link = textLink(vh);
        if (link) parts.splice(Math.min(parts.length, 3), 0, link);
        tokens = colourTokens(palette, parts);
      } catch {
        /* a page whose styles cannot be listed has none to offer */
      }
      return tokens.length ? { tokens } : {};
    })(),
    ...(scored.length > max || dropped > 0 ? { truncated: true } : {}),
  };
}

/** The groups a window box lies on (a reviewer's region turned into things the designer can name), nearest first. */
export function groupsAt(region: Box, selectors: string[]): string[] {
  const hits: { selector: string; overlap: number }[] = [];
  for (const selector of selectors.slice(0, 200)) {
    let els: Element[];
    try {
      els = [...document.querySelectorAll(selector)].slice(0, 60);
    } catch {
      continue;
    }
    let best = 0;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const w = Math.min(r.right, region[0] + region[2]) - Math.max(r.left, region[0]);
      const h = Math.min(r.bottom, region[1] + region[3]) - Math.max(r.top, region[1]);
      // how much of the region it fills, and how much of it the region fills: a part about the region's size wins
      if (w > 0 && h > 0) best = Math.max(best, (w * h) / Math.max(1, region[2] * region[3]) * Math.min(1, (w * h) / Math.max(1, r.width * r.height)));
    }
    if (best > 0.05) hits.push({ selector, overlap: best });
  }
  return hits.sort((a, b) => b.overlap - a.overlap).slice(0, 4).map((h) => h.selector);
}
