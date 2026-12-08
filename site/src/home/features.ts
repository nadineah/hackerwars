import { $, all, calm, dress, el } from './dom';
import { choose } from './panel';
import { THEMES } from './themes';

/** The three things Web Whimsy does, each shown small. */
const EVERY = 3600;

/** An idea, and the little website that becomes it. */
function dream(): void {
  const words = $('dream-words');
  const site = $('dream-site');
  const layers = THEMES.map((t) => {
    const l = el('span', { cls: 'dream-look' }, el('i'), el('i'), el('i'));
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
  const card = $('make-card');
  for (const b of all<HTMLButtonElement>('[data-color]')) {
    b.style.background = b.dataset.color!;
    b.addEventListener('click', () => {
      card.style.setProperty('--make', b.dataset.color!);
      for (const o of all('[data-color]')) o.setAttribute('aria-pressed', String(o === b));
    });
  }
  $<HTMLInputElement>('make-round').addEventListener('input', (e) => card.style.setProperty('--make-round', `${(e.target as HTMLInputElement).value}px`));
}

/** A fan of worlds: picking one puts it on. */
function collect(): void {
  $('collect').replaceChildren(
    ...THEMES.map((t, i) => {
      const pic = el('span', { cls: 'world-card-pic' });
      dress(pic, { 'background-image': `url("${t.thumb}")` });
      const b = el('button', { cls: 'world-card', attrs: { type: 'button', 'aria-label': `Try ${t.name}` }, on: () => {
        $('stage').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
        choose(t);
      } }, pic, el('b', { text: t.name }));
      dress(b, { '--n': String(i - (THEMES.length - 1) / 2) });
      return b;
    }),
  );
}

export function setUpFeatures(): void {
  dream();
  make();
  collect();
}
