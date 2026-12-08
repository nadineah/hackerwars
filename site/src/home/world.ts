import { $, calm, dress, el, ready, wait } from './dom';
import type { Sprite, Theme } from './themes';

/** The theme spilling out of the demonstration over the page: strongest at the bottom, gone by the menu. */
const SPREAD_MS = 2600;
const root = document.documentElement;
let shown: Theme | null = null;
let turn = 0;

export function sprite(s: Sprite, i: number): HTMLElement {
  const img = el('img', { attrs: { src: s.src, alt: '', draggable: 'false' } });
  if (s.flip) img.className = 'flip';
  const box = el('span', { cls: `sprite move-${s.move}` }, img);
  dress(box, { ...s.at, '--i': String(i) });
  return box;
}

/** Where the magic comes from: the middle of the pretend website. */
function source(layer: HTMLElement): void {
  const from = $('mock').getBoundingClientRect();
  const over = layer.getBoundingClientRect();
  dress(layer, { '--x': `${from.left + from.width / 2 - over.left}px`, '--y': `${from.top + from.height / 2 - over.top}px` });
}

const POP_MS = 520;

/** What decorates the page pops away: a little bigger, and gone. (The scenery stays until the next covers it.) */
export function popOut(next: Theme | null): void {
  if (!shown || shown === next) return;
  shown = null;
  root.dataset.changing = '';
  const going = [...document.querySelectorAll('#worlds .sprite, #perch .sprite')];
  for (const s of going) s.classList.add('leaving');
  void wait(POP_MS).then(() => going.forEach((s) => s.remove()));
}

export async function spill(theme: Theme): Promise<void> {
  if (shown === theme) return;
  const mine = ++turn;
  await ready([theme.scene, ...theme.around.map((s) => s.src), ...theme.perch.map((s) => s.src)]);
  if (mine !== turn) return;
  shown = theme;
  const worlds = $('worlds');
  const old = [...worlds.children];
  const scene = el('div', { cls: 'world-scene' });
  dress(scene, { 'background-image': `url("${theme.scene}")` });
  const world = el('div', { cls: 'world' }, el('div', { cls: 'world-paint' }, scene), ...theme.around.map(sprite));
  dress(world, theme.page);
  worlds.append(world);
  source(world);
  for (const o of old) o.classList.add('covered');
  $('perch').append(...theme.perch.map(sprite));
  delete root.dataset.changing;
  // (drawn once as it starts, so that there is something to go from)
  void world.offsetWidth;
  world.classList.add('spread');
  if (!calm()) sparkle();
  dress(root, theme.page);
  root.dataset.world = theme.id;
  await wait(calm() ? 0 : SPREAD_MS);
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

/** A handful of sparks flying out from the edges of the demonstration. */
function sparkle(): void {
  const box = $('sparks');
  const sparks = Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2;
    const s = el('i');
    dress(s, { left: `${50 + Math.cos(a) * 49}%`, top: `${50 + Math.sin(a) * 48}%`, '--dx': `${Math.cos(a) * (120 + (i % 5) * 46)}px`, '--dy': `${Math.sin(a) * (120 + (i % 4) * 46)}px`, '--i': String(i % 9), '--s': String(0.6 + (i % 4) * 0.3) });
    return s;
  });
  box.append(...sparks);
  void wait(2600).then(() => sparks.forEach((s) => s.remove()));
}
