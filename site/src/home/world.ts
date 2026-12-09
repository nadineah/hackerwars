import { $, calm, dress, el, picture, ready, wait } from './dom';
import { fit, type Sprite, type Theme } from './themes';
import { paintAll, pic, tinted, tintProps } from './tint';

/** The theme spilling out of the demonstration over the page: strongest at the bottom, gone by the menu. */
const SPREAD_MS = 2600;
/** By when it has spread as far as can be seen. */
const SEEN_MS = 1450;
const root = document.documentElement;
let shown: Theme | null = null;
let turn = 0;

export function sprite(s: Sprite, i: number): HTMLElement {
  // (drawn at once: Chrome otherwise works big pictures out on the side, and they blink while they move)
  const img = el('img', { attrs: { decoding: 'sync', src: pic(s.src), 'data-pic': s.src, alt: '', draggable: 'false' } });
  if (s.flip) img.className = 'flip';
  const zs = s.asleep ? [0, 1, 2].map((n) => {
    const z = el('i', { cls: 'z', text: 'z' });
    dress(z, { '--n': String(n) });
    return z;
  }) : [];
  const box = el('span', { cls: `sprite move-${s.move}` }, img, ...zs);
  dress(box, { ...s.at, '--i': String(i) });
  return box;
}

const RECOLOR_MS = 650;

/** The pictures in it, in the colour picked: each fades from one to the other. */
export function repaint(within: HTMLElement): void {
  for (const img of within.querySelectorAll<HTMLImageElement>('img[data-pic]')) {
    const src = pic(img.dataset.pic!);
    if (img.getAttribute('src') === src) continue;
    if (!calm() && !img.closest('.move-fall, .leaving')) {
      const before = img.cloneNode() as HTMLImageElement;
      delete before.dataset.pic;
      const sprite = !!img.closest('.sprite');
      if (sprite) dress(before, { position: 'absolute', left: '0', top: '0' });
      img.after(before);
      // (it moves as the other does)
      const moves = img.getAnimations();
      before.getAnimations().forEach((m, n) => (m.currentTime = moves[n]?.currentTime ?? 0));
      void before.animate([{ opacity: 1 }, { opacity: 0 }], { duration: RECOLOR_MS, easing: 'ease', fill: 'forwards' }).finished.then(() => before.remove());
    }
    img.src = src;
  }
}

function dressPage(theme: Theme): void {
  const page = tintProps(theme.page, theme);
  dress(root, page);
  const world = $('worlds').lastElementChild as HTMLElement | null;
  if (world) dress(world, page);
  if (tinted() && theme.trim) root.style.setProperty('--trim-pic', `url("${pic(theme.trim)}")`);
  else root.style.removeProperty('--trim-pic');
}

/** The colour picked changed. */
export function recolorWorld(): void {
  if (!shown) return;
  dressPage(shown);
  repaint($('worlds'));
  repaint($('perch'));
  const [mine, theme] = [turn, shown];
  const color = tinted();
  void wait(calm() ? 0 : RECOLOR_MS).then(() => mine === turn && color === tinted() && colorTop(theme));
}

/** The headline and the theme buttons, which go last, once the world has spread. */
export function colorTop(theme: Theme | null): void {
  if (!theme) return void delete root.dataset.hue;
  const page = tintProps(theme.page, theme);
  const colors = Object.fromEntries(['--t-1', '--t-2', '--t-mid', '--t-3', '--t-glow'].map((k) => [k, page[k]]));
  for (const e of document.querySelectorAll<HTMLElement>('.theme-pick, .home-hero h1 em')) {
    dress(e, colors);
    // (the first time, there is nothing to fade from)
    void getComputedStyle(e).getPropertyValue('--t-1');
  }
  root.dataset.hue = '';
}

/** Where the magic comes from: the middle of the pretend website. */
function source(layer: HTMLElement): void {
  const from = $('mock').getBoundingClientRect();
  const over = layer.getBoundingClientRect();
  dress(layer, { '--x': `${from.left + from.width / 2 - over.left}px`, '--y': `${from.top + from.height / 2 - over.top}px` });
}

const POP_MS = 640;

/** They pop away (landing.css, .leaving). One that has not come in yet just does not: it would flash into view to leave. */
export function pop(sprites: Iterable<Element>): void {
  const going = [...sprites].filter((s) => !s.classList.contains('leaving'));
  const waiting = going.filter((s) => Number(getComputedStyle(s).opacity) < 0.4);
  for (const s of waiting) s.remove();
  for (const s of going) s.classList.add('leaving');
  void wait(POP_MS).then(() => going.forEach((s) => s.remove()));
}

/** What decorates the page pops away: a little bigger, and gone. (The scenery stays until the next covers it.) */
export function popOut(next: Theme | null): void {
  if (!shown || shown === next) return;
  shown = null;
  root.dataset.changing = '';
  pop(document.querySelectorAll('#worlds .sprite, #perch .sprite'));
}

export async function spill(theme: Theme): Promise<void> {
  if (shown === theme) return;
  const mine = ++turn;
  await paintAll(theme);
  if (mine !== turn) return;
  const { scene: inside, outside, around, perch } = fit(theme);
  const scene = picture(outside ?? inside, 'world-scene', pic(outside ?? inside));
  await Promise.all([scene.drawn, ready([...around.map((s) => s.src), ...perch.map((s) => s.src)])]);
  if (mine !== turn) return;
  shown = theme;
  const worlds = $('worlds');
  const old = [...worlds.children];
  const world = el('div', { cls: 'world' }, el('div', { cls: 'world-paint' }, scene.img), ...around.map(sprite));
  worlds.append(world);
  dressPage(theme);
  source(world);
  for (const o of old) o.classList.add('covered');
  $('perch').append(...perch.map(sprite));
  delete root.dataset.changing;
  // (drawn once as it starts, so that there is something to go from)
  void world.offsetWidth;
  world.classList.add('spread');
  if (!calm()) sparkle();
  root.dataset.world = theme.id;
  await wait(calm() ? 0 : SEEN_MS);
  if (mine === turn) colorTop(theme);
  await wait(calm() ? 0 : SPREAD_MS - SEEN_MS);
  for (const o of old) o.remove();
}

/** Back to the page as it usually is. */
export function settle(): void {
  turn++;
  popOut(null);
  shown = null;
  delete root.dataset.world;
  for (const w of $('worlds').children) {
    w.classList.add('leaving');
    void wait(700).then(() => w.remove());
  }
  void wait(POP_MS).then(() => delete root.dataset.changing);
}

/** A handful of sparks flying out from the edges of the demonstration (some more to the top right), gone one by one. */
function sparkle(): void {
  const box = $('sparks');
  const sparks = Array.from({ length: 32 }, (_, i) => {
    const a = i < 26 ? (i / 26) * Math.PI * 2 : -0.25 - (i - 26) * 0.16;
    const s = el('i');
    dress(s, { left: `${50 + Math.cos(a) * 49}%`, top: `${50 + Math.sin(a) * 48}%`, '--dx': `${Math.cos(a) * (120 + (i % 5) * 46)}px`, '--dy': `${Math.sin(a) * (120 + (i % 4) * 46)}px`, '--i': String(i % 9), '--s': String(0.6 + (i % 4) * 0.3), '--time': `${1.7 + (i % 5) * 0.32}s` });
    return s;
  });
  box.append(...sparks);
  void wait(4000).then(() => sparks.forEach((s) => s.remove()));
}
