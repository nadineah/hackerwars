import { luminance, parseColor, type Rgba } from '../shared/contrast';
import { evenGradient } from './contrast';
import { lastingClasses, lastingId } from './sturdy';

/**
 * Words lying straight on a busy picture, with no AI. A design that puts a scene behind the page (fish, trees, a
 * skyline) and leaves the page's own boxes see-through has its creatures swimming through the article: nothing is
 * broken and the readability check cannot judge it (a picture is behind the text), yet the page is hard to read
 * there. Here the words in the window are asked what is behind them; those with no backing of their own before a
 * picture are counted, and the picture is looked at (drawn small, off the page) to tell a busy scene from a quiet
 * texture, which words sit on happily.
 */

const MAX_TEXTS = 260;
/** A backing this solid hides enough of a picture for words to be read on it. */
const BACKED = 0.5;
/** Between the darker and the lighter parts of a picture drawn small: a quiet texture stays under this. */
const BUSY_RATIO = 1.9;

interface Holder {
  el: Element;
  url: string;
  /** What shows through the picture's see-through parts. */
  ground: Rgba;
  texts: Element[];
}

const urlOf = (image: string): string => /url\(\s*(["']?)(.*?)\1\s*\)/.exec(image)?.[2] ?? '';

/** What a text element has behind it: 'backed' (a colour of its own before any picture), or the element holding the picture. */
function behind(el: Element): { holder: Element; url: string } | 'backed' {
  let cover = 0;
  for (let n: Element | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.backdropFilter && cs.backdropFilter !== 'none') return 'backed';
    const image = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : '';
    // an element's picture lies over its own colour: the picture is met first
    const flat = image ? evenGradient(image) : null;
    // (a gradient that runs from light to dark is no picture to look at here, and no backing either)
    const url = image && !flat ? urlOf(image) : '';
    if (url) return { holder: n, url };
    const colour = parseColor(cs.backgroundColor);
    for (const c of [flat, colour]) if (c) cover = cover + c.a * (1 - cover);
    if (cover >= BACKED) return 'backed';
  }
  return 'backed'; // nothing but the browser's own page colour behind it
}

/** Is this picture busy when seen from a distance (drawn 48 pixels wide over what shows through it)? */
async function busy(url: string, ground: Rgba): Promise<boolean> {
  const img = new Image();
  const loaded = new Promise<boolean>((resolve) => {
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    setTimeout(() => resolve(false), 1500);
  });
  img.src = url;
  if (!(await loaded) || !img.naturalWidth) return false;
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.fillStyle = `rgb(${Math.round(ground.r)}, ${Math.round(ground.g)}, ${Math.round(ground.b)})`;
  ctx.fillRect(0, 0, size, size);
  let px: Uint8ClampedArray;
  try {
    ctx.drawImage(img, 0, 0, size, size);
    px = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return false; // a picture from another address cannot be looked at
  }
  const lums: number[] = [];
  for (let i = 0; i < px.length; i += 4) lums.push(luminance({ r: px[i], g: px[i + 1], b: px[i + 2], a: 1 }));
  lums.sort((a, b) => a - b);
  const dark = lums[Math.floor(lums.length * 0.1)];
  const light = lums[Math.floor(lums.length * 0.9)];
  return (light + 0.05) / (dark + 0.05) >= BUSY_RATIO;
}

/** The part of the page a text belongs to, by a name a design can write: the nearest part with an id or a telling tag. */
function partOf(el: Element): string {
  for (let n: Element | null = el, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
    const id = lastingId(n);
    if (id) return `${n.tagName.toLowerCase()}${id}`;
    if (/^(MAIN|NAV|HEADER|FOOTER|ASIDE|ARTICLE|SECTION|TABLE|UL|OL)$/.test(n.tagName) || n.tagName.includes('-')) return `${n.tagName.toLowerCase()}${lastingClasses(n, 1)}`;
  }
  return `${el.tagName.toLowerCase()}${lastingClasses(el, 1)}`;
}

/** A line for the page's checks when words lie straight on a busy picture, or '' (none, few, or a quiet texture). */
export async function wordsOnPictures(): Promise<string> {
  if (!document.body) return '';
  const holders = new Map<Element, Holder>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  let looked = 0;
  for (let t = walker.nextNode(); t && looked < MAX_TEXTS; t = walker.nextNode()) {
    const el = t.parentElement;
    if (!el || seen.has(el) || (t.textContent ?? '').trim().length < 3 || el.closest('[data-ww],[data-ww-add],script,style,noscript')) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    if (el.checkVisibility?.() === false) continue;
    looked++;
    const b = behind(el);
    if (b === 'backed') continue;
    const have = holders.get(b.holder);
    if (have) have.texts.push(el);
    else {
      const own = parseColor(getComputedStyle(b.holder).backgroundColor);
      holders.set(b.holder, { el: b.holder, url: b.url, ground: own && own.a > 0.5 ? own : { r: 255, g: 255, b: 255, a: 1 }, texts: [el] });
    }
  }
  const bare: Element[] = [];
  for (const h of [...holders.values()].sort((a, b) => b.texts.length - a.texts.length).slice(0, 3)) {
    if (h.texts.length >= 4 && (await busy(h.url, h.ground))) bare.push(...h.texts);
  }
  if (bare.length < 6) return '';
  const parts = new Map<string, number>();
  for (const el of bare) parts.set(partOf(el), (parts.get(partOf(el)) ?? 0) + 1);
  const named = [...parts].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, n]) => `${name} (${n})`);
  return `Words straight on a busy picture, with nothing behind them: ${bare.length} texts in the window, most in ${named.join(', ')}. The picture's shapes run through the words there. Give those blocks a see-through backing just around the text (the picture's own main colour at about 0.75), so the picture shows around the words and not through them.`;
}
