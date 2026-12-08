import { $, all, dress, el, ready } from './dom';
import { labels, shot, SITES } from './showcase';
import { PLAIN, type Theme } from './themes';
import { sprite } from './world';

/** The pretend website: dressed in a theme (with or without its pictures), or as it usually is. */
let worn: { theme: Theme | null; pictures: boolean } = { theme: null, pictures: true };
export const wearing = () => worn;

export function buildCards(open: (index: number) => void): void {
  $('cards').replaceChildren(
    ...SITES.map((s, i) => {
      const frame = el('span', { cls: 'shot' });
      frame.innerHTML = s.draw; // (our own drawing: showcase.ts)
      return el('button', { cls: 'card', attrs: { type: 'button', 'data-edit': 'Card' }, on: () => open(i) }, frame, el('span', { cls: 'card-words' }, el('b'), el('small')));
    }),
  );
  label();
}

function label(): void {
  all('.card').forEach((card, i) => {
    const [name, about] = labels(worn.theme, SITES[i]);
    card.querySelector('b')!.textContent = name;
    card.querySelector('small')!.textContent = about;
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
export const prepare = (t: Theme, pictures: boolean): Promise<void> => ready([t.thumb, ...(pictures ? [t.scene, ...t.mockSprites.map((s) => s.src)] : []), ...SITES.map((s) => shot(t, s)).filter(Boolean)]);

export function wear(theme: Theme | null, pictures: boolean): void {
  const before = worn;
  worn = { theme, pictures };
  const mock = $('mock');
  dress(mock, theme?.mock ?? PLAIN);
  mock.dataset.look = theme?.id ?? 'plain';
  mock.toggleAttribute('data-pictures', !!theme && pictures);
  if (before.theme !== theme) label();
  if (before.theme === theme && before.pictures === pictures) return;

  // backgrounds cannot be faded from one to another, so a new one is faded in over the old
  const behind = $('mock-behind');
  const layer = el('div', { cls: 'mock-sky' });
  dress(layer, { background: theme?.backdrop ?? PLAIN['--m-page'] });
  if (theme && pictures) {
    const scene = el('div', { cls: 'mock-scene' });
    dress(scene, { 'background-image': `url("${theme.scene}")`, 'background-position': theme.focus });
    layer.append(scene);
  }
  const old = [...behind.children];
  behind.append(layer);
  void layer.offsetWidth;
  layer.classList.add('on');
  setTimeout(() => old.forEach((o) => o.remove()), 700);

  const decor = $('mock-decor');
  const leaving = [...decor.children];
  leaving.forEach((d) => d.classList.add('leaving'));
  setTimeout(() => leaving.forEach((d) => d.remove()), 450);
  if (theme && pictures) decor.append(...theme.mockSprites.map(sprite));
}

/** A gleam across the page as it changes. */
export function gleam(): void {
  const mock = $('mock');
  mock.classList.remove('gleam');
  void mock.offsetWidth;
  mock.classList.add('gleam');
}
