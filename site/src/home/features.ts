import { $, all, calm, dress, el } from './dom';
import { recolorMock, wearing } from './mock';
import { choose } from './panel';
import { THEMES } from './themes';
import { ownColor, paintAll, setTint, tinted } from './tint';
import { recolorWorld } from './world';

/** The three things Web Whimsy does, each shown small. */
const EVERY = 3600;

const root = document.documentElement;
/** The whole page, in this colour; or in its own. */
async function recolor(color: string | null): Promise<void> {
  setTint(color);
  await paintAll(wearing().theme);
  if (tinted() !== color) return;
  recolorMock();
  recolorWorld();
}

/** The colour picked; or if none is, the theme's own. */
function showColor(): void {
  const color = tinted() ?? ownColor(wearing().theme) ?? all('[data-color]')[0].dataset.color!;
  $('make-card').style.setProperty('--make', color);
  for (const b of all('[data-color]')) b.setAttribute('aria-pressed', String(b.dataset.color === color));
}

/** The page's colours and corners as they were. */
export function resetMake(): void {
  void recolor(null);
  showColor();
  delete root.dataset.rounded;
  root.style.removeProperty('--round');
  const slider = $<HTMLInputElement>('make-round');
  slider.value = slider.defaultValue;
}

/** An idea, and the little website that becomes it. */
function dream(): void {
  const words = $('dream-words');
  const site = $('dream-site');
  const layers = THEMES.map((t) => {
    const l = el('span', { cls: 'dream-look' }, el('i'), el('i', {}, el('u')), el('i', {}, el('u')));
    dress(l, { '--scene': `url("${t.thumb}")`, '--bar': t.mock['--m-bar'], '--card': t.mock['--m-card'], '--edge': t.mock['--m-edge'], '--round': t.mock['--m-round'] });
    site.append(l);
    return l;
  });
  let i = -1;
  const next = () => {
    i = (i + 1) % THEMES.length;
    layers.forEach((l, n) => l.classList.toggle('on', n === i));
    words.textContent = THEMES[i].name.toLowerCase();
    words.classList.remove('type');
    void words.offsetWidth;
    words.classList.add('type');
  };
  next();
  if (calm()) return;
  // only while it can be seen
  let timer = 0;
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting) timer = window.setInterval(next, EVERY);
  }).observe(site);
}

/** A card to try the editor on. */
function make(): void {
  for (const b of all<HTMLButtonElement>('[data-color]')) {
    b.style.background = b.dataset.color!;
    b.addEventListener('click', () => {
      const color = b.dataset.color!;
      // (the theme's own, or the same again: back to how it was)
      void recolor(color === ownColor(wearing().theme) || color === tinted() ? null : color);
      showColor();
    });
  }
  new MutationObserver(showColor).observe($('mock'), { attributes: true, attributeFilter: ['data-look'] });
  // its corners are the whole page's
  $<HTMLInputElement>('make-round').addEventListener('input', (e) => {
    root.style.setProperty('--round', `${(e.target as HTMLInputElement).value}px`);
    root.dataset.rounded = '';
  });
}

/**
 * A fan of worlds: picking one puts it on. What is pointed at are strips that stay where they are, and the cards move over
 * them: a card that moved away from under the pointer would hand it to its neighbour, for ever. A card that has begun to
 * come forward also finishes before another does.
 */
const FORWARD_MS = 480;
function collect(): void {
  const fan = $('collect');
  let front = -1;
  let wanted = -1;
  let moving = false;
  const bring = (i: number): void => {
    wanted = i;
    if (moving || wanted === front) return;
    front = wanted;
    moving = true;
    cards.forEach((c, n) => c.classList.toggle('front', n === front));
    fan.classList.toggle('open', front >= 0);
    setTimeout(() => {
      moving = false;
      bring(wanted);
    }, FORWARD_MS);
  };
  const cards = THEMES.map((t, i) => {
    const pic = el('span', { cls: 'world-card-pic' });
    dress(pic, { 'background-image': `url("${t.thumb}")` });
    const strip = el('button', { cls: 'world-strip', attrs: { type: 'button', 'aria-label': `Try ${t.name}` }, on: () => {
      bring(i);
      scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
      choose(t);
    } }, el('span', { cls: 'world-card' }, pic, el('b', { text: t.name })));
    dress(strip, { '--n': String(i - (THEMES.length - 1) / 2) });
    strip.addEventListener('pointerenter', () => bring(i));
    strip.addEventListener('focus', () => bring(i));
    strip.addEventListener('blur', () => bring(-1));
    return strip;
  });
  fan.addEventListener('pointerleave', () => bring(-1));
  fan.replaceChildren(...cards);
}

export function setUpFeatures(): void {
  dream();
  make();
  collect();
}
