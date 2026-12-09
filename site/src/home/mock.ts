import { $, all, dress, el, picture, ready, wait } from './dom';
import { labels, shot, SIMPLE, SITES } from './showcase';
import { fit, onPhone, plain, type Theme } from './themes';
import { pop, sprite } from './world';

/** The pretend website: dressed in a theme (with or without its pictures), or as it usually is. */
let worn: { theme: Theme | null; pictures: boolean } = { theme: null, pictures: true };
export const wearing = () => worn;

export function buildCards(open: (index: number) => void): void {
  $('cards').replaceChildren(
    ...SITES.slice(0, onPhone.matches ? 2 : undefined).map((s, i) => {
      const frame = el('span', { cls: 'shot' });
      frame.innerHTML = onPhone.matches ? SIMPLE[i] : s.draw; // (our own drawing: showcase.ts)
      return el('button', { cls: 'card', attrs: { type: 'button', 'data-edit': 'Card' }, on: () => open(i) }, frame);
    }),
  );
  // (on a phone they are only to be looked at)
  $('cards').inert = onPhone.matches;
  label();
}

function label(): void {
  all('.card').forEach((card, i) => {
    const [name, about] = labels(worn.theme, SITES[i]);
    card.setAttribute('aria-label', `${name}, ${about}. See it larger`);
    // a real picture of it fades in over the drawing
    const src = shot(worn.theme, SITES[i]);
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
export function prepare(t: Theme, pictures: boolean): Promise<void> {
  const { thumb, scene, mockSprites } = fit(t);
  return ready([thumb, ...(pictures ? [scene, ...mockSprites.map((s) => s.src)] : []), ...SITES.map((s) => shot(t, s)).filter(Boolean)]);
}

/** The little pictures on the cards; from one theme to another, they fade out in between. */
let swap = 0;
function showThumbs(mock: HTMLElement, theme: Theme, fade: boolean): void {
  clearTimeout(swap);
  mock.classList.toggle('swapping', fade);
  swap = window.setTimeout(() => {
    for (const p of all<SVGImageElement>('.v-pic', mock)) p.setAttribute('href', fit(theme).thumb);
    mock.classList.remove('swapping');
  }, fade ? 220 : 0);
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
  dress(mock, theme?.mock ?? plain());
  mock.dataset.look = theme?.id ?? 'plain';
  mock.toggleAttribute('data-pictures', !!theme && pictures);
  if (theme && pictures) showThumbs(mock, theme, !!before.theme && before.theme !== theme);
  if (before.theme !== theme) label();
  if (before.theme === theme && before.pictures === pictures) return;

  // backgrounds cannot be faded from one to another, so a new one is faded in over the old
  let drawn: Promise<void> | undefined;
  const layer = el('div', { cls: 'mock-sky' });
  dress(layer, { background: theme?.backdrop ?? 'var(--m-page)' });
  if (theme && pictures) {
    const look = fit(theme);
    const scene = picture(look.scene, 'mock-scene');
    dress(scene.img, { 'object-position': look.focus });
    layer.append(scene.img);
    drawn = scene.drawn;
  }
  void cover(layer, drawn);

  const decor = $('mock-decor');
  pop(decor.children);
  if (theme && pictures) decor.append(...fit(theme).mockSprites.map(sprite));
}

/** Light or dark was picked: with no theme on, the pretend website follows. */
new MutationObserver(() => {
  if (!worn.theme) dress($('mock'), plain());
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/** A gleam across the page as it changes. */
export function gleam(): void {
  const mock = $('mock');
  mock.classList.remove('gleam');
  void mock.offsetWidth;
  mock.classList.add('gleam');
}
