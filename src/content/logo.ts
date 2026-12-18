import { luminance, parseColor } from '../shared/contrast';

/**
 * The site's logo against what is behind it, with no AI. A design that darkens (or lightens) the top of the page can
 * leave the logo unreadable, and the text checks do not look at pictures. Looked at: pictures (<img>) and drawings
 * (inline <svg> with colours of their own) near the top of the page that the site marks as its logo.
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
const inTopBar = (r: DOMRect): boolean => r.width >= 12 && r.height >= 8 && r.top <= 220 && r.bottom >= 0 && r.width * r.height <= 80_000;
const fault = (target: string, what: string, mean: number, ground: number, contrast: number): LogoFault => ({
  target,
  details: `the site's logo is a ${mean < 0.4 ? 'dark' : 'light'} ${what} on a ${ground < 0.4 ? 'dark' : 'light'} ground (about ${contrast.toFixed(1)}:1): it can hardly be seen`,
  suggestion: ground < 0.4 ? 'give the logo a light backing (a style on it or its link: a light background-color, a little border-radius) and leave the logo itself as it is, or lighten the logo and leave what is behind it dark: one of the two, not both' : 'give the logo a dark backing, or a darker colour to what is behind it',
});

export function checkLogo(): LogoCheck {
  const out: LogoCheck = { checked: 0, faults: [], untested: [] };
  let seen = 0;
  for (const img of Array.from(document.querySelectorAll('img'))) {
    if (seen >= 3) break;
    const hint = `${img.alt} ${img.className} ${img.id} ${img.getAttribute('src') ?? ''} ${img.closest('a')?.className ?? ''}`;
    if (!NAMED.test(hint) || img.hasAttribute('data-ww-add')) continue;
    if (!inTopBar(img.getBoundingClientRect()) || !img.complete || !img.naturalWidth) continue;
    seen++;
    const ground = groundOf(img);
    let lum = 0;
    let n = 0;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 24;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;
      ctx.drawImage(img, 0, 0, 24, 24);
      const px = ctx.getImageData(0, 0, 24, 24).data;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 128) continue;
        lum += luminance({ r: px[i], g: px[i + 1], b: px[i + 2], a: 1 });
        n++;
      }
    } catch {
      // (a picture from elsewhere cannot be read)
      out.untested.push('the site logo against what is behind it (a picture from another address: look at it)');
      continue;
    }
    if (!n) continue;
    out.checked++;
    const mean = filtered(img, lum / n);
    const contrast = ratio(mean, ground);
    if (contrast < 2) out.faults.push(fault(nameOf(img), 'picture', mean, ground, contrast));
  }
  // a drawn logo: the shapes that carry a colour of their own (one that follows the text colour is the text checks')
  seen = 0;
  for (const svg of Array.from(document.querySelectorAll('svg'))) {
    if (seen >= 3) break;
    const holder = svg.closest('a,[id],[class]');
    const hint = `${svg.getAttribute('class') ?? ''} ${svg.id} ${svg.getAttribute('aria-label') ?? ''} ${holder?.id ?? ''} ${holder?.getAttribute('class') ?? ''} ${svg.closest('a')?.getAttribute('aria-label') ?? ''} ${svg.closest('a')?.id ?? ''}`;
    if (!NAMED.test(hint) || svg.closest('[data-ww-add]')) continue;
    if (!inTopBar(svg.getBoundingClientRect())) continue;
    seen++;
    const ground = groundOf(svg);
    const lums: number[] = [];
    for (const shape of Array.from(svg.querySelectorAll('path,rect,circle,ellipse,polygon,text')).slice(0, 80)) {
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
