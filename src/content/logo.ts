import { luminance, parseColor } from '../shared/contrast';

/**
 * The site's logo against what is behind it, with no AI. A design that darkens (or lightens) the top of the page can
 * leave the logo unreadable, and the text checks do not look at pictures. Looked at: pictures (<img>) and drawings
 * (inline <svg> with colours of their own) near the top of the page that the site marks as its logo.
 *
 * What can be put right without changing the design is put right here (fixLogos): the dark letters of a drawn logo
 * are made light on a dark bar (its coloured mark stays), and a picture in one colour is turned over (dark to light).
 * Nothing gets a card behind it: asked to fix a lost logo, a model puts a pale box on a dark bar, or turns the whole
 * logo white (owner, 2026-12-18). Only what cannot be put right this way (a picture in several colours) is reported.
 */
export interface LogoFault {
  /** A selector for the logo (as good as the page gives). */
  target: string;
  details: string;
  suggestion: string;
}
export interface LogoCheck {
  checked: number;
  faults: LogoFault[];
  /** What could not be looked at, in words. */
  untested: string[];
}

const NAMED = /logo|wordmark|brand/i;
const SAFE = /^[\w-]{1,40}$/;
const STYLE_ID = 'ww-logo-style';
/** On a part of a logo this page's design left unreadable: how it was put right (invert: a picture; light, dark: a drawn shape). */
const ATTR = 'data-ww-logo';
const SHAPES = 'path,rect,circle,ellipse,polygon,text';

const pageLuminance = (): number => {
  for (const el of [document.body, document.documentElement]) {
    const c = el ? parseColor(getComputedStyle(el).backgroundColor) : null;
    if (c && c.a > 0.5) return luminance(c);
  }
  return 1;
};

/** The luminance of the nearest colour painted under an element. */
function groundOf(el: Element): number {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const c = parseColor(getComputedStyle(n).backgroundColor);
    if (c && c.a > 0.5) return luminance(c);
  }
  return pageLuminance();
}

/** As it is shown: a filter on the logo or around it changes what is seen. */
function filtered(el: Element, mean: number): number {
  for (let n: Element | null = el, depth = 0; n && depth < 3; n = n.parentElement, depth++) {
    const filter = getComputedStyle(n).filter;
    if (!filter || filter === 'none') continue;
    if (/brightness\(0(\.0+)?%?\)/.test(filter)) mean = 0;
    const up = /brightness\(([\d.]+)(%?)\)/.exec(filter);
    if (up && Number(up[1]) > 0) mean = Math.min(1, mean * (up[2] ? Number(up[1]) / 100 : Number(up[1])));
    if (/invert\((1|100%|0\.[5-9]\d*|[5-9]\d%)\)/.test(filter)) mean = 1 - mean;
  }
  return mean;
}

const ratio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const nameOf = (el: Element): string => {
  const cls = Array.from(el.classList).filter((c) => SAFE.test(c));
  return `${el.tagName.toLowerCase()}${el.id && SAFE.test(el.id) ? `#${el.id}` : cls.length ? `.${cls[0]}` : ''}`;
};
/** A logo the site does not name: what the header's link to the home page shows (wider than an icon). */
function homeLogo(el: Element, r: DOMRect): boolean {
  const a = el.closest('a');
  if (!a || r.width < 36 || !a.closest('header,[role="banner"],nav')) return false;
  const href = a.getAttribute('href') ?? '';
  return href === '/' || href === `${location.origin}/` || href === location.origin;
}
const inTopBar = (r: DOMRect): boolean => r.width >= 12 && r.height >= 8 && r.top <= 220 && r.bottom >= 0 && r.width * r.height <= 80_000;
/** A grey, black or white: no colour of its own to keep. */
const neutral = (c: { r: number; g: number; b: number }): boolean => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) <= 40;
const fault = (target: string, what: string, mean: number, ground: number, contrast: number): LogoFault => ({
  target,
  details: `the site's logo is a ${mean < 0.4 ? 'dark' : 'light'} ${what} on a ${ground < 0.4 ? 'dark' : 'light'} ground (about ${contrast.toFixed(1)}:1): it can hardly be seen`,
  suggestion:
    ground < 0.4
      ? 'lighten the logo itself (a filter on it: brightness or invert) and leave everything else as it is; only if it has several colours that must stay, give it a small backing in a tone close to the bar it sits on, shaped to the logo. Never a pale card on a dark bar'
      : 'darken the logo itself (a filter on it), or give what is behind it a darker tone',
});

/** The site's logo pictures near the top of the page (at most three). */
function logoImages(): HTMLImageElement[] {
  const out: HTMLImageElement[] = [];
  for (const img of Array.from(document.querySelectorAll('img'))) {
    if (out.length >= 3) break;
    const hint = `${img.alt} ${img.className} ${img.id} ${img.getAttribute('src') ?? ''} ${img.closest('a')?.className ?? ''}`;
    const r = img.getBoundingClientRect();
    if ((!NAMED.test(hint) && !homeLogo(img, r)) || img.hasAttribute('data-ww-add')) continue;
    if (!inTopBar(r) || !img.complete || !img.naturalWidth) continue;
    out.push(img);
  }
  return out;
}

/** The site's drawn logos near the top of the page (at most three), each with the element that names it. */
function logoDrawings(): SVGSVGElement[] {
  const out: SVGSVGElement[] = [];
  for (const svg of Array.from(document.querySelectorAll('svg'))) {
    if (out.length >= 3) break;
    const holder = svg.closest('a,[id],[class]');
    const hint = `${svg.getAttribute('class') ?? ''} ${svg.id} ${svg.getAttribute('aria-label') ?? ''} ${holder?.id ?? ''} ${holder?.getAttribute('class') ?? ''} ${svg.closest('a')?.getAttribute('aria-label') ?? ''} ${svg.closest('a')?.id ?? ''}`;
    const r = svg.getBoundingClientRect();
    if ((!NAMED.test(hint) && !homeLogo(svg, r)) || svg.closest('[data-ww-add]')) continue;
    if (!inTopBar(r)) continue;
    out.push(svg);
  }
  return out;
}

/** A picture's file as it is: how light it is on the whole, and whether it is all one grey, black or white. Null when it cannot be read. */
function pixelsOf(img: HTMLImageElement): { mean: number; plain: boolean } | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 24, 24);
    const px = ctx.getImageData(0, 0, 24, 24).data;
    let lum = 0;
    let n = 0;
    let grey = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      const c = { r: px[i], g: px[i + 1], b: px[i + 2], a: 1 };
      lum += luminance(c);
      n++;
      if (neutral(c)) grey++;
    }
    return n ? { mean: lum / n, plain: grey >= n * 0.9 } : { mean: NaN, plain: false };
  } catch {
    return null; // a picture from elsewhere cannot be read
  }
}

/** Takes away what fixLogos did (the design went, or is about to be looked at afresh). */
export function clearLogos(): void {
  for (const el of document.querySelectorAll(`[${ATTR}]`)) el.removeAttribute(ATTR);
  document.getElementById(STYLE_ID)?.remove();
}

/**
 * Puts right the logos a design left unreadable, where that can be done without a backing: a drawn logo's grey or
 * black shapes that are lost on a dark bar are made light (and light ones on a light bar dark; its coloured mark is
 * not touched), and a picture that is all one grey, black or white is turned over. Decided afresh each time.
 */
export function fixLogos(): void {
  clearLogos();
  let any = false;
  for (const img of logoImages()) {
    const px = pixelsOf(img);
    if (!px || Number.isNaN(px.mean) || !px.plain) continue;
    if (ratio(filtered(img, px.mean), groundOf(img)) >= 2) continue;
    img.setAttribute(ATTR, 'invert');
    any = true;
  }
  for (const svg of logoDrawings()) {
    const ground = groundOf(svg);
    for (const shape of Array.from(svg.querySelectorAll(SHAPES)).slice(0, 80)) {
      const c = parseColor(getComputedStyle(shape).fill);
      if (!c || c.a <= 0.5 || !neutral(c) || ratio(filtered(svg, luminance(c)), ground) >= 1.6) continue;
      shape.setAttribute(ATTR, ground < 0.4 ? 'light' : 'dark');
      any = true;
    }
  }
  if (!any) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.setAttribute('data-ww', '');
  st.textContent = `img[${ATTR}="invert"]{filter:invert(1) hue-rotate(180deg)!important}svg [${ATTR}="light"]{fill:#f2f2f2!important}svg [${ATTR}="dark"]{fill:#1c1c1c!important}`;
  (document.head ?? document.documentElement).appendChild(st);
}

let soon: ReturnType<typeof setTimeout> | undefined;
/** After a design is applied or changed: once the page has drawn it. */
export function fixLogosSoon(): void {
  clearTimeout(soon);
  soon = setTimeout(() => {
    try {
      fixLogos();
    } catch {
      /* a page whose logo cannot be looked at keeps it as it is */
    }
  }, 400);
}

/** The logos as they show now (after fixLogos), each against what is behind it. */
export function checkLogo(): LogoCheck {
  const out: LogoCheck = { checked: 0, faults: [], untested: [] };
  for (const img of logoImages()) {
    const ground = groundOf(img);
    const px = pixelsOf(img);
    if (!px) {
      out.untested.push('the site logo against what is behind it (a picture from another address: look at it)');
      continue;
    }
    if (Number.isNaN(px.mean)) continue;
    out.checked++;
    const mean = filtered(img, px.mean);
    const contrast = ratio(mean, ground);
    if (contrast < 2) out.faults.push(fault(nameOf(img), 'picture', mean, ground, contrast));
  }
  // a drawn logo: the shapes that carry a colour of their own (one that follows the text colour is the text checks')
  for (const svg of logoDrawings()) {
    const ground = groundOf(svg);
    const lums: number[] = [];
    for (const shape of Array.from(svg.querySelectorAll(SHAPES)).slice(0, 80)) {
      const c = parseColor(getComputedStyle(shape).fill);
      if (c && c.a > 0.5) lums.push(filtered(svg, luminance(c)));
    }
    if (!lums.length) continue;
    out.checked++;
    // (a mark in the brand's colour with its name in dark letters: the letters are the part that is lost)
    const lost = lums.filter((l) => ratio(l, ground) < 1.6);
    if (lost.length >= 2 && lost.length >= lums.length * 0.3) {
      const mean = lost.reduce((a, b) => a + b, 0) / lost.length;
      out.faults.push(fault(nameOf(svg.closest('a') ?? svg), 'drawing (or the letters in it)', mean, ground, ratio(mean, ground)));
    }
  }
  return out;
}
