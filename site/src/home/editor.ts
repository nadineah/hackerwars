import { $, all, el } from './dom';

/** A small taste of the extension's editor: pick something on the pretend website, and change how it looks. */
interface Edit {
  background?: string;
  round?: number;
  border?: number;
  shadow?: number;
  hidden?: boolean;
}
const SWATCHES = ['#ffffff', '#2b2631', '#ff8fba', '#f5b75a', '#fff2a8', '#8fd4a4', '#7fc4f5', '#b39bff'];
const edits = new Map<HTMLElement, Edit>();
let on = false;
let picked: HTMLElement | null = null;
let changed: () => void = () => undefined;

export const editing = (): boolean => on;
/** The page itself, behind everything on it: it only has a colour. */
const isPage = (e: HTMLElement): boolean => e.id === 'mock-behind';
const parts = (): HTMLElement[] => all('[data-edit]', $('mock'));

function apply(e: HTMLElement): void {
  const x = edits.get(e) ?? {};
  const set = (prop: string, v: string | undefined) => (v === undefined ? e.style.removeProperty(prop) : e.style.setProperty(prop, v, 'important'));
  if (isPage(e)) return void (x.background ? e.style.setProperty('--tint', x.background) : e.style.removeProperty('--tint'));
  set('background', x.background);
  // a card is all picture: its colour is the one behind what is drawn on it
  const shot = e.querySelector<HTMLElement>('.shot');
  if (x.background) shot?.style.setProperty('background', x.background);
  else shot?.style.removeProperty('background');
  set('border-radius', x.round === undefined ? undefined : `${x.round}px`);
  set('border', x.border === undefined ? undefined : `${x.border}px solid currentColor`);
  set('box-shadow', x.shadow === undefined ? undefined : `0 ${x.shadow / 3}px ${x.shadow}px rgba(0, 0, 0, .35)`);
  set('visibility', x.hidden ? 'hidden' : undefined);
}
function change(x: Edit): void {
  if (!picked) return;
  edits.set(picked, { ...edits.get(picked), ...x });
  apply(picked);
}
export function resetEdits(): void {
  for (const e of edits.keys()) {
    edits.set(e, {});
    apply(e);
  }
  edits.clear();
  changed();
}

function pick(e: HTMLElement | null): void {
  picked?.removeAttribute('data-picked');
  picked = e;
  e?.setAttribute('data-picked', e.dataset.edit ?? '');
  changed();
}

export function startEditing(yes: boolean): void {
  on = yes;
  $('mock').classList.toggle('editing', yes);
  for (const p of parts()) {
    if (p.tagName === 'BUTTON') continue;
    if (yes) p.tabIndex = 0;
    else p.removeAttribute('tabindex');
  }
  if (!yes) pick(null);
}

export function setUpEditor(onChange: () => void): void {
  changed = onChange;
  const mock = $('mock');
  // while editing, a click picks: nothing on the pretend website does what it otherwise would
  const take = (e: Event) => {
    if (!on) return;
    const t = (e.target as Element).closest<HTMLElement>('[data-edit]') ?? $('mock-behind');
    e.preventDefault();
    e.stopPropagation();
    pick(t);
  };
  mock.addEventListener('click', take, true);
  mock.addEventListener('keydown', (e) => {
    if (on && (e.key === 'Enter' || e.key === ' ')) take(e);
  }, true);
}

const slider = (name: string, value: number, max: number, set: (v: number) => void): HTMLElement => {
  const input = el('input', { attrs: { type: 'range', min: '0', max: String(max), value: String(value) } });
  const out = el('output', { text: String(value) });
  input.addEventListener('input', () => {
    out.textContent = input.value;
    set(Number(input.value));
  });
  return el('label', { cls: 'ed-slide' }, el('span', { text: name }), input, out);
};

/** What the panel shows. */
export function editorView(): HTMLElement[] {
  const reset = el('button', { cls: 'p-quiet', text: 'Undo all changes', attrs: { type: 'button' }, on: resetEdits });
  if (!picked) reset.disabled = !edits.size;
  if (!picked) return [el('p', { cls: 'p-note', text: 'Click anything on the page to change it: a card, the search bar, the background…' }), reset];
  const x = edits.get(picked) ?? {};
  const now = getComputedStyle(picked);
  const color = el('input', { attrs: { type: 'color', value: '#b39bff', 'aria-label': 'Another color' } });
  color.addEventListener('input', () => change({ background: color.value }));
  const hide = el('button', { cls: 'p-soft', text: x.hidden ? 'Show it again' : 'Hide it', attrs: { type: 'button' }, on: () => {
    change({ hidden: !x.hidden });
    changed();
  } });
  return [
    el('div', { cls: 'ed-what' }, el('b', { text: picked.dataset.edit ?? '' }), el('button', { cls: 'p-quiet', text: 'Done', attrs: { type: 'button' }, on: () => pick(null) })),
    el('span', { cls: 'p-label', text: 'Background' }),
    el('div', { cls: 'ed-swatches' }, ...SWATCHES.map((c) => {
      const b = el('button', { attrs: { type: 'button', 'aria-label': `Background ${c}` }, on: () => change({ background: c }) });
      b.style.background = c;
      return b;
    }), color),
    ...(isPage(picked) ? [reset] : [slider('Corners', x.round ?? Math.min(60, Math.round(parseFloat(now.borderTopLeftRadius) || 0)), 60, (v) => change({ round: v })),
    slider('Border', x.border ?? Math.round(parseFloat(now.borderTopWidth) || 0), 10, (v) => change({ border: v })),
    slider('Shadow', x.shadow ?? 0, 60, (v) => change({ shadow: v })),
    el('div', { cls: 'p-row' }, hide, reset)]),
  ];
}
