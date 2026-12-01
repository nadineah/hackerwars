// Edit Mode's on-page toolbar (src/content/toolbar.ts), alignment that shows (src/shared/align.ts) and the fonts it offers.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'Event']) g[k] = (dom.window as any)[k];

import { alignOf, alignPatch } from '../src/shared/align';
import { compileEdits } from '../src/shared/edits';
import { fontImportUrl, fontName, fontStack, matchFont } from '../src/shared/fonts';
import { Toolbar, type ToolbarActions } from '../src/content/toolbar';
import type { SelectionInfo } from '../src/shared/editorProtocol';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};

// ---- alignment
ok('text-align alone for a block', JSON.stringify(alignPatch({ display: 'block' }, 'center')) === JSON.stringify({ 'text-align': 'center' }));
ok('a flex box (most buttons) also places its content', alignPatch({ display: 'inline-flex', 'flex-direction': 'row' }, 'right')['justify-content'] === 'flex-end');
ok('a column flex box uses align-items', alignPatch({ display: 'flex', 'flex-direction': 'column' }, 'center')['align-items'] === 'center');
const inline = alignPatch({ display: 'inline' }, 'center');
ok('an inline element is placed in its line, as wide as it was', inline.display === 'block' && inline.width === 'fit-content' && inline['margin-left'] === 'auto' && inline['margin-right'] === 'auto', inline);
const again = alignPatch({ display: 'block' }, 'right', { width: 'fit-content', display: 'block' });
ok('one placed before is placed again (to the right)', again['margin-left'] === 'auto' && again['margin-right'] === '0' && !('display' in again), again);
ok('reads start, end and -webkit-center', alignOf('start') === 'left' && alignOf('end') === 'right' && alignOf('-webkit-center') === 'center');
const leftAgain = alignPatch({ display: 'block' }, 'left', { width: 'fit-content', display: 'block', 'margin-left': 'auto', 'margin-right': 'auto' });
ok('back to the left, the placement is taken away (its box as it was)', leftAgain.display === null && leftAgain.width === null && leftAgain['margin-left'] === null && leftAgain['margin-right'] === null && leftAgain['text-align'] === 'left', leftAgain);
const leftInline = alignPatch({ display: 'inline-block' }, 'left');
ok('left on an inline element leaves its box alone', !('width' in leftInline) && !('display' in leftInline), leftInline);

// ---- fonts
ok('each kind of font falls back to its kind', fontStack('Pacifico') === "'Pacifico', cursive" && fontStack('Inter') === "'Inter', sans-serif" && fontStack('Fira Code') === "'Fira Code', monospace");
ok('a font with one weight asks only for it', !fontImportUrl('Bebas Neue').includes('wght') && fontImportUrl('Lora').includes('wght@400;700'));
ok('an older edit (serif fallback) still matches its font', matchFont("'Inter', serif") === fontStack('Inter'));
ok('the longest name wins', matchFont("'DM Serif Display', serif") === fontStack('DM Serif Display'));
ok('a font not offered is named as it is', fontName('"Helvetica Neue", Arial') === 'Helvetica Neue' && matchFont('"Helvetica Neue"') === '');
const css = compileEdits([{ id: 'ea000001', target: { selectors: ['#a'], tag: 'p' }, label: 'a', origin: 'site', css: { 'font-family': fontStack('Space Mono') }, updatedAt: 1 }]);
ok('a used font is imported', css.includes('family=Space+Mono:wght@400;700'), css.slice(0, 200));

// ---- the toolbar
const calls: string[] = [];
const act: ToolbarActions = new Proxy({} as ToolbarActions, {
  get: (_t, k: string) => (...args: unknown[]) => {
    calls.push(k);
    return k === 'overlapping' ? 'Card' : undefined;
    void args;
  },
});
const info = (over: Partial<SelectionInfo> = {}): SelectionInfo =>
  ({
    id: '1', kind: 'box', label: 'Box', tag: 'div', origin: 'site', target: { selectors: ['#a'], tag: 'div' }, editCss: {}, editSlots: {}, states: [], parts: {},
    move: { mode: 'layout', canLayout: true, moved: false, parent: 'flow' },
    computed: { 'background-color': 'rgb(255, 0, 0)', 'padding-top': '8px', 'padding-left': '8px', 'border-top-width': '0px', 'border-top-style': 'none', 'border-top-left-radius': '0px', opacity: '1', 'text-align': 'start', 'font-size': '16px', 'font-weight': '400' },
    box: { w: 10, h: 10 }, html: '', themeRules: [], text: null, caps: { resize: true, move: true, text: false, image: false, hide: true, add: true }, similar: { selector: '.a', count: 3 }, parents: [],
    ...over,
  }) as SelectionInfo;

const t = new Toolbar(act);
document.body.append(t.el, t.fly);
t.build({ info: info(), layers: { at: 0, count: 3, open: true }, moveMode: 'layout' });
const titles = [...t.el.querySelectorAll('button')].map((b) => b.title);
ok('no "select the element around it" (Layers does that)', !titles.some((x) => /around it/i.test(x)), titles);
ok('no "Website" label', !/Website|Whimsy Web/.test(t.el.textContent ?? ''), t.el.textContent);
ok('two rows, with the grip on the left', t.el.querySelectorAll('.row').length === 2 && t.el.firstElementChild?.classList.contains('grip') === true);
const order = [...t.el.querySelectorAll('.row')[1].querySelectorAll('button')].map((b) => b.title);
ok('move comes before hide, then delete, undo, redo', /^Move/.test(order[0]) && order[1] === 'Hide' && order[2] === 'Delete' && order[3] === 'Nothing to undo' && order[4] === 'Nothing to redo', order);

calls.length = 0;
const pad = t.el.querySelector<HTMLButtonElement>('[data-fly=padding]')!;
pad.dispatchEvent(new (dom.window as any).Event('pointerdown', { bubbles: true }));
pad.click();
ok('another control closes the Layers list', calls.includes('closeLayers'), calls);
ok('padding opens sliders', t.flyOpen && t.fly.querySelectorAll('input[type=range]').length === 3);
calls.length = 0;
t.el.querySelector<HTMLButtonElement>('.layers-btn')!.dispatchEvent(new (dom.window as any).Event('pointerdown', { bubbles: true }));
ok('the Layers button itself does not close it (it toggles)', !calls.includes('closeLayers'), calls);
ok('…but it does close an open pop-out', !t.flyOpen);
t.el.querySelector<HTMLButtonElement>('[data-fly=padding]')!.click();

t.setHistory({ undo: 'Undo: Corners', redo: null });
const [undo, redo] = [...t.el.querySelectorAll('.row')[1].querySelectorAll('button')].slice(3, 5) as HTMLButtonElement[];
ok('undo and redo follow the panel', !undo.disabled && undo.title === 'Undo: Corners' && redo.disabled);
t.build({ info: info(), layers: null, moveMode: 'layout' });
ok('they keep that after a rebuild', !(t.el.querySelectorAll('.row')[1].querySelectorAll('button')[3] as HTMLButtonElement).disabled);
ok('an open pop-out stays open across a rebuild', t.flyOpen && t.fly.querySelectorAll('input[type=range]').length === 3);

const colour = t.el.querySelector('.colour')!;
ok('a colour has see-through and gradient buttons', colour.querySelectorAll('button').length === 2 && !!colour.querySelector('input[type=color]'));
calls.length = 0;
(colour.querySelectorAll('button')[0] as HTMLButtonElement).click();
ok('see-through in one click', calls.includes('commit'), calls);

t.el.querySelector<HTMLButtonElement>('[data-fly=border]')!.click();
const borderText = t.fly.textContent ?? '';
ok('the border pop-out has width, line styles, colour and corners', /Width/.test(borderText) && /Dashed/.test(borderText) && /Dotted/.test(borderText) && !!t.fly.querySelector('input[type=color]') && /Roundness/.test(borderText), borderText);

t.el.querySelector<HTMLButtonElement>('[data-fly=padding]')!.click();
t.build({ info: info({ kind: 'heading', computed: { ...info().computed, display: 'flex', 'flex-direction': 'row' } }), layers: null, moveMode: 'layout' });
ok('a pop-out that no longer applies closes', !t.flyOpen);
t.el.querySelector<HTMLButtonElement>('[data-fly=text]')!.click();
ok('the text pop-out has fonts in groups', t.fly.querySelectorAll('optgroup').length >= 6 && /Size/.test(t.fly.textContent ?? ''));

const rowTitles = [...t.el.querySelectorAll('.row')[0].querySelectorAll('button')].map((b) => b.title);
ok('no align button in the row (it is in the text pop-out); bold stays', !rowTitles.some((x) => /^Align/.test(x)) && rowTitles.includes('Bold'), rowTitles);
ok('the text pop-out also has Bold', [...t.fly.querySelectorAll('.btns button')].some((b) => b.textContent === 'Bold'));

// a blank part of the toolbar closes the open pop-out
const down = (target: Element) => target.dispatchEvent(new (dom.window as any).Event('pointerdown', { bubbles: true }));
down(t.el.querySelector('.row')!);
ok('a click on a blank part of the toolbar closes the pop-out', !t.flyOpen);
t.el.querySelector<HTMLButtonElement>('[data-fly=text]')!.click();
down(t.el.querySelector('[title="Bold"]')!);
ok('another control closes it too', !t.flyOpen);

// see-through, and back
const commits: Record<string, string | null>[] = [];
const t3 = new Toolbar({ ...act, commit: (patch: Record<string, string | null>) => commits.push(patch), closeLayers() {} } as ToolbarActions);
document.body.append(t3.el, t3.fly);
t3.build({ info: info(), layers: null, moveMode: 'layout' });
(t3.el.querySelector('.colour button[title$="see-through"]') as HTMLButtonElement).click();
ok('see-through makes it transparent', commits[0]?.['background-color'] === 'transparent', commits);
t3.build({ info: info({ computed: { ...info().computed, 'background-color': 'rgba(0, 0, 0, 0)' } }), layers: null, moveMode: 'layout' });
const back = t3.el.querySelector('.colour button[aria-pressed=true]') as HTMLButtonElement;
back.click();
ok('pressed again, the colour comes back', back.title.includes('bring the colour back') && commits[1]?.['background-color'] === 'rgb(255, 0, 0)', commits);

// a gradient: the swatch keeps its square, its button opens and closes the editor
const grad = 'linear-gradient(135deg, rgb(255, 0, 0), rgb(0, 0, 255))';
t3.build({ info: info({ computed: { ...info().computed, 'background-image': grad } }), layers: null, moveMode: 'layout' });
ok('a gradient shows a swatch in place of the colour field', !!t3.el.querySelector('.colour .swatch-grad') && !t3.el.querySelector('.colour input[type=color]'));
const gb = t3.el.querySelector('.colour button[title$="edit the gradient"]') as HTMLButtonElement;
gb.click();
ok('its button opens the gradient editor', t3.flyOpen);
down(gb);
gb.click();
ok('and closes it again', !t3.flyOpen);

// picking: a button on the Edit Bar shows the mode a click switches to
calls.length = 0;
t.build({ info: info(), layers: null, moveMode: 'layout', picking: true });
const pickBtn = [...t.el.querySelectorAll<HTMLButtonElement>('.row button')].find((b) => /normal mouse/.test(b.title))!;
ok('while picking, the Edit Bar offers the normal mouse', !!pickBtn && !!pickBtn.querySelector('svg path[d^="M6 3"]'));
pickBtn.click();
ok('it switches selecting', calls.includes('togglePicking'), calls);
t.setPicking(false);
ok('while using the page, it offers the target (pick again)', !!pickBtn.querySelector('circle') && /again/.test(pickBtn.title));

const moved: string[] = [];
const t2 = new Toolbar({ ...act, toggleLayers() {}, closeLayers() {}, moveArmed: (on: boolean) => moved.push(on ? 'armed' : 'disarmed'), startMove: (_e, tap) => (moved.push('press'), tap()), overlapping: () => 'Card' } as ToolbarActions);
document.body.append(t2.el, t2.fly);
t2.build({ info: info(), layers: null, moveMode: 'layout' });
t2.el.querySelector<HTMLButtonElement>('[data-fly=move]')!.dispatchEvent(new (dom.window as any).Event('pointerdown', { bubbles: true }));
const moveTitles = [...t2.fly.querySelectorAll('button')].map((x) => x.title).join(' | ');
ok('a click on move opens one row of icons: layout, freely, steps, in front and behind', moved.includes('press') && moved.includes('armed') && t2.fly.classList.contains('ribbon') && !t2.fly.querySelector('.head, .note') && /in the layout/.test(moveTitles) && /freely/.test(moveTitles) && /Earlier/.test(moveTitles) && /In front of the Card/.test(moveTitles) && /Behind the Card/.test(moveTitles), moveTitles);
t2.closeFly();
ok('closing Move gives the target back (the element is no longer dragged)', moved[moved.length - 1] === 'disarmed', moved);

// ---- what it does: the chip and its settings
const set: unknown[][] = [];
const tb = new Toolbar(new Proxy({} as ToolbarActions, { get: (_t, k: string) => (...a: unknown[]) => (k === 'setBehavior' ? set.push(a) : undefined) }));
document.body.append(tb.el, tb.fly);
tb.build({ info: info({ editBehavior: { type: 'timer', minutes: 5, ended: 'Done' }, added: true }), layers: null, moveMode: 'layout', picking: true });
const chip = tb.el.querySelector<HTMLButtonElement>('[data-fly=behavior]');
ok('an element that does something shows it on a chip', !!chip && /Timer/.test(chip.textContent ?? ''));
chip!.click();
const mins = tb.fly.querySelector<HTMLInputElement>('input[type=number]')!;
ok('…which opens its settings', tb.flyOpen && mins.value === '5' && /Then says/.test(tb.fly.textContent ?? ''));
mins.value = '10';
mins.dispatchEvent(new (dom.window as any).Event('change'));
ok('a changed setting goes to the editor (checked there)', (set[0]?.[0] as any)?.minutes === 10 && set[0]?.[1] === 'Timer', set);
[...tb.fly.querySelectorAll('button')].find((b) => b.textContent === 'Take it off')!.click();
ok('it can be taken off (the element stays)', set[1]?.[0] === null, set);
tb.build({ info: info(), layers: null, moveMode: 'layout', picking: true });
ok('no chip, and its pop-out closes, for an element that does nothing', !tb.el.querySelector('[data-fly=behavior]') && !tb.flyOpen);

// ---- an element with no words yet: no text controls until it has some
const t4 = new Toolbar(act);
document.body.append(t4.el, t4.fly);
t4.build({ info: info({ kind: 'button', words: false }), layers: null, moveMode: 'layout', picking: true });
const empty = [...t4.el.querySelectorAll('button')].map((b) => b.title);
ok('an empty button has no text controls, but its background and padding', !empty.some((x) => /^Text|Bigger|Smaller|Bold/.test(x)) && !t4.el.querySelector('[data-fly=text]') && !!t4.el.querySelector('[data-fly=padding]'), empty);
t4.build({ info: info({ kind: 'button', words: true }), layers: null, moveMode: 'layout', picking: true });
ok('…and gets them once it has words', !!t4.el.querySelector('[data-fly=text]'));

// ---- one copy of a repeating element: how many, and Only this one
const detached: string[] = [];
const t5 = new Toolbar(new Proxy({} as ToolbarActions, { get: (_t, k: string) => () => (k === 'detachCopy' ? detached.push(k) : undefined) }));
document.body.append(t5.el, t5.fly);
t5.build({ info: info({ repeats: 24, added: true }), layers: null, moveMode: 'layout', picking: true });
ok('a copy shows that it repeats, and how many', /Repeats · 24/.test(t5.el.textContent ?? '') && /All of them/.test(t5.el.textContent ?? ''));
[...t5.el.querySelectorAll('button')].find((b) => b.textContent === 'Only this one')!.click();
ok('…Only this one makes it an element of its own', detached.length === 1);

if (fails) {
  console.log(`${fails} failed`);
  process.exit(1);
}
