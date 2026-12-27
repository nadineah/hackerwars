import { normalizePath } from '../shared/scope';
import type { PageContext } from '../shared/types';
import { parseColor, over, type Rgba } from '../shared/contrast';
import { decideTone, type Backdrop } from '../shared/tone';
import { hasActive } from './apply';
import { buildScene, groupWay } from './scene';
import { lastingClasses, lastingId, lastingSelector } from './sturdy';
import type { Scene } from '../engine/types';

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'IFRAME', 'TEMPLATE', 'LINK', 'META',
  'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'CANVAS', 'VIDEO', 'AUDIO', 'PATH',
]);

const MAX_CHARS = 10_000;
const MAX_DEPTH = 9;
const MAX_CHILDREN = 14;

function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\d{6,}/g, '[num]')
    .replace(/[A-Za-z0-9_\-]{28,}/g, '[token]');
}

function ownText(el: Element): string {
  let t = '';
  for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) t += n.textContent ?? '';
  t = t.replace(/\s+/g, ' ').trim();
  return t ? redact(t.slice(0, 40)) : '';
}

const CLICKABLE = 'a[href],button,summary,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="checkbox"],[role="switch"],[onclick]';

/** The element's current size, for clickable elements: lets the model keep them at least this big. */
function sizeNote(el: Element): string {
  if (!el.matches(CLICKABLE)) return '';
  const r = el.getBoundingClientRect();
  return r.width >= 1 && r.height >= 1 ? ` ${Math.round(r.width)}x${Math.round(r.height)}` : '';
}

function describe(el: Element): string {
  // (names as a design should write them: a build's hashes are left out, sturdy.ts)
  let s = el.tagName.toLowerCase() + lastingId(el) + lastingClasses(el, 3);
  const txt = ownText(el);
  if (txt) s += ` "${txt}"`;
  return s + sizeNote(el);
}

/** A short name for an element in the layout list: tag, id and up to two classes. */
function shortName(el: Element): string {
  const s = el.tagName.toLowerCase();
  return lastingId(el) ? s + lastingId(el) : s + lastingClasses(el, 2);
}

const LANDMARKS = 'header,[role="banner"],nav,[role="navigation"],main,[role="main"],aside,[role="complementary"],footer,[role="contentinfo"],[role="search"],form[role="search"],dialog[open]';
const MAX_LAYOUT_LINES = 28;
/** Text elements are content, not layout boxes, so they are never reported as repeated items. */
const TEXT_TAGS = new Set(['P', 'SPAN', 'A', 'TR', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LABEL', 'EM', 'STRONG', 'B', 'I', 'SMALL', 'BR', 'DEFS', 'IMG', 'PICTURE', 'SOURCE']);
/** Invisible layers (click ripples, fixed overlays) that are boxes on paper but nothing anyone sees. */
const isOverlay = (el: Element) => {
  const cs = getComputedStyle(el);
  return (cs.position === 'absolute' || cs.position === 'fixed') && (cs.pointerEvents === 'none' || Number(cs.opacity) === 0);
};

/**
 * Where the big areas of the page are and how large (sizes and positions only, no content): the landmarks, the
 * largest blocks of the first screen, and repeated items such as cards or rows. Lets the model plan shapes and
 * placements for the real layout.
 */
/** Photos, video and pictures in an area (visible ones, at least 40px), so the model knows where the page is already busy. */
function mediaNote(el: Element): string {
  let imgs = 0;
  let videos = 0;
  const found = el.querySelectorAll('img,video,canvas,picture');
  for (let i = 0; i < found.length && i < 400; i++) {
    const m = found[i];
    if (m.tagName === 'PICTURE') continue; // its img is counted
    const r = m.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) continue;
    if (m.tagName === 'IMG') imgs++;
    else videos++;
  }
  if (/url\(/.test(getComputedStyle(el).backgroundImage)) imgs++;
  const parts = [imgs ? `${imgs >= 400 ? 'many' : imgs} image${imgs === 1 ? '' : 's'}` : '', videos ? `${videos} video${videos === 1 ? '' : 's'}` : ''].filter(Boolean);
  return parts.length ? ` (${parts.join(', ')})` : '';
}

/** For one repeated item: whether it carries a picture (a card with a thumbnail, a tile with a photo). */
function itemMediaNote(el: Element): string {
  const m = Array.from(el.querySelectorAll('img,video')).find((x) => { const r = x.getBoundingClientRect(); return r.width >= 40 && r.height >= 40; });
  if (m) return m.tagName === 'VIDEO' ? ' (each has a video)' : ' (each has an image)';
  return /url\(/.test(getComputedStyle(el).backgroundImage) ? ' (each has a background image)' : '';
}

const hex = (css: string): string => {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?/.exec(css);
  if (!m) return css.slice(0, 30);
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  if (a === 0) return 'none';
  const h = '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('');
  return a < 1 ? `${h} at ${Math.round(a * 100)}%` : h;
};

/** One line with an element's own colours and font. */
function styleLine(label: string, el: Element): string {
  const cs = getComputedStyle(el);
  const font = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim().slice(0, 30);
  let bg = hex(cs.backgroundColor);
  if (bg === 'none') {
    // see-through: report what actually shows behind it (the nearest ancestor with a solid colour or a picture)
    bg = 'see-through, on #ffffff (page default)';
    for (let n = el.parentElement; n; n = n.parentElement) {
      const ncs = getComputedStyle(n);
      if (/url\(|gradient\(/.test(ncs.backgroundImage)) {
        bg = 'see-through, on a picture or gradient';
        break;
      }
      const nb = hex(ncs.backgroundColor);
      if (nb !== 'none' && !nb.includes(' at ')) {
        bg = `see-through, on ${nb}`;
        break;
      }
    }
  }
  const border = parseFloat(cs.borderTopWidth) >= 0.5 && cs.borderTopStyle !== 'none' ? `; border ${hex(cs.borderTopColor)}` : '';
  const radius = parseFloat(cs.borderTopLeftRadius) >= 1 ? `; radius ${Math.round(parseFloat(cs.borderTopLeftRadius))}px` : '';
  return `${label}: background ${bg}; text ${hex(cs.color)}; font ${font} ${Math.round(parseFloat(cs.fontSize))}px/${cs.fontWeight}${border}${radius}`;
}

/**
 * The site's own colours and fonts in its main areas (header, navigation, content, cards, buttons, links, headings),
 * so the model can keep text readable and decide what to match or change. Only for the original site: with a design
 * applied these would describe the design.
 */
export function styleSummary(cards: Element[] = []): string {
  if (hasActive() || !document.body) return '';
  const firstVisible = (sel: string, within: ParentNode = document) => Array.from(within.querySelectorAll(sel)).find((el) => {
    if (el.closest('[data-ww],[data-whimsyweb]')) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 8 && r.height >= 8 && getComputedStyle(el).visibility !== 'hidden';
  });
  const main = firstVisible('main,[role="main"]') ?? document.body;
  const picks: [string, Element | undefined][] = [
    ['header', firstVisible('header,[role="banner"]')],
    ['navigation', firstVisible('nav,[role="navigation"]')],
    ['main content', main],
    ['sidebar', firstVisible('aside,[role="complementary"]')],
    ['footer', firstVisible('footer,[role="contentinfo"]')],
    ['repeated item', cards[0]],
    ['heading h1', firstVisible('h1')],
    ['heading h2', firstVisible('h2')],
    ['link', firstVisible('a[href]', main)],
    ['button', firstVisible('button,[role="button"]:not(input),input[type="submit"]')],
    ['text input', firstVisible('input[type="text"],input[type="search"],input:not([type]),textarea')],
  ];
  const out: string[] = [];
  const seen = new Set<Element>();
  for (const [label, el] of picks) {
    if (!el || seen.has(el)) continue;
    seen.add(el);
    out.push(styleLine(`${label} ${shortName(el)}`, el));
  }
  return out.length ? `Original colours and fonts:\n${out.join('\n')}` : '';
}

/**
 * The site's own colour variables that its main parts are coloured through (tokens.ts), with what each colours. A
 * design that sets them recolours every part that uses them at once, also on pages and in parts the model never saw.
 */
export function colourVariables(scene: Scene): string {
  const tokens = scene.tokens ?? [];
  // the ones a part is seen to be coloured through, then a few more that hold a main colour under a telling name
  const used = tokens.filter((t) => t.on?.length);
  const named = tokens.filter((t) => !t.on?.length).slice(0, 6);
  const lines = [...used, ...named].map((t) => `${t.name}: ${t.value}${t.use && t.on?.length ? ` (${t.use} of ${t.on.slice(0, 3).join(', ')})` : ''}${t.fragile ? ' (machine-made name: may change)' : ''}`);
  return lines.length ? `The site's own colour variables (each colours every part that uses it, on every page):\n${lines.join('\n')}` : '';
}

/**
 * The parts of the page as it shows now, as groups of alike elements (the engine's scene: scene.ts): what each is,
 * how many, the selector that finds them all (sturdy names first: sturdy.ts), its colours, and a few of its words.
 * What is in the window comes first; the outline below has the rest of the structure.
 */
export function partsSummary(scene: Scene, repeated: Element[] = []): string {
  // Kept short: the parts a design is made of, not every piece of text. Of text and links, groups of alike elements
  // (two or more) and the first few single ones; nothing the site hides from view (screen-reader text), and not one
  // line per row of a table or list (a selector under one row's own id).
  const WORDS = new Set(['text', 'muted-text', 'link', 'heading']);
  // (a selector that still carries a build's hash is written by the part of it that lasts, when it finds the same elements)
  const written = (selector: string): string => {
    const lasting = lastingSelector(selector);
    if (lasting === selector) return selector;
    try {
      return document.querySelectorAll(lasting).length === document.querySelectorAll(selector).length ? lasting : selector;
    } catch {
      return selector;
    }
  };
  const singles = new Map<string, number>();
  const groups = scene.groups.filter((g) => {
    if (/sr-only|visually-?hidden/i.test(g.selector)) return false;
    if (!WORDS.has(g.kind)) return true;
    if (/^#[\w-]*\d[\w-]* /.test(g.selector)) return false;
    if (g.count >= 2) return true;
    const n = (singles.get(g.kind) ?? 0) + 1;
    singles.set(g.kind, n);
    return n <= 3;
  });
  const lines = groups.slice(0, 60).map((g) => {
    const notes = [g.interactive && 'clickable', g.pinned && 'stays in the window', g.media && 'holds photos or video', g.fragile && written(g.selector) === g.selector && 'machine-made name: may change'].filter(Boolean).join('; ');
    return `${g.kind}${g.count > 1 ? ` ×${g.count}` : ''}: ${written(g.selector)}${g.bg ? ` | background ${g.bg}` : ''}${g.color ? ` | text ${g.color}` : ''}${g.label ? ` | "${g.label.replace(/["\n]/g, ' ').slice(0, 30)}"` : ''}${notes ? ` (${notes})` : ''}`;
  });
  // the items a page repeats (a result, a row, a tile) often paint nothing themselves, so the scene has no group for
  // them: they are listed too, since a design gives them their backing
  const listed = scene.groups.map((g) => g.selector);
  for (const el of repeated) {
    const way = groupWay(el);
    if (!way) continue;
    let count = 0;
    let known = false;
    try {
      count = document.querySelectorAll(way.selector).length;
      known = listed.some((sel) => el.matches(sel));
    } catch {
      continue;
    }
    if (known || count < 2) continue;
    listed.push(way.selector);
    lines.push(`repeated item ×${count}: ${written(way.selector)} | see-through${itemMediaNote(el)}${way.fragile ? ' (machine-made name: may change)' : ''}`);
  }
  return lines.length ? `The page's parts now (what, how many, the selector that finds them all, colours, a few words)${scene.truncated ? '; there are more than listed' : ''}:\n${lines.join('\n')}` : '';
}

/** The scene, or null on a page that cannot be read that way. */
function sceneNow(): Scene | null {
  if (!document.body) return null;
  try {
    return buildScene({ max: 80 });
  } catch {
    return null;
  }
}

export function layoutSummary(chosenOut?: Element[]): string {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const sx = window.scrollX;
  const sy = window.scrollY;
  const pageH = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0);
  const box = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + sx), y: Math.round(r.top + sy), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const visible = (el: Element) => {
    const b = box(el);
    if (b.w < 40 || b.h < 16) return null;
    const cs = getComputedStyle(el);
    return cs.display === 'none' || cs.visibility === 'hidden' ? null : b;
  };
  const lines: string[] = [];
  const seen = new Set<Element>();
  const add = (el: Element, extra = '') => {
    if (seen.has(el) || lines.length >= MAX_LAYOUT_LINES || !isRelevant(el)) return;
    const b = visible(el);
    if (!b) return;
    seen.add(el);
    lines.push(`${shortName(el)} ${b.w}x${b.h} at ${b.x},${b.y}${extra}${mediaNote(el)}`);
  };

  // landmarks, outermost first (a header inside an article is skipped when its article is already listed)
  const marks = Array.from(document.querySelectorAll(LANDMARKS)).filter((el) => !el.parentElement?.closest(LANDMARKS) || el.matches('main,[role="main"]'));
  marks.slice(0, 12).forEach((el) => add(el));

  // the biggest blocks that start on the first screen (hero areas, banners, feeds), largest first
  const big: { el: Element; area: number }[] = [];
  const all = document.body ? document.body.querySelectorAll('*') : [];
  const limit = Math.min(all.length, 4000);
  for (let i = 0; i < limit; i++) {
    const el = all[i];
    if (SKIP_TAGS.has(el.tagName.toUpperCase()) || el.closest('svg,[data-ww],[data-whimsyweb]')) continue;
    const r = el.getBoundingClientRect();
    if (r.top + sy > vh * 1.2 || r.width < vw * 0.4 || r.height < 120 || r.height > pageH * 0.9) continue;
    if (isOverlay(el)) continue;
    big.push({ el, area: r.width * r.height });
  }
  big.sort((a, b) => b.area - a.area);
  let picked = 0;
  for (const { el } of big) {
    if (picked >= 6) break;
    // skip a block that only wraps one already listed at the same size
    const b = box(el);
    const sameBox = (o: Element) => {
      if (!(o.contains(el) || el.contains(o))) return false;
      const ob = box(o);
      return Math.min(ob.w * ob.h, b.w * b.h) / Math.max(ob.w * ob.h, b.w * b.h) > 0.6;
    };
    if ([...seen].some(sameBox)) continue;
    const before = lines.length;
    add(el);
    if (lines.length > before) picked++;
  }

  // repeated items (cards, rows, tiles): siblings with the same tag and classes
  const groups = new Map<string, { first: Element; count: number }>();
  for (let i = 0; i < limit; i++) {
    const el = all[i];
    const parent = el.parentElement;
    if (!parent || SKIP_TAGS.has(el.tagName.toUpperCase()) || TEXT_TAGS.has(el.tagName.toUpperCase()) || el.closest('svg')) continue;
    const key = `${shortName(parent)}>${el.tagName}.${Array.from(el.classList).slice(0, 2).join('.')}`;
    const g = groups.get(key);
    if (g) g.count++;
    else groups.set(key, { first: el, count: 1 });
  }
  const repeated = [...groups.values()]
    .filter((g) => g.count >= 4)
    .map((g) => ({ ...g, b: visible(g.first) }))
    .filter((g) => g.b && g.b.w >= 80 && g.b.h >= 40 && g.b.w * g.b.h < vw * vh * 0.4 && !isOverlay(g.first))
    .sort((a, b) => b.count * b.b!.w * b.b!.h - a.count * a.b!.w * a.b!.h);
  const chosen: Element[] = [];
  for (const g of repeated) {
    if (lines.length >= MAX_LAYOUT_LINES || chosen.length >= 5) break;
    if (chosen.some((c) => c.contains(g.first) || g.first.contains(c))) continue;
    chosen.push(g.first);
    const label = g.first.tagName.toLowerCase() + lastingClasses(g.first, 2);
    lines.push(`${label} ×${g.count}, each about ${g.b!.w}x${g.b!.h}${itemMediaNote(g.first)}`);
  }
  chosenOut?.push(...chosen);

  // bars that stay in place while the page scrolls (a header, a filter bar under it): what is placed under one is
  // hidden by it, and what is placed inside one makes it taller, so a new element's place is chosen knowing them
  // (2026-12-24: pictures put first in YouTube's feed lay under its chip bar, and nothing had said the bar was there)
  const bars: Element[] = [];
  const barLines: string[] = [];
  for (let i = 0; i < limit && barLines.length < 4; i++) {
    const el = all[i];
    if (SKIP_TAGS.has(el.tagName.toUpperCase()) || el.closest('svg,[data-ww],[data-whimsyweb]')) continue;
    if (bars.some((b) => b.contains(el))) continue;
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.3 || r.height < 24 || r.height > vh * 0.3 || r.bottom <= 0 || r.top >= vh) continue;
    const cs = getComputedStyle(el);
    if ((cs.position !== 'fixed' && cs.position !== 'sticky') || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    bars.push(el);
    barLines.push(`${shortName(el)} ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)} of the window`);
  }
  const barNote = barLines.length ? `\nBars that stay in place while the page scrolls (what is placed under one is hidden by it; what is placed inside one is laid beside its parts, not added to its height): ${barLines.join('; ')}` : '';

  return `Layout (CSS pixels; x,y from the top-left of the page): window ${vw}x${vh}, page height ${pageH}\n${lines.join('\n')}${barNote}`;
}

function isRelevant(el: Element): boolean {
  if (SKIP_TAGS.has(el.tagName.toUpperCase())) return false;
  if (el.hasAttribute('data-ww') || el.hasAttribute('data-whimsyweb')) return false; // our own elements
  if (el.getAttribute('aria-hidden') === 'true') return false;
  return true;
}

/** What is behind an element: the first solid colour up its ancestors, or 'picture' when an image or gradient is. */
function backdropOf(el: Element, page: Rgba): Backdrop {
  const layers: Rgba[] = [];
  for (let n: Element | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return 'picture';
    const c = parseColor(cs.backgroundColor);
    if (c && c.a > 0) {
      layers.push(c);
      if (c.a >= 0.99) break;
    }
  }
  let out = page;
  for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i], out);
  return out;
}

/** Light or dark where people read: up to 60 pieces of text in the main content area, else the page background. */
/**
 * Two things about a page that a script cannot see from its elements, said in a line each when they hold (2026-12-26,
 * Google Docs: three scripts in a row listened for keys on the document, where none arrive, and a word counter
 * counted keys because the words are not in the page):
 * - typing goes to an inner frame of the same site (an editor that takes its keys there);
 * - most of what the window shows is drawn on a canvas, so its words are not in the page as text.
 */
function behindTheElements(): string[] {
  const lines: string[] = [];
  for (const frame of Array.from(document.querySelectorAll('iframe')).slice(0, 40)) {
    let inside: Document | null = null;
    try {
      inside = frame.contentDocument;
    } catch {
      continue; // (another site's frame)
    }
    if (!inside?.body || !(document.activeElement === frame || inside.querySelector('[contenteditable="true"], [contenteditable=""], textarea'))) continue;
    lines.push(`typing: goes to an inner frame of this site, ${shortName(frame)} (keys pressed there are not heard on this page's document; a script reaches the frame through its contentDocument)`);
    break;
  }
  let drawn = 0;
  for (const c of Array.from(document.querySelectorAll('canvas')).slice(0, 60)) {
    const r = c.getBoundingClientRect();
    drawn += Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
  }
  if (drawn > innerWidth * innerHeight * 0.25) lines.push('content: most of it is drawn on a canvas, so its words are not in the page as text (a script cannot read or count them from the elements)');
  return lines;
}

function toneLine(): string {
  const t = pageTone();
  return `${hasActive() ? 'tone with the current design' : 'site tone'}: ${t.tone} (${t.basis})`;
}

export function pageTone(): { tone: 'light' | 'dark'; basis: string } {
  const pageBg = (() => {
    for (const el of [document.body, document.documentElement]) {
      const c = el ? parseColor(getComputedStyle(el).backgroundColor) : null;
      if (c && c.a > 0.5) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  })();
  const main = document.querySelector('main,[role="main"]') ?? document.body;
  const samples: Backdrop[] = [];
  if (main) {
    const tw = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t && samples.length < 60; t = tw.nextNode()) {
      const p = t.parentElement;
      if (!p || !(t.textContent ?? '').trim() || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName)) continue;
      const r = p.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      samples.push(backdropOf(p, pageBg));
    }
  }
  return decideTone(samples, pageBg);
}

/**
 * Builds a compact outline of the page (tags, ids, classes, short text) for the
 * model. Never includes form values, attributes like href/src, or scripts.
 */
export function extractPageContext(): PageContext {
  const lines: string[] = [];
  let chars = 0;

  const walk = (el: Element, depth: number) => {
    if (chars > MAX_CHARS || depth > MAX_DEPTH) return;
    const line = '  '.repeat(depth) + describe(el);
    lines.push(line);
    chars += line.length + 1;
    // (what the site keeps out of the page altogether, such as another view's skeleton, is not part of what is seen:
    // listing it used the outline up before the real content was reached)
    const kids = Array.from(el.children).filter((k) => isRelevant(k) && getComputedStyle(k).display !== 'none');
    // Prefer visible-ish children; keep order but cap breadth.
    for (const kid of kids.slice(0, MAX_CHILDREN)) walk(kid, depth + 1);
    if (kids.length > MAX_CHILDREN) {
      const more = '  '.repeat(depth + 1) + `… ${kids.length - MAX_CHILDREN} more siblings`;
      lines.push(more);
      chars += more.length + 1;
    }
  };

  if (document.body) walk(document.body, 0);

  // With a design applied, computed colors describe the redesign, not the site. Omit them then
  // (this also keeps the cached page context stable between turns).
  const cs = document.body && !hasActive() ? getComputedStyle(document.body) : null;
  const header = [
    `host: ${location.hostname}`,
    `path: ${normalizePath(location.pathname)}`,
    `title: ${redact(document.title).slice(0, 120)}`,
    cs ? `body: background=${cs.backgroundColor}; color=${cs.color}; font=${cs.fontFamily.slice(0, 80)}` : '',
    toneLine(),
    ...behindTheElements(),
  ]
    .filter(Boolean)
    .join('\n');

  const cards: Element[] = [];
  const layout = layoutSummary(cards);
  const styles = styleSummary(cards);
  const scene = sceneNow();
  const variables = scene ? colourVariables(scene) : '';
  const parts = scene ? partsSummary(scene, cards) : '';
  return {
    host: location.hostname,
    path: normalizePath(location.pathname),
    url: location.origin + location.pathname,
    title: document.title,
    context: `${header}\n\n${layout}${styles ? `\n\n${styles}` : ''}${variables ? `\n\n${variables}` : ''}${parts ? `\n\n${parts}` : ''}\n\nDOM outline:\n${lines.join('\n')}`,
  };
}
