import { parseColor } from '../shared/contrast';
import { coverOf, nameOf, pictureShows } from './pictureShows';

/**
 * Measuring the page for artwork, for the AI: where there is room for it (room), and how what it added fits (fit).
 * Only information: whether to use it, and what to do about it, is the AI's call.
 */
const CELL = 24;
const MAX_FACTS = 1500;
const CONTROLS = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[contenteditable=true]';
const MEDIA = 'img,video,iframe,canvas,object,embed';
const PARTS = 'header,nav,aside,main,footer,form,[role=banner],[role=navigation],[role=complementary],[role=main],[role=contentinfo],[role=search]';
/** What the design itself put on the page (apply.ts). */
const OURS = '[data-ww]:not(ww-act)';

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>;
interface Fact {
  el: Element;
  what: 'words' | 'control' | 'media';
  box: Box;
}

const inWindow = (b: Box): boolean => b.width > 1 && b.height > 1 && b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight;
const seen = (el: Element): boolean => {
  const cs = getComputedStyle(el);
  return cs.visibility === 'visible' && Number(cs.opacity) > 0.05;
};
const place = (b: Box): string => `${Math.round(b.width)}x${Math.round(b.height)} at ${Math.round(b.left)},${Math.round(b.top)}`;
const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** What people read, click and look at, in the window now. Private things they typed are never read. */
function facts(): Fact[] {
  const out: Fact[] = [];
  for (const el of document.querySelectorAll(`${CONTROLS},${MEDIA}`)) {
    if (out.length >= MAX_FACTS) break;
    const box = el.getBoundingClientRect();
    if (inWindow(box) && !el.closest(OURS) && seen(el)) out.push({ el, what: el.matches(MEDIA) ? 'media' : 'control', box });
  }
  // (a site's pictures are often backgrounds)
  for (const el of document.querySelectorAll('body *')) {
    if (out.length >= MAX_FACTS) break;
    const box = el.getBoundingClientRect();
    if (inWindow(box) && box.width * box.height < innerWidth * innerHeight * 0.5 && getComputedStyle(el).backgroundImage.includes('url(') && !el.closest(OURS)) out.push({ el, what: 'media', box });
  }
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = words.nextNode(); n && out.length < MAX_FACTS * 2; n = words.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.nodeValue?.trim() || el.closest(`${OURS},script,style,noscript`)) continue;
    range.selectNodeContents(n);
    const box = range.getBoundingClientRect();
    if (inWindow(box) && seen(el)) out.push({ el, what: 'words', box });
  }
  return out;
}

/** The largest empty boxes, biggest first, none of them overlapping. */
export function emptyBoxes(width: number, height: number, full: Box[], most = 8, cell = CELL): Box[] {
  const [cols, rows] = [Math.floor(width / cell), Math.floor(height / cell)];
  const used = Array.from({ length: rows }, () => new Uint8Array(cols));
  const fill = (b: Box) => {
    for (let y = Math.max(0, Math.floor(b.top / cell)); y < Math.min(rows, Math.ceil(b.bottom / cell)); y++) used[y].fill(1, Math.max(0, Math.floor(b.left / cell)), Math.max(0, Math.min(cols, Math.ceil(b.right / cell))));
  };
  full.forEach(fill);
  const found: Box[] = [];
  while (found.length < most) {
    let best = { area: 0, x: 0, y: 0, w: 0, h: 0 };
    const tall = new Int32Array(cols + 1); // how many empty cells there are above, in each column
    for (let y = 0; y < rows; y++) {
      const stack: number[] = [];
      for (let x = 0; x <= cols; x++) {
        if (x < cols) tall[x] = used[y][x] ? 0 : tall[x] + 1;
        while (stack.length && tall[stack.at(-1)!] >= tall[x]) {
          const h = tall[stack.pop()!];
          const left = stack.length ? stack.at(-1)! + 1 : 0;
          // (a thin sliver is no room for a picture, however long)
          if (h * cell >= 72 && (x - left) * cell >= 72 && h * (x - left) > best.area) best = { area: h * (x - left), x: left, y: y - h + 1, w: x - left, h };
        }
        stack.push(x);
      }
    }
    if (best.area * cell * cell < 10_000) break;
    const [left, top, w, h] = [best.x * cell, best.y * cell, best.w * cell, best.h * cell];
    const box = { left, top, width: w, height: h, right: left + w, bottom: top + h };
    found.push(box);
    fill(box);
  }
  return found;
}

const where = (b: Box): string => {
  const across = b.right < innerWidth * 0.4 ? 'left' : b.left > innerWidth * 0.6 ? 'right' : b.width > innerWidth * 0.8 ? 'full width' : 'middle';
  const down = b.bottom < innerHeight * 0.4 ? 'top' : b.top > innerHeight * 0.6 ? 'bottom' : b.height > innerHeight * 0.8 ? 'full height' : 'halfway down';
  return `${across}, ${down}`;
};

/** The elements at the bottom of what is at a point: what the empty space there is the background of. */
function behind(b: Box): string {
  for (const el of document.elementsFromPoint(b.left + b.width / 2, b.top + b.height / 2)) {
    if (el === document.body || el === document.documentElement) break;
    if (coverOf(el) > 0.5) return ` (on ${nameOf(el)}, which hides what is behind it)`;
  }
  return '';
}

export function room(): string {
  if (document.hidden) return 'The page cannot be seen now.';
  const all = facts();
  const free = emptyBoxes(innerWidth, innerHeight, all.map((f) => f.box));
  const wide: string[] = [];
  for (const el of document.querySelectorAll('body, body *')) {
    if (wide.length >= 8) break;
    const b = el.getBoundingClientRect();
    if (b.width < innerWidth * 0.8 || b.height < innerHeight * 0.5 || el.matches(`${MEDIA},${OURS}`)) continue;
    const alpha = coverOf(el);
    if (alpha > 0.2) wide.push(`${nameOf(el)} ${getComputedStyle(el).backgroundColor}, ${Math.round(alpha * 100)}% opaque`);
  }
  const parts: string[] = [];
  for (const el of document.querySelectorAll(PARTS)) {
    if (parts.length >= 14) break;
    const b = el.getBoundingClientRect();
    if (!inWindow(b) || b.width < 100 || b.height < 24) continue;
    const cs = getComputedStyle(el);
    const notes = [/fixed|sticky/.test(cs.position) ? cs.position : '', /hidden|clip|auto|scroll/.test(`${cs.overflowX} ${cs.overflowY}`) ? 'cuts off what sticks out' : '', (parseColor(cs.backgroundColor)?.a ?? 0) > 0.05 ? cs.backgroundColor : ''].filter(Boolean);
    parts.push(`${nameOf(el)} ${place(b)}${notes.length ? ` (${notes.join(', ')})` : ''}`);
  }
  // rows and grids of things alike: what frames and corners go on
  const alike = new Map<string, { el: Element; n: number }>();
  for (const el of document.querySelectorAll('body *')) {
    const b = el.getBoundingClientRect();
    if (b.width < 90 || b.height < 60 || b.width > innerWidth * 0.7 || !inWindow(b) || el.closest(OURS)) continue;
    const key = `${nameOf(el)}|${el.parentElement ? nameOf(el.parentElement) : ''}`;
    const was = alike.get(key);
    if (was) was.n++;
    else alike.set(key, { el, n: 1 });
  }
  const groups = [...alike.values()].filter((g) => g.n >= 3).sort((a, b) => b.n - a.n).slice(0, 6).map(({ el, n }) => `${nameOf(el)} (${n} in view, ${place(el.getBoundingClientRect())}${/hidden|clip/.test(getComputedStyle(el).overflowX) ? ', cuts off what sticks out' : ''})`);
  const cs = getComputedStyle(document.documentElement);
  return [
    `The window is ${innerWidth}x${innerHeight}, scrolled to ${Math.round(scrollY)} of ${Math.max(document.documentElement.scrollHeight, innerHeight)}; everything is measured in it now (left,top in pixels).`,
    free.length ? `Empty (no words, controls or pictures):\n${free.map((b) => `- ${where(b)}: ${place(b)}${behind(b)}`).join('\n')}` : 'There is no empty space big enough for a picture.',
    wide.length ? `Page-wide backgrounds, which would hide a picture behind the page:\n${wide.map((w) => `- ${w}`).join('\n')}` : 'Nothing page-wide would hide a picture behind the page.',
    parts.length ? `Parts:\n${parts.map((p) => `- ${p}`).join('\n')}` : '',
    groups.length ? `Alike:\n${groups.map((x) => `- ${x}`).join('\n')}` : '',
    cs.overflowX === 'hidden' ? 'The page does not scroll sideways.' : '',
  ].filter(Boolean).join('\n').slice(0, 6000);
}

const wordsOf = (f: Fact): string => {
  // (never what someone typed)
  const t = f.el.matches('input,textarea,select,[contenteditable=true]') ? '' : (f.el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
  return `${nameOf(f.el)}${t ? ` "${t}"` : ''}`;
};

/** Is the ornament in front of this, at most of where they meet? (It lets the pointer through, so it is asked not to for a moment.) */
function inFront(o: HTMLElement, f: Fact, b: Box): boolean {
  const [l, t, r, d] = [Math.max(b.left, f.box.left, 0), Math.max(b.top, f.box.top, 0), Math.min(b.right, f.box.right, innerWidth), Math.min(b.bottom, f.box.bottom, innerHeight)];
  let front = 0;
  for (const [x, y] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5]]) {
    const stack = document.elementsFromPoint(l + (r - l) * x, t + (d - t) * y);
    const [mine, theirs] = [stack.indexOf(o), stack.indexOf(f.el)];
    if (mine >= 0 && theirs >= 0 && mine < theirs) front++;
  }
  return front >= 2;
}

export function fit(): string {
  if (document.hidden) return 'The page cannot be seen now.';
  const all = facts();
  const lines: string[] = [];
  const picture = pictureShows();
  if (picture) lines.push(picture);

  const ornaments = [...document.querySelectorAll<HTMLElement>(OURS)].slice(0, 40);
  const good: string[] = [];
  for (const o of ornaments) {
    const b = o.getBoundingClientRect();
    const cs = getComputedStyle(o);
    const name = nameOf(o);
    if (cs.display === 'none' || b.width < 2 || b.height < 2) {
      lines.push(`- ${name} does not show: ${cs.display === 'none' ? 'display is none' : 'it has no size'}.`);
      continue;
    }
    const problems: string[] = [];
    const shows = overlap(b, { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight }) / (b.width * b.height);
    if (shows < 0.6 && cs.position === 'fixed') problems.push(`only ${Math.round(shows * 100)}% of it is in the window`);
    const through = cs.pointerEvents === 'none';
    // (a layer behind the whole page is told of above)
    if (shows > 0 && b.width * b.height < innerWidth * innerHeight * 0.7) {
      const was = [o.style.getPropertyValue('pointer-events'), o.style.getPropertyPriority('pointer-events')];
      o.style.setProperty('pointer-events', 'auto', 'important');
      try {
        const under = all.filter((f) => overlap(b, f.box) > 0.2 * f.box.width * f.box.height && inFront(o, f, b)).slice(0, 4);
        const blocked = through ? [] : under.filter((f) => f.what === 'control');
        const covered = under.filter((f) => !blocked.includes(f));
        if (blocked.length) problems.push(`it blocks clicks on ${blocked.map(wordsOf).join(', ')}`);
        if (covered.length) problems.push(`it is in front of ${covered.map(wordsOf).join(', ')}`);
      } finally {
        if (was[0]) o.style.setProperty('pointer-events', was[0], was[1]);
        else o.style.removeProperty('pointer-events');
      }
    }
    if (problems.length) lines.push(`- ${name} ${place(b)}: ${problems.join('; ')}. (Its box: the see-through parts of a picture count.)`);
    else good.push(name);
  }
  if (good.length) lines.push(`Placed well here: ${good.join(', ')}.`);

  if (picture) {
    const bare = all.filter((f) => {
      if (f.what !== 'words') return false;
      let left = 1;
      for (let el: Element | null = f.el; el && el !== document.body && el !== document.documentElement; el = el.parentElement) left *= 1 - coverOf(el);
      return left > 0.6;
    });
    if (bare.length) lines.push(`Words straight on the background picture, with no panel of their own (${bare.length}): ${bare.slice(0, 5).map(wordsOf).join(', ')}.`);
  }
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (over > 2 && !/hidden|clip/.test(getComputedStyle(document.documentElement).overflowX)) lines.push(`The page scrolls sideways by ${over}px.`);
  const moving = document.getAnimations?.().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length ?? 0;
  if (moving > 24) lines.push(`${moving} things never stop moving: that is a lot for a page to draw.`);
  return (lines.length ? `In the window as it is now:\n${lines.join('\n')}` : 'Nothing to say: the design has no pictures or ornaments in view.').slice(0, 5000);
}
