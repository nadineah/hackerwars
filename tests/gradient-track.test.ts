// The gradient colour bar (src/shared/gradientTrack.ts): circles moved, colours added, taken away and picked.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://b.com/p' });
const g0 = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'ShadowRoot', 'Document']) g0[k] = (dom.window as any)[k];
g0.requestAnimationFrame = (cb: () => void) => setTimeout(cb, 0) as unknown as number;
g0.cancelAnimationFrame = (id: number) => clearTimeout(id);

import { gradientTrack } from '../src/shared/gradientTrack';
import { cleanHex, hexToHsv, hsvToHex } from '../src/shared/colourPop';
import type { Gradient } from '../src/shared/gradient';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};

const changes: [Gradient, string][] = [];
const previews: Gradient[] = [];
const start: Gradient = { kind: 'linear', angle: 90, stops: ['#000000', '#ffffff'] };
const t = gradientTrack(start, { onPreview: (g) => previews.push(g), onChange: (g, what) => changes.push([g, what]) }, 'Test');
document.body.append(t.el);
const track = t.el.querySelector('.gt-track') as HTMLElement;
// jsdom has no layout: the bar is 200px wide at the left of the window
track.getBoundingClientRect = () => ({ left: 0, right: 200, width: 200, top: 100, bottom: 116, height: 16, x: 0, y: 100, toJSON() {} }) as DOMRect;
const stops = () => [...track.querySelectorAll<HTMLButtonElement>('.gt-stop')];
const mouse = (type: string, target: Element, x: number, y = 108) => target.dispatchEvent(new (dom.window as any).MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }));
const key = (target: Element, k: string, shift = false) => target.dispatchEvent(new (dom.window as any).KeyboardEvent('keydown', { bubbles: true, key: k, shiftKey: shift }));

ok('a circle per colour, at its place', stops().length === 2 && stops()[0].style.left === '0%' && stops()[1].style.left === '100%');

// drag the second circle to the middle
mouse('pointerdown', stops()[1], 200);
mouse('pointermove', stops()[1], 120);
mouse('pointermove', stops()[1], 100);
mouse('pointerup', stops()[1], 100);
ok('dragging moves the colour, kept once when let go', changes.length === 1 && changes[0][1] === 'moved' && JSON.stringify(changes[0][0].at) === '[0,50]', changes);

// a click on the bar adds a colour there
mouse('pointerdown', track, 50);
const added = changes[1]?.[0];
ok('a click on the bar adds a colour there', changes[1]?.[1] === 'colour added' && added?.stops.length === 3 && JSON.stringify(added.at) === '[0,25,50]', changes[1]);

// keys move the focused circle, Delete takes it away
const mid = stops()[1];
key(mid, 'ArrowRight', true);
ok('Shift+arrow moves it 10%', JSON.stringify(changes[2]?.[0].at) === '[0,35,50]', changes[2]);
key(stops()[1], 'Delete');
ok('Delete takes it away', changes[3]?.[1] === 'colour removed' && changes[3][0].stops.length === 2, changes[3]);

// dragged off the bar: taken away, but never below two colours
t.set({ kind: 'linear', angle: 90, stops: ['#000000', '#888888', '#ffffff'] });
mouse('pointerdown', stops()[1], 100);
mouse('pointermove', stops()[1], 100, 180);
mouse('pointerup', stops()[1], 100, 180);
ok('dragged off the bar, it is taken away', changes[4]?.[1] === 'colour removed' && changes[4][0].stops.length === 2, changes[4]);
t.set(start);
mouse('pointerdown', stops()[0], 0);
mouse('pointermove', stops()[0], 0, 180);
mouse('pointerup', stops()[0], 0, 180);
ok('…but a gradient keeps two colours', changes[5]?.[1] === 'moved' && changes[5][0].stops.length === 2, changes[5]);

// a press without moving opens its colour, right under that circle
const box = (x: number, y: number, w: number, h: number) => () => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y }) as DOMRect;
stops()[1].getBoundingClientRect = box(390, 20, 20, 20);
mouse('pointerdown', stops()[1], 200);
mouse('pointerup', stops()[1], 200);
const pop = t.el.querySelector('.cp') as HTMLElement;
ok('a click on a circle opens its colour', !!pop && (pop.querySelector('input') as HTMLInputElement).value === '#ffffff' && stops()[1].classList.contains('picking'));
ok('…right under that circle, pointing at it', parseInt(pop.style.top) === 50 && Math.abs(parseInt(pop.style.left) + parseInt(pop.style.getPropertyValue('--tip')) - 400) <= 1, [pop.style.left, pop.style.top, pop.style.getPropertyValue('--tip')]);
const hex = pop.querySelector('input') as HTMLInputElement;
hex.value = '#ff0000';
hex.dispatchEvent(new (dom.window as any).Event('input'));
ok('while a colour is picked, its circle shows it at once', stops()[1].style.getPropertyValue('--c') === '#ff0000' && changes.length === 6, stops()[1].style.getPropertyValue('--c'));
document.body.dispatchEvent(new (dom.window as any).Event('pointerdown', { bubbles: true }));
ok('the picked colour is kept for that circle (once, when it closes)', changes[6]?.[1] === 'colour' && changes[6][0].stops[1] === '#ff0000' && changes.length === 7 && !t.el.querySelector('.cp'), changes[6]);
mouse('pointerdown', stops()[0], 0);
mouse('pointerup', stops()[0], 0);
const esc = t.el.querySelector('.cp') as HTMLElement;
(esc.querySelector('input') as HTMLInputElement).value = '#00ff00';
esc.querySelector('input')!.dispatchEvent(new (dom.window as any).Event('input'));
esc.dispatchEvent(new (dom.window as any).KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
ok('Esc puts back what it was, nothing kept', changes.length === 7 && !t.el.querySelector('.cp') && stops()[0].style.getPropertyValue('--c') !== '#00ff00');
ok('colour maths round-trips', hsvToHex(...hexToHsv('#3a7bd5')) === '#3a7bd5' && cleanHex('abc') === '#aabbcc' && cleanHex('#12345') === null);

// four at most
// a drag the browser cancels: nothing of it stays on the page
{
  const seen: Gradient[] = [];
  const kept: Gradient[] = [];
  const c = gradientTrack({ kind: 'linear', angle: 90, stops: ['#000000', '#ffffff'] }, { onPreview: (g) => seen.push(g), onChange: (g) => kept.push(g) }, 'Cancel');
  document.body.append(c.el);
  const bar = c.el.querySelector('.gt-track') as HTMLElement;
  bar.getBoundingClientRect = track.getBoundingClientRect;
  const dot = bar.querySelectorAll<HTMLButtonElement>('.gt-stop')[1];
  mouse('pointerdown', dot, 200);
  mouse('pointermove', dot, 100);
  mouse('pointercancel', dot, 100);
  setTimeout(() => ok('a cancelled drag ends on where it started, nothing kept', kept.length === 0 && seen.length >= 1 && JSON.stringify(seen[seen.length - 1].at ?? null) === 'null', seen), 15);
}

t.set({ kind: 'linear', angle: 90, stops: ['#000000', '#444444', '#888888', '#ffffff'] });
const before = changes.length;
mouse('pointerdown', track, 30);
ok('no more than four colours', changes.length === before && track.classList.contains('full'));

// a drag shows each step (one a frame) before it is kept
mouse('pointerdown', stops()[1], 66);
mouse('pointermove', stops()[1], 80);
setTimeout(() => {
  ok('a drag previews on the way', previews.length === 1 && changes.length === before, previews);
  mouse('pointerup', stops()[1], 80);
  if (fails) {
    console.log(`${fails} failed`);
    process.exit(1);
  }
}, 20);
