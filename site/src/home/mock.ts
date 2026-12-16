import { $, all, dress, el, picture, ready, wait } from './dom';
import { LOGOS } from './logos';
import { labels, note, shot, SIMPLE, SITES } from './showcase';
import { fit, onPhone, plain, type Theme } from './themes';
import { paintAll, pic, tintCss, tintProps } from './tint';
import { colorTop, pop, repaint, sprite } from './world';

/** The pretend website: dressed in a theme (with or without its pictures), or as it usually is. */
let worn: { theme: Theme | null; pictures: boolean } = { theme: null, pictures: true };
export const wearing = () => worn;

export function buildCards(open: (index: number) => void): void {
  $('cards').replaceChildren(
    ...SITES.slice(0, onPhone.matches ? 2 : undefined).map((s, i) => {
      const frame = el('span', { cls: 'shot' });
      frame.innerHTML = onPhone.matches ? SIMPLE[i] : s.draw; // (our own drawing: showcase.ts)
      // frosted glass over the picture, with the website's mark: it clears when the card is pointed at
      const glass = el('span', { cls: 'glass', attrs: { 'aria-hidden': 'true' } }, el('span', { cls: 'glass-tile' }));
      return el('button', { cls: 'card', attrs: { type: 'button', 'data-edit': 'Card' }, on: () => open(i) }, frame, glass, el('span', { cls: 'cap' }));
    }),
  );
  label();
}

function label(): void {
  all('.card').forEach((card, i) => {
    const [name, about] = labels(worn.theme, i);
    card.setAttribute('aria-label', `${name}, ${about}. See it larger`);
    card.querySelector('.cap')!.textContent = note(worn.theme, i);
    const tile = card.querySelector('.glass-tile')!;
    // the website's mark alone; in words only where there is no mark
    tile.innerHTML = LOGOS[name] ?? '';
    if (!LOGOS[name]) tile.append(el('span', { text: name }));
    // a real picture of it fades in over the drawing
    const src = shot(worn.theme, i);
    const frame = card.querySelector<HTMLElement>('.shot')!;
    for (const old of all('img', frame)) {
      old.classList.remove('on');
      setTimeout(() => old.remove(), 600);
    }
    if (!src) return;
    const img = el('img', { attrs: { src, alt: '' } });
    frame.append(img);
    void img.decode().then(() => img.classList.add('on'), () => img.remove());
  });
}

/** Fetches what a theme needs, so that it goes on all at once. */
export async function prepare(t: Theme, pictures: boolean): Promise<void> {
  await paintAll(t);
  const { thumb, scene, mockSprites } = fit(t);
  return ready([thumb, ...(pictures ? [scene, ...mockSprites.map((s) => s.src)] : []), ...SITES.map((_, i) => shot(t, i)).filter(Boolean)]);
}

/** The little pictures on the cards: a new one fades in over the old, which is never gone before it comes. */
function showThumbs(mock: HTMLElement, theme: Theme, fade: boolean): void {
  const src = pic(fit(theme).thumb);
  for (const frame of new Set(all<SVGImageElement>('.v-pic', mock).map((p) => p.parentElement!))) {
    const there = [...frame.children];
    const now = there.pop()!;
    for (const old of there) old.remove();
    if (!fade) now.setAttribute('href', src);
    if (now.getAttribute('href') === src) continue;
    const next = now.cloneNode() as SVGImageElement;
    next.setAttribute('href', src);
    next.classList.add('coming');
    frame.append(next);
    void next.getBoundingClientRect();
    next.classList.remove('coming');
    void wait(700).then(() => now.remove());
  }
}

const dressUp = (): void => dress($('mock'), tintProps(worn.theme?.mock ?? plain(), worn.theme));

/** The colour picked changed: so does all that is on. */
export function recolorMock(): void {
  const { theme, pictures } = worn;
  dressUp();
  if (!theme) return;
  if (pictures) showThumbs($('mock'), theme, true);
  dress($('mock-behind').lastElementChild as HTMLElement, { background: tintCss(theme.backdrop, theme) });
  repaint($('mock'));
}

/** Whatever was put behind it last is what counts. */
let latest: HTMLElement | null = null;
async function cover(layer: HTMLElement, drawn: Promise<void> | undefined): Promise<void> {
  latest = layer;
  await drawn;
  if (latest !== layer) return;
  const behind = $('mock-behind');
  const old = [...behind.children];
  behind.append(layer);
  void layer.offsetWidth;
  layer.classList.add('on');
  await wait(900);
  for (const o of old) o.remove();
}

export function wear(theme: Theme | null, pictures: boolean): void {
  const before = worn;
  worn = { theme, pictures };
  const mock = $('mock');
  dressUp();
  if (!theme) colorTop(null);
  mock.dataset.look = theme?.id ?? 'plain';
  mock.toggleAttribute('data-pictures', !!theme && pictures);
  if (theme && pictures) showThumbs(mock, theme, !!before.theme && before.theme !== theme);
  if (before.theme !== theme) label();
  if (before.theme === theme && before.pictures === pictures) return;

  // backgrounds cannot be faded from one to another, so a new one is faded in over the old
  let drawn: Promise<void> | undefined;
  const layer = el('div', { cls: 'mock-sky' });
  dress(layer, { background: theme ? tintCss(theme.backdrop, theme) : 'var(--m-page)' });
  if (theme && pictures) {
    const look = fit(theme);
    const scene = picture(look.scene, 'mock-scene', pic(look.scene));
    dress(scene.img, { 'object-position': look.focus });
    layer.append(scene.img);
    drawn = scene.drawn;
  }
  void cover(layer, drawn);

  // in front of the cards, or behind them
  const decor = $('mock-decor');
  const back = $('mock-decor-back');
  pop([...decor.children, ...back.children]);
  if (theme && pictures) {
    const sprites = fit(theme).mockSprites.map((s, i) => ({ s, box: sprite(s, i) }));
    decor.append(...sprites.filter((x) => !x.s.behind).map((x) => x.box));
    back.append(...sprites.filter((x) => x.s.behind).map((x) => x.box));
  }
}

/** Light or dark was picked: with no theme on, the pretend website follows. */
new MutationObserver(() => {
  if (!worn.theme) dressUp();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/** A gleam across the page as it changes. */
export function gleam(): void {
  const mock = $('mock');
  mock.classList.remove('gleam');
  void mock.offsetWidth;
  mock.classList.add('gleam');
}
