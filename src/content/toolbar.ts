/**
 * The toolbar shown under the selected element in Edit Mode: two rows of controls, and one pop-out at a time with
 * more options (text, a colour's gradient, padding, border, opacity, moving). It only builds controls and reports
 * what is done with them; the editor (editor.ts) makes the changes and places it on the page.
 *
 * Sliders follow the panel's rules: each step is a preview (drawn at most once a frame), the change is kept once,
 * when the slider is let go.
 */
import { BEHAVIOR_FIELDS, BEHAVIOR_NAMES, fieldValue, withField, type Behavior, type BehaviorField } from '../shared/behaviors';
import { ALIGNS, alignOf, alignPatch, type Align } from '../shared/align';
import type { MoveMode, MoveStep, SelectionInfo } from '../shared/editorProtocol';
import { FONT_CATALOGUE, FONT_GROUPS, SYSTEM_FONTS, fontName, fontStack, matchFont } from '../shared/fonts';
import { GRADIENT_DIRECTIONS, currentGradient, gradientCss, gradientPatch, partnerOf, reverseGradient, type Gradient, type GradientUse } from '../shared/gradient';
import { gradientTrack, type GradientTrack } from '../shared/gradientTrack';

type Patch = Record<string, string | null>;
export type StackDir = 'above' | 'behind' | 'forward' | 'backward';

/** What the toolbar's controls do (the editor's side). */
export interface ToolbarActions {
  preview(patch: Patch): void;
  commit(patch: Patch, label: string): void;
  /** A setting of the selection's behaviour changed (null: take it off). */
  setBehavior(raw: Record<string, unknown> | null, label: string): void;
  /** "Only this one": the selected copy of a repeating element becomes an element of its own. */
  detachCopy(): void;
  selectSimilar(): void;
  selectOnly(): void;
  toggleLayers(): void;
  closeLayers(): void;
  /** Pointer down on the move button: a drag moves the selection, a click without moving calls onTap. */
  startMove(e: PointerEvent, onTap: () => void): void;
  setMoveMode(mode: MoveMode): void;
  moveStep(dir: MoveStep): void;
  unmove(): void;
  /** The element the selection overlaps most (its name), for stacking above or behind it. */
  overlapping(): string | null;
  stack(dir: StackDir): void;
  toggleHidden(): void;
  remove(): void;
  reset(): void;
  undo(): void;
  redo(): void;
  openOptions(): void;
  /** Pick elements on the page, or use the page with the normal mouse. */
  togglePicking(): void;
  /** The Move pop-out opened or closed: while open, the selected element itself can be dragged. */
  moveArmed(on: boolean): void;
  startBarDrag(e: PointerEvent): void;
  resetBarPlace(): void;
}

export interface ToolbarState {
  info: SelectionInfo;
  /** The Layers list: where the selection is in it, of how many (null: nothing else under the spot). */
  layers: { at: number; count: number; open: boolean } | null;
  moveMode: MoveMode;
  /** Clicks on the page pick elements (off: the page is used as usual). */
  picking: boolean;
}

/** What the panel's undo and redo would do (their titles; null: nothing). */
export interface History {
  undo: string | null;
  redo: string | null;
}

type Fly = 'text' | 'padding' | 'border' | 'opacity' | 'move' | 'behavior' | `gradient:${GradientUse}`;

// ------------------------------------------------------------------------------------------- icons

const ICONS: Record<string, string> = {
  grip: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  bolt: '<path d="M13 2.5L4.5 13.5h6.5l-1 8 8.5-11h-6.5z"/>',
  // the ordinary mouse pointer (use the page as usual), and the target (pick elements)
  pointer: '<path d="M6 3l12 6.5-5.2 1.6L10.6 17z"/><path d="M13 12l5 6"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
  move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  hide: '<path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 5 9 7a11 11 0 01-2.4 3.3M6.6 6.6C4.5 8 3 10.2 3 12c0 2 4 7 9 7a9.6 9.6 0 004.2-1"/>',
  show: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  reset: '<path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8M3 3v5h5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  more: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z"/>',
  left: '<path d="M4 6h16M4 12h10M4 18h13"/>',
  center: '<path d="M4 6h16M7 12h10M5.5 18h13"/>',
  right: '<path d="M4 6h16M10 12h10M7 18h13"/>',
  justify: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  smaller: '<path d="M4 18l4-10 4 10M5.5 14h5M15 12h6"/>',
  bigger: '<path d="M4 18l4-10 4 10M5.5 14h5M15 12h6M18 9v6"/>',
  type: '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>',
  fit: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 15l3-3 2 2 3-4 2 3"/>',
  border: '<rect x="4" y="4" width="16" height="16" rx="5"/><path d="M8 8h8v8H8z" stroke-dasharray="2 2"/>',
  padding: '<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
  opacity: '<path d="M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z"/>',
  // the pointer picks one; the boxes are the others like it (all of them, or only this one: the others dashed)
  similar: '<path d="M3 3l8 3.2-3.4 1.4L6.2 11z"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  single: '<path d="M3 3l8 3.2-3.4 1.4L6.2 11z"/><rect x="14" y="3" width="7" height="7" rx="1.5" stroke-dasharray="2 2"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke-dasharray="2 2"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke-dasharray="2 2"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  flow: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><rect x="4" y="15" width="16" height="5" rx="1.5"/><path d="M2 12h20" stroke-dasharray="2 2.5"/>',
  free: '<rect x="4" y="4" width="10" height="10" rx="1.5" stroke-dasharray="2.5 2"/><rect x="10" y="10" width="10" height="10" rx="1.5"/>',
  front: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 012-2h10"/>',
  back: '<rect x="4" y="4" width="12" height="12" rx="2"/><path d="M20 8v10a2 2 0 01-2 2H8"/>',
  clear: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M5 19L19 5"/>',
  gradient: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 9h16M4 14h16" stroke-opacity=".55"/><path d="M4 19h16" stroke-opacity=".25"/>',
  swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  outBox: '<rect x="3" y="9" width="12" height="12" rx="2"/><path d="M13 3h8v8M21 3l-8 8"/>',
  inBox: '<rect x="9" y="3" width="12" height="12" rx="2"/><path d="M3 21l8-8M3 13v8h8"/>',
};

export const svg = (name: string, size = 18) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;

// ------------------------------------------------------------------------------------------- styles

export const TOOLBAR_STYLE = `
/* as wide as its two rows wherever it sits (never narrower near the window edge, which made it wrap and regrow) */
.bar { position: fixed; display: none; grid-template-columns: auto 1fr; align-items: stretch; gap: 0 4px; padding: 5px; border-radius: 14px; background: #fffaf6; border: 2px solid #9d86c6; box-shadow: 0 0 0 1px rgba(255,255,255,.9), 0 8px 26px rgba(60,40,80,.24); pointer-events: auto; font: 500 13px/1 'Figtree', system-ui, sans-serif; color: #2b2631; width: max-content; max-width: calc(100vw - 12px); box-sizing: border-box; }
/* dragged back to its own spot under the selection: let go, it follows the selection again */
.bar.home { border-color: #2f9e6e; box-shadow: 0 0 0 3px rgba(47,158,110,.25), 0 8px 26px rgba(60,40,80,.24); }
.bar .rows { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.bar .row { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 2px; }
.bar .row + .row { border-top: 1px solid #efe6dc; padding-top: 3px; }
.bar button, .fly button { all: unset; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 34px; height: 34px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; cursor: pointer; color: #2b2631; font: 700 12.5px/1 'Figtree', system-ui, sans-serif; white-space: nowrap; }
.bar button:hover, .fly button:hover { background: #f0eaf8; color: #7a5ea8; }
.bar button:focus-visible, .fly button:focus-visible { outline: 2px solid #b9a6dd; outline-offset: -1px; }
.bar button[disabled], .fly button[disabled] { opacity: .35; cursor: default; background: none; color: #2b2631; }
.bar button[aria-expanded=true], .bar button[aria-pressed=true], .fly button[aria-pressed=true] { background: #ece4f7; color: #5b4386; }
.bar button.grip { grid-row: 1 / span 2; min-width: 22px; width: 22px; height: auto; padding: 0; color: #9a90a3; cursor: grab; border-radius: 8px; }
.bar button.grip:active { cursor: grabbing; }
.bar button.wide { padding: 0 9px; }
.bar .sep { width: 1px; height: 22px; background: #e7ddd3; margin: 0 4px; }
.bar .count { padding: 0 6px; font: 600 12.5px/1 'Figtree', system-ui, sans-serif; color: #7a5ea8; white-space: nowrap; }
.bar .colour { display: inline-flex; align-items: center; gap: 1px; padding: 0 2px; }
.bar .colour button { min-width: 26px; width: 26px; padding: 0; }
input[type=color] { all: unset; width: 30px; height: 30px; border-radius: 8px; cursor: pointer; box-sizing: border-box; border: 1px solid #ddd2c7; }
input[type=color]::-webkit-color-swatch-wrapper { padding: 2px; } input[type=color]::-webkit-color-swatch { border: none; border-radius: 6px; }
/* a gradient swatch: the same square as a colour field (also inside .colour, where buttons are narrower) */
.bar .colour .swatch-grad, .fly .colour .swatch-grad { width: 30px; min-width: 30px; height: 30px; padding: 2px; border-radius: 8px; box-sizing: border-box; border: 1px solid #ddd2c7; background: var(--grad) content-box; background-clip: content-box; cursor: pointer; }
.bar .colour .swatch-grad:hover, .fly .colour .swatch-grad:hover { background: var(--grad) content-box; border-color: #b9a6dd; }
.fly { position: fixed; display: none; flex-direction: column; gap: 9px; width: 290px; max-width: calc(100vw - 12px); max-height: min(420px, calc(100vh - 12px)); overflow-y: auto; box-sizing: border-box; padding: 10px 12px 12px; border-radius: 14px; background: #fffaf6; border: 2px solid #9d86c6; box-shadow: 0 10px 30px rgba(60,40,80,.24); pointer-events: auto; font: 500 13px/1.3 'Figtree', system-ui, sans-serif; color: #2b2631; }
.fly.open { display: flex; }
/* Move: one slim row of icons under the Edit Bar */
.fly.ribbon { flex-direction: row; align-items: center; gap: 2px; width: max-content; max-width: calc(100vw - 12px); padding: 4px 5px; overflow: visible; }
.fly .sep { width: 1px; height: 22px; background: #e7ddd3; margin: 0 3px; flex: none; }
.fly .head { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; font-weight: 700; color: #6c6475; letter-spacing: .02em; }
.fly .head button { min-width: 26px; height: 26px; }
.fly .sub { font-size: 11px; font-weight: 700; color: #9a90a3; margin-top: 2px; }
.fly .field { display: grid; grid-template-columns: 92px 1fr 44px; align-items: center; gap: 8px; }
.fly .field.wide { grid-template-columns: 92px 1fr; }
.fly .field > span:first-child { font-size: 12px; color: #6c6475; }
.fly .field output { font-size: 11.5px; color: #6c6475; text-align: right; font-variant-numeric: tabular-nums; }
.fly input[type=range] { width: 100%; margin: 0; accent-color: #7a5ea8; }
.fly select { font: 500 12.5px/1.2 'Figtree', system-ui, sans-serif; padding: 5px 6px; border-radius: 8px; border: 1px solid #ddd2c7; background: #fff; color: #2b2631; min-width: 0; width: 100%; }
.fly .seg { display: flex; flex-wrap: wrap; gap: 2px; padding: 2px; border-radius: 10px; background: #f4eee8; }
.fly .seg button { flex: 1; min-width: 30px; height: 30px; font-weight: 600; font-size: 12px; }
.fly .seg button[aria-pressed=true] { background: #fff; color: #5b4386; box-shadow: 0 1px 3px rgba(60,40,80,.16); }
.fly .btns { display: flex; flex-wrap: wrap; gap: 4px; }
.fly .btns button { height: 30px; padding: 0 9px; border: 1px solid #e7ddd3; background: #fff; font-weight: 600; font-size: 12px; }
.fly .colour { display: flex; align-items: center; gap: 4px; }
.fly .colour button { min-width: 30px; width: 30px; height: 30px; padding: 0; }
.fly .note { font-size: 11.5px; color: #8a8191; }
/* what it does: the chip, and its settings (label above the field) */
.bar button.chip { color: #7a5ea8; }
/* one copy of a repeating element: how many, and All of them / Only this one */
.bar .repeats { display: inline-flex; align-items: center; gap: 4px; }
.bar .repeats .seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 10px; background: #f4eee8; }
.bar .repeats .seg button { height: 28px; min-width: 0; padding: 0 8px; font-weight: 600; font-size: 12px; }
.bar .repeats .seg button[aria-pressed=true] { background: #fff; color: #5b4386; box-shadow: 0 1px 3px rgba(60,40,80,.16); }
.fly .bfield { display: flex; flex-direction: column; gap: 4px; }
.fly .bfield > span:first-child { font-size: 12px; color: #6c6475; }
.fly .bfield input, .fly .bfield textarea { font: 500 12.5px/1.3 'Figtree', system-ui, sans-serif; padding: 6px 8px; border-radius: 8px; border: 1px solid #ddd2c7; background: #fff; color: #2b2631; box-sizing: border-box; width: 100%; min-width: 0; }
.fly .bfield textarea { resize: vertical; min-height: 56px; }
.fly .bfield .part { font-weight: 600; overflow-wrap: anywhere; }
.fly .bcheck { display: flex; align-items: center; gap: 8px; font-size: 12.5px; cursor: pointer; }
.fly .bcheck input { accent-color: #7a5ea8; width: 16px; height: 16px; margin: 0; }
`;

// ------------------------------------------------------------------------------------------- the toolbar

/** rgb()/rgba() -> #rrggbb for colour inputs (see-through shows as white). */
export function toHex(css: string): string {
  if (/^#[0-9a-f]{6}$/i.test(css)) return css;
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(css);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return '#ffffff';
  return '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('');
}

const px = (v: string) => Math.round(parseFloat(v) || 0);
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export class Toolbar {
  readonly el = el('div', 'bar');
  readonly fly = el('div', 'fly');
  private openFly: Fly | null = null;
  private state: ToolbarState | null = null;
  private undoBtn: HTMLButtonElement | null = null;
  private redoBtn: HTMLButtonElement | null = null;
  private pickBtn: HTMLButtonElement | null = null;
  private history: History = { undo: null, redo: null };
  /** What a colour was before "see-through" (by element and property): pressing it again brings that back. */
  private beforeClear = new Map<string, Patch>();
  /** The open gradient pop-out's colour bar, and which pop-out it is in. */
  private track: GradientTrack | null = null;
  private trackFor: Fly | null = null;

  constructor(private act: ToolbarActions) {
    this.el.setAttribute('role', 'toolbar');
    this.el.setAttribute('aria-label', 'Edit the selected element');
    this.fly.setAttribute('role', 'dialog');
    // one open thing at a time: any other control, or a blank part of the toolbar, closes the Layers list and the
    // open pop-out (the control that opened it toggles it; the grip only moves the toolbar)
    this.el.addEventListener(
      'pointerdown',
      (e) => {
        const t = e.target as Element;
        // the grip only moves the bar; undo and redo keep what is open (an undone move stays in move mode)
        if (t.closest?.('.grip, [data-keep-open]')) return;
        if (!t.closest?.('.layers-btn')) this.act.closeLayers();
        if (this.openFly && (t.closest?.('[data-fly]') as HTMLElement | null)?.dataset.fly !== this.openFly) this.closeFly();
      },
      true,
    );
    this.fly.addEventListener('pointerdown', () => this.act.closeLayers(), true);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !this.openFly) return;
      e.preventDefault();
      e.stopPropagation();
      const opener = this.el.querySelector<HTMLElement>(`[data-fly="${this.openFly}"]`);
      this.closeFly();
      opener?.focus();
    };
    this.el.addEventListener('keydown', esc);
    this.fly.addEventListener('keydown', esc);
  }

  get flyOpen(): boolean {
    return !!this.openFly;
  }

  /** Opens the Move ribbon (move mode from the side panel). */
  openMove(): void {
    if (this.openFly !== 'move') this.toggleFly('move', true);
  }

  closeFly(): void {
    if (!this.openFly) return;
    if (this.openFly === 'move') this.act.moveArmed(false);
    this.openFly = null;
    this.fly.classList.remove('open');
    this.fly.textContent = '';
    this.track = null;
    this.trackFor = null;
    for (const b of this.el.querySelectorAll('[data-fly]')) b.setAttribute('aria-expanded', 'false');
  }

  /** Picking switched (here or in the panel): the button shows what a click switches to. */
  setPicking(on: boolean): void {
    if (this.state) this.state = { ...this.state, picking: on };
    const b = this.pickBtn;
    if (!b) return;
    // it shows what a click switches to: the mouse (use the page as usual), or the target (pick again)
    b.innerHTML = svg(on ? 'pointer' : 'target');
    b.title = on ? 'Use your normal mouse: the page works as usual (a selection stays)' : 'Pick elements on the page again';
    b.setAttribute('aria-label', b.title);
  }

  setHistory(h: History): void {
    this.history = h;
    for (const [b, title, fallback] of [[this.undoBtn, h.undo, 'Nothing to undo'], [this.redoBtn, h.redo, 'Nothing to redo']] as const) {
      if (!b) continue;
      b.disabled = !title;
      b.title = title ?? fallback;
      b.setAttribute('aria-label', b.title);
    }
  }

  /** Under the toolbar, or above it when there is no room. */
  placeFly(): void {
    if (!this.openFly) return;
    const b = this.el.getBoundingClientRect();
    const w = this.fly.offsetWidth;
    const h = this.fly.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let top = b.bottom + 6;
    if (top + h > vh - 6) top = b.top - h - 6 >= 6 ? b.top - h - 6 : Math.max(6, vh - h - 6);
    this.fly.style.left = `${Math.min(Math.max(6, b.left), Math.max(6, vw - w - 6))}px`;
    this.fly.style.top = `${top}px`;
  }

  build(state: ToolbarState): void {
    this.state = state;
    const { info } = state;
    this.el.textContent = '';
    const grip = this.button('grip', 'Drag to move the Edit Bar (drag it back under the element, double-click, or hide and show it: it follows the element again)');
    grip.classList.add('grip');
    grip.addEventListener('pointerdown', (e) => this.act.startBarDrag(e));
    grip.addEventListener('dblclick', () => this.act.resetBarPlace());
    const rows = el('div', 'rows');
    const top = el('div', 'row');
    const bottom = el('div', 'row');
    rows.append(top, bottom);
    this.el.append(grip, rows);

    // row 1: what is selected, then how it looks
    if (state.layers) {
      const b = this.button('layers', 'Layers: everything under the spot you clicked', () => this.act.toggleLayers(), `<span>Layers · ${state.layers.at + 1} of ${state.layers.count}</span>`);
      b.classList.add('layers-btn', 'wide');
      b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-expanded', String(state.layers.open));
      top.append(b);
    }
    if (info.multi) {
      top.append(this.button('single', 'Only this one', () => this.act.selectOnly()));
      top.append(el('span', 'count', info.multi.group ? `All ${info.multi.count} like this` : `${info.multi.count} selected`));
    } else {
      const b = this.button('similar', info.similar ? `Select all ${info.similar.count} like this` : 'No similar elements', () => this.act.selectSimilar());
      b.disabled = !info.similar;
      top.append(b);
    }
    top.append(el('span', 'sep'));
    this.looks(top, info);
    if (info.repeats && !info.multi) top.append(el('span', 'sep'), this.repeatsChip(info.repeats));
    if (info.editBehavior && !info.multi) {
      const name = BEHAVIOR_NAMES[info.editBehavior.type];
      const chip = this.flyButton('bolt', 'behavior', `What it does: ${name}`);
      chip.classList.add('wide', 'chip');
      chip.append(el('span', '', name));
      top.append(el('span', 'sep'), chip);
    }

    // row 2: where it is, whether it shows, history
    const move = this.button('move', 'Move: drag it, or click for more (while open, the element itself can be dragged)');
    move.dataset.fly = 'move';
    move.setAttribute('aria-haspopup', 'dialog');
    move.setAttribute('aria-expanded', String(this.openFly === 'move'));
    move.disabled = !info.caps.move;
    move.addEventListener('pointerdown', (e) => {
      if (!move.disabled) this.act.startMove(e, () => this.toggleFly('move'));
    });
    move.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.toggleFly('move');
      }
    });
    const hiddenNow = info.editCss.visibility === 'hidden' || info.editCss.display === 'none';
    const hide = this.button(hiddenNow ? 'show' : 'hide', hiddenNow ? 'Show it again' : 'Hide', () => this.act.toggleHidden());
    hide.disabled = !info.caps.hide;
    const trash = this.button('trash', 'Delete', () => this.act.remove());
    trash.disabled = !info.caps.hide;
    this.undoBtn = this.button('undo', '', () => this.act.undo());
    this.redoBtn = this.button('redo', '', () => this.act.redo());
    this.undoBtn.dataset.keepOpen = '';
    this.redoBtn.dataset.keepOpen = '';
    this.setHistory(this.history);
    const resettable = (info.multi ? info.multi.bases : [{ editId: info.editId }]).some((b) => b.editId);
    const reset = this.button('reset', info.multi ? 'Reset the selected elements' : 'Reset this element', () => this.act.reset());
    reset.disabled = !resettable;
    const more = this.button('more', 'More options in the side panel', () => this.act.openOptions());
    this.pickBtn = this.button('pointer', '', () => this.act.togglePicking());
    this.setPicking(state.picking);
    bottom.append(move, hide, trash, el('span', 'sep'), this.undoBtn, this.redoBtn, reset, el('span', 'sep'), more, this.pickBtn);

    // an open pop-out shows the new values (or closes when it no longer applies)
    if (this.openFly && this.flyFits(this.openFly)) this.renderFly();
    else this.closeFly();
  }

  /** The controls for how it looks, by kind. */
  private looks(row: HTMLElement, info: SelectionInfo): void {
    const k = info.kind;
    const c = info.computed;
    // the text controls only once there are words to style (an empty button is styled like a box until then)
    if ((k === 'text' || k === 'heading' || k === 'link' || k === 'button' || k === 'field') && info.words !== false) {
      const fs = parseFloat(c['font-size']) || 16;
      row.append(this.flyButton('type', 'text', 'Text: font, size, spacing, style'));
      row.append(this.button('smaller', 'Smaller text', () => this.act.commit({ 'font-size': `${Math.max(6, Math.round(fs * 0.9))}px` }, 'Smaller text')));
      row.append(this.button('bigger', 'Bigger text', () => this.act.commit({ 'font-size': `${Math.round(fs * 1.1)}px` }, 'Bigger text')));
      const bold = this.button('bold', 'Bold', () => this.act.commit({ 'font-weight': Number(c['font-weight']) >= 600 ? '400' : '700' }, 'Bold'));
      bold.setAttribute('aria-pressed', String(Number(c['font-weight']) >= 600));
      row.append(bold);
      row.append(this.colour('Text colour', 'color', 'text'));
      if (k === 'button' || k === 'field') row.append(this.colour('Background', 'background-color', 'background'));
      row.append(this.flyButton('border', 'border', 'Border and corners'));
    } else if (k === 'image' || k === 'video') {
      const fits = ['cover', 'contain', 'fill'];
      if (info.caps.image) row.append(this.button('fit', `Fit (now ${c['object-fit']})`, () => this.act.commit({ 'object-fit': fits[(fits.indexOf(c['object-fit']) + 1) % 3] }, 'Fit')));
      row.append(this.flyButton('border', 'border', 'Border and corners'));
      row.append(this.flyButton('opacity', 'opacity', 'Opacity'));
    } else if (k === 'decoration') {
      row.append(this.colour('Background', 'background-color', 'background'));
      row.append(this.flyButton('opacity', 'opacity', 'Opacity'));
    } else {
      row.append(this.colour('Background', 'background-color', 'background'));
      const pad = this.flyButton('padding', 'padding', 'Padding');
      pad.disabled = k === 'page';
      row.append(pad);
      if (k !== 'page') row.append(this.flyButton('border', 'border', 'Border and corners'));
      row.append(this.flyButton('opacity', 'opacity', 'Opacity'));
    }
  }

  private align(a: Align): void {
    const info = this.state!.info;
    this.act.commit(alignPatch(info.computed, a, info.editCss), 'Alignment');
  }

  // ---- controls

  private button(icon: string, title: string, onClick?: () => void, extra = ''): HTMLButtonElement {
    const b = el('button');
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = svg(icon) + extra;
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  private flyButton(icon: string, fly: Fly, title: string): HTMLButtonElement {
    const b = this.button(icon, title, () => this.toggleFly(fly));
    b.dataset.fly = fly;
    b.setAttribute('aria-haspopup', 'dialog');
    b.setAttribute('aria-expanded', String(this.openFly === fly));
    return b;
  }

  private val = (p: string): string => this.state?.info.editCss[p] ?? this.state?.info.computed[p] ?? '';

  /**
   * A colour: the colour itself (or its gradient), see-through in one click (a second click brings back what it was),
   * and its gradient.
   */
  private colour(label: string, prop: string, use: GradientUse): HTMLElement {
    const wrap = el('span', 'colour');
    const g = currentGradient(use, this.val);
    const current = prop === 'border-color' ? this.val('border-top-color') : this.val(prop);
    const fly: Fly = `gradient:${use}`;
    if (g) {
      // a gradient: its swatch (the same size as a colour's) opens its editor
      const sw = el('button', 'swatch-grad');
      sw.style.setProperty('--grad', gradientCss({ ...g, kind: 'linear', angle: 135 }));
      sw.title = `${label}: gradient (click to edit)`;
      sw.setAttribute('aria-label', sw.title);
      sw.dataset.fly = fly;
      sw.addEventListener('click', () => this.toggleFly(fly));
      wrap.append(sw);
    } else {
      wrap.append(this.colourInput(label, toHex(current), (hex) => this.solid(use, prop, hex)));
    }
    const key = `${this.state!.info.id}|${prop}`;
    const seeThrough = !g && isClear(current);
    const clear = this.button('clear', seeThrough ? `${label}: bring the colour back` : `${label}: see-through`, () => {
      if (seeThrough) {
        // what it was before (or, when not known, what the site has)
        this.act.commit(this.beforeClear.get(key) ?? { [prop]: null }, `${label}: colour back`);
        this.beforeClear.delete(key);
        return;
      }
      this.beforeClear.set(key, g ? { ...this.gradientPatchFor(use, g), [prop]: current } : { [prop]: current });
      this.act.commit({ ...this.noGradient(use), [prop]: 'transparent' }, `${label}: see-through`);
    });
    clear.setAttribute('aria-pressed', String(seeThrough));
    const grad = this.button('gradient', g ? `${label}: edit the gradient` : `${label}: make it a gradient`, () => {
      if (!g) this.act.commit(this.gradientPatchFor(use, startGradient(toHex(current))), `${label} gradient`);
      // a new gradient opens its editor; an existing one's button opens and closes it
      this.toggleFly(fly, !g);
    });
    grad.dataset.fly = fly;
    grad.setAttribute('aria-pressed', String(!!g));
    wrap.append(clear, grad);
    return wrap;
  }

  private colourInput(label: string, value: string, patch: (hex: string) => Patch): HTMLInputElement {
    const inp = el('input');
    inp.type = 'color';
    inp.title = label;
    inp.setAttribute('aria-label', label);
    inp.value = value;
    inp.addEventListener('input', () => this.act.preview(patch(inp.value)));
    inp.addEventListener('change', () => this.act.commit(patch(inp.value), label));
    return inp;
  }

  /** One colour (a gradient there is taken away). */
  private solid(use: GradientUse, prop: string, hex: string): Patch {
    return { ...(currentGradient(use, this.val) ? this.noGradient(use) : {}), [prop]: hex };
  }

  private noGradient(use: GradientUse): Patch {
    return use === 'text' ? { ...gradientPatch('text', null), ...NO_FIT } : gradientPatch(use, null);
  }

  /** A text gradient spans the words, not a box far wider than them. */
  private gradientPatchFor(use: GradientUse, g: Gradient): Patch {
    const info = this.state!.info;
    if (use !== 'text') return gradientPatch(use, g);
    const a = alignOf(info.computed['text-align']);
    const fit: Patch = info.textWidth ? { 'background-size': `${info.textWidth}px 100%`, 'background-repeat': 'no-repeat', 'background-position': a === 'center' ? 'center' : a === 'right' ? 'right' : 'left' } : NO_FIT;
    return { ...gradientPatch('text', g), ...fit };
  }

  // ---- pop-outs

  private toggleFly(f: Fly, open = false): void {
    if (this.openFly === f && !open) return this.closeFly();
    this.act.closeLayers();
    if ((this.openFly === 'move') !== (f === 'move')) this.act.moveArmed(f === 'move');
    this.openFly = f;
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-fly]')) b.setAttribute('aria-expanded', String(b.dataset.fly === f));
    this.renderFly();
    this.fly.classList.add('open');
    this.placeFly();
  }

  /** Whether a pop-out still applies to the selection (after a change, or another element picked). */
  private flyFits(f: Fly): boolean {
    const info = this.state!.info;
    if (f === 'move') return info.caps.move;
    if (f.startsWith('gradient:')) return !!currentGradient(f.slice(9) as GradientUse, this.val);
    return !!this.el.querySelector(`[data-fly="${f}"]`);
  }

  private renderFly(): void {
    const f = this.openFly;
    if (!f || !this.state) return;
    const scroll = this.fly.scrollTop;
    // the gradient's colour bar is kept (not rebuilt), so a circle being worked with keeps the focus
    const keep = this.track && this.trackFor === f ? this.track.el : null;
    if (!keep) {
      this.track = null;
      this.trackFor = null;
    }
    for (const c of [...this.fly.children]) if (c !== keep) c.remove();
    const titles: Record<string, string> = { behavior: 'What it does', text: 'Text', padding: 'Padding', border: 'Border and corners', opacity: 'Opacity', move: 'Move', 'gradient:background': 'Background gradient', 'gradient:text': 'Text gradient', 'gradient:border': 'Border gradient' };
    this.fly.setAttribute('aria-label', titles[f]);
    // Move is one slim row of icons (its words are in the tooltips); the others have a title and a close button
    this.fly.classList.toggle('ribbon', f === 'move');
    if (f !== 'move') {
      const head = el('div', 'head');
      head.append(el('span', '', titles[f]));
      head.append(this.button('chevron', 'Close', () => this.closeFly()));
      this.fly.prepend(head);
    }
    if (f === 'text') this.textFly();
    else if (f === 'padding') this.paddingFly();
    else if (f === 'border') this.borderFly();
    else if (f === 'opacity') this.fly.append(this.slider('Opacity', Math.round(opacityOf(this.val('opacity')) * 100), 0, 100, 1, (v) => ({ opacity: String(v / 100) }), (v) => `${v}%`));
    else if (f === 'move') this.moveFly();
    else if (f === 'behavior') this.behaviorFly();
    else this.gradientFly(f.slice(9) as GradientUse);
    this.fly.scrollTop = scroll;
    this.placeFly();
  }

  /**
   * One copy of a repeating element: how many show, and whose look a change reaches (all of them; "Only this one"
   * makes this copy an element of its own).
   */
  private repeatsChip(n: number): HTMLElement {
    const wrap = el('span', 'repeats');
    const label = el('span', 'count', `Repeats · ${n}`);
    label.title = 'One next to each element like this, also ones the page loads later';
    wrap.append(
      label,
      this.seg<'all' | 'one'>([['all', 'All of them'], ['one', 'Only this one']], 'all', (v) => {
        if (v === 'one') this.act.detachCopy();
      }),
    );
    return wrap;
  }

  /** What the element does: its settings (a change is checked again by the editor), and taking it off. */
  private behaviorFly(): void {
    const b = this.state!.info.editBehavior;
    if (!b) return;
    const name = BEHAVIOR_NAMES[b.type];
    const fields = BEHAVIOR_FIELDS[b.type];
    for (const f of fields) this.fly.append(this.behaviorField(b, f, (input) => this.act.setBehavior(withField(b, f, input), name)));
    if (!fields.length) this.fly.append(el('div', 'note', `${name}: nothing to set; how it looks is in its styles.`));
    const btns = el('div', 'btns');
    const off = el('button', '', 'Take it off');
    off.type = 'button';
    off.title = 'It stops doing this; the element stays';
    off.addEventListener('click', () => this.act.setBehavior(null, `${name} off`));
    btns.append(off);
    this.fly.append(btns);
  }

  private behaviorField(b: Behavior, f: BehaviorField, save: (input: string | boolean) => void): HTMLElement {
    const v = fieldValue(b, f);
    if (f.kind === 'bool') {
      const row = el('label', 'bcheck');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = v === true;
      box.addEventListener('change', () => save(box.checked));
      row.append(box, el('span', '', f.label));
      return row;
    }
    const row = el('label', 'bfield');
    row.append(el('span', '', f.label));
    if (f.kind === 'part') row.append(el('span', 'part', String(v) || 'Not found'));
    else if (f.kind === 'choice') row.append(this.seg(f.options ?? [], String(v), (x) => save(x)));
    else {
      const long = f.kind === 'long' || f.kind === 'lines';
      let input: HTMLInputElement | HTMLTextAreaElement;
      if (long) {
        input = el('textarea');
        input.rows = 3;
      } else {
        const one = el('input');
        one.type = f.kind === 'url' ? 'url' : f.kind === 'number' ? 'number' : f.kind === 'moment' ? 'datetime-local' : 'text';
        if (f.min !== undefined) one.min = String(f.min);
        if (f.max !== undefined) one.max = String(f.max);
        input = one;
      }
      input.value = String(v);
      input.addEventListener('change', () => save(input.value));
      row.append(input);
    }
    return row;
  }

  private field(label: string, control: HTMLElement, out?: HTMLElement): HTMLElement {
    const row = el('label', out ? 'field' : 'field wide');
    row.append(el('span', '', label), control);
    if (out) row.append(out);
    return row;
  }

  /** A slider: a preview while it moves, one change when let go. */
  private slider(label: string, value: number, min: number, max: number, step: number, patch: (v: number) => Patch, show: (v: number) => string = (v) => `${v}px`): HTMLElement {
    const r = el('input');
    r.type = 'range';
    r.min = String(min);
    r.max = String(max);
    r.step = String(step);
    r.value = String(Math.min(max, Math.max(min, value)));
    r.setAttribute('aria-label', label);
    const out = el('output', '', show(Number(r.value)));
    r.addEventListener('input', () => {
      out.textContent = show(Number(r.value));
      this.act.preview(patch(Number(r.value)));
    });
    r.addEventListener('change', () => this.act.commit(patch(Number(r.value)), label));
    return this.field(label, r, out);
  }

  private seg<T extends string>(options: [T, string, string?][], now: string, pick: (v: T) => void): HTMLElement {
    const s = el('div', 'seg');
    for (const [v, text, icon] of options) {
      const b = el('button');
      b.type = 'button';
      b.title = text;
      b.setAttribute('aria-label', text);
      b.setAttribute('aria-pressed', String(v === now));
      if (icon) b.innerHTML = svg(icon, 16);
      else b.textContent = text;
      b.addEventListener('click', () => pick(v));
      s.append(b);
    }
    return s;
  }

  private textFly(): void {
    const val = this.val;
    const font = el('select');
    font.setAttribute('aria-label', 'Font');
    const theme = el('option', '', 'As the theme has it');
    theme.value = '';
    font.append(theme);
    for (const [cat, name] of FONT_GROUPS) {
      const g = el('optgroup');
      g.label = name;
      for (const f of FONT_CATALOGUE.filter((x) => x.category === cat)) {
        const o = el('option', '', f.name);
        o.value = fontStack(f.name);
        o.style.fontFamily = o.value;
        g.append(o);
      }
      font.append(g);
    }
    const sys = el('optgroup');
    sys.label = 'System';
    for (const [css, name] of SYSTEM_FONTS) {
      const o = el('option', '', name);
      o.value = css;
      sys.append(o);
    }
    font.append(sys);
    const now = matchFont(val('font-family'));
    if (!now && this.state!.info.editCss['font-family'] === undefined) {
      // the site's own font, named
      theme.textContent = `As the site has it (${fontName(val('font-family'))})`;
    }
    font.value = now;
    font.addEventListener('change', () => this.act.commit({ 'font-family': font.value || null }, 'Font'));
    this.fly.append(this.field('Font', font));

    const weight = el('select');
    weight.setAttribute('aria-label', 'Weight');
    for (const [w, name] of [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']] as const) {
      const o = el('option', '', name);
      o.value = String(w);
      weight.append(o);
    }
    weight.value = String(Math.min(900, Math.max(300, Math.round(Number(val('font-weight')) / 100) * 100 || 400)));
    weight.addEventListener('change', () => this.act.commit({ 'font-weight': weight.value }, 'Weight'));
    this.fly.append(this.field('Weight', weight));

    const fs = parseFloat(val('font-size')) || 16;
    this.fly.append(this.slider('Size', Math.round(fs), 6, 120, 1, (v) => ({ 'font-size': `${v}px` })));
    const lh = val('line-height');
    const lhNow = lh === 'normal' || !lh ? 1.2 : /px$/.test(lh) ? parseFloat(lh) / fs : parseFloat(lh) || 1.2;
    this.fly.append(this.slider('Line height', Math.round(lhNow * 20) / 20, 0.8, 3, 0.05, (v) => ({ 'line-height': String(v) }), (v) => v.toFixed(2)));
    const ls = val('letter-spacing');
    this.fly.append(this.slider('Letter spacing', ls === 'normal' ? 0 : parseFloat(ls) || 0, -3, 20, 0.5, (v) => ({ 'letter-spacing': `${v}px` })));

    this.fly.append(el('div', 'sub', 'Align'));
    this.fly.append(this.seg(ALIGNS.map((a) => [a, `Align ${a}`, a] as [Align, string, string]), alignOf(val('text-align')), (a) => this.align(a)));

    this.fly.append(el('div', 'sub', 'Style'));
    const italic = val('font-style') === 'italic';
    const line = val('text-decoration-line');
    const styles = el('div', 'btns');
    const toggle = (text: string, on: boolean, patch: Patch, label: string) => {
      const b = el('button', '', text);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      b.addEventListener('click', () => this.act.commit(patch, label));
      styles.append(b);
    };
    const bold = Number(val('font-weight')) >= 600;
    toggle('Bold', bold, { 'font-weight': bold ? '400' : '700' }, 'Bold');
    toggle('Italic', italic, { 'font-style': italic ? 'normal' : 'italic' }, 'Italic');
    toggle('Underline', /underline/.test(line), { 'text-decoration': /underline/.test(line) ? 'none' : 'underline' }, 'Underline');
    toggle('Strike', /line-through/.test(line), { 'text-decoration': /line-through/.test(line) ? 'none' : 'line-through' }, 'Strike through');
    this.fly.append(styles);
    const cases = val('text-transform') || 'none';
    this.fly.append(
      this.seg(
        [
          ['none', 'As written'],
          ['uppercase', 'AA'],
          ['lowercase', 'aa'],
          ['capitalize', 'Aa Bb'],
        ],
        cases,
        (v) => this.act.commit({ 'text-transform': v }, 'Case'),
      ),
    );
  }

  private paddingFly(): void {
    const t = px(this.val('padding-top'));
    const l = px(this.val('padding-left'));
    this.fly.append(this.slider('All sides', Math.round((t + l) / 2), 0, 160, 1, (v) => ({ padding: `${v}px` })));
    this.fly.append(this.slider('Top & bottom', t, 0, 160, 1, (v) => ({ 'padding-top': `${v}px`, 'padding-bottom': `${v}px` })));
    this.fly.append(this.slider('Left & right', l, 0, 160, 1, (v) => ({ 'padding-left': `${v}px`, 'padding-right': `${v}px` })));
  }

  private borderFly(): void {
    const width = px(this.val('border-top-width'));
    const style = this.val('border-top-style') || 'none';
    const none = style === 'none' || style === 'hidden';
    // a width with no line style shows nothing: the first width also draws a solid line (and a line style, a width)
    this.fly.append(this.slider('Width', none ? 0 : width, 0, 24, 1, (v) => ({ 'border-width': `${v}px`, ...(none && v > 0 ? { 'border-style': 'solid' } : {}) })));
    this.fly.append(el('div', 'sub', 'Line'));
    this.fly.append(
      this.seg(
        [
          ['none', 'None'],
          ['solid', 'Solid'],
          ['dashed', 'Dashed'],
          ['dotted', 'Dotted'],
          ['double', 'Double'],
        ],
        none ? 'none' : style,
        (v) => this.act.commit({ 'border-style': v, ...(v !== 'none' && (none || width === 0) ? { 'border-width': v === 'double' ? '4px' : '2px' } : {}) }, 'Border line'),
      ),
    );
    this.fly.append(el('div', 'sub', 'Colour'));
    this.fly.append(this.colour('Border colour', 'border-color', 'border'));
    if (currentGradient('border', this.val)) this.fly.append(el('div', 'note', 'A gradient border has square corners.'));
    this.fly.append(el('div', 'sub', 'Corners'));
    const r = this.val('border-top-left-radius');
    this.fly.append(this.slider('Roundness', /%$/.test(r) ? 100 : px(r), 0, 100, 1, (v) => ({ 'border-radius': `${v}px` })));
    const shapes = el('div', 'btns');
    for (const [text, value] of [['Square', '0'], ['Pill', '999px'], ['Circle', '50%']]) {
      const b = el('button', '', text);
      b.type = 'button';
      b.addEventListener('click', () => this.act.commit({ 'border-radius': value }, `Corners: ${text.toLowerCase()}`));
      shapes.append(b);
    }
    this.fly.append(shapes);
  }

  private gradientFly(use: GradientUse): void {
    const g = currentGradient(use, this.val);
    if (!g) return;
    const set = (n: Gradient, what: string) => this.act.commit(this.gradientPatchFor(use, n), `Gradient ${what}`);
    const handlers = { onPreview: (n: Gradient) => this.act.preview(this.gradientPatchFor(use, n)), onChange: set };
    if (this.track && this.trackFor === `gradient:${use}`) {
      this.track.handle(handlers);
      this.track.set(g);
    } else {
      this.track = gradientTrack(g, handlers, use === 'text' ? 'Text gradient' : use === 'border' ? 'Border gradient' : 'Background gradient');
      this.trackFor = `gradient:${use}`;
      this.fly.append(this.track.el);
    }
    const row = el('div', 'btns');
    const swap = el('button', '', 'Reverse');
    swap.type = 'button';
    swap.title = 'Swap the colours around';
    swap.addEventListener('click', () => set(reverseGradient(g), 'reversed'));
    row.append(swap);
    this.fly.append(row);
    const dir = el('select');
    dir.setAttribute('aria-label', 'Direction');
    for (const [angle, name] of GRADIENT_DIRECTIONS) {
      const o = el('option', '', name);
      o.value = String(angle);
      dir.append(o);
    }
    const radial = el('option', '', 'From the centre');
    radial.value = 'radial';
    dir.append(radial);
    dir.value = g.kind === 'radial' ? 'radial' : String(Math.round(g.angle));
    dir.addEventListener('change', () => set(dir.value === 'radial' ? { ...g, kind: 'radial' } : { ...g, kind: 'linear', angle: Number(dir.value) }, 'direction'));
    this.fly.append(this.field('Direction', dir));
    const solid = el('div', 'btns');
    const b = el('button', '', 'Make it one colour');
    b.type = 'button';
    b.addEventListener('click', () => {
      const prop = use === 'background' ? 'background-color' : use === 'border' ? 'border-color' : 'color';
      this.act.commit({ ...this.noGradient(use), [prop]: toHex(g.stops[0]) }, 'Gradient off');
    });
    solid.append(b);
    this.fly.append(solid);
  }

  private moveFly(): void {
    const { info, moveMode } = this.state!;
    const layout = moveMode === 'layout' && info.move.canLayout;
    const row = this.fly;
    const sep = () => row.append(el('span', 'sep'));
    const icon = (name: string, title: string, onClick: () => void, pressed?: boolean) => {
      const b = this.button(name, title, onClick);
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
      row.append(b);
    };
    if (info.move.canLayout) {
      icon('flow', 'Move in the layout: drag it (or the element itself) between other things', () => this.act.setMoveMode('layout'), layout);
      icon('free', 'Move freely: drag it anywhere (a visual offset)', () => this.act.setMoveMode('free'), !layout);
      sep();
    }
    if (layout) {
      icon('up', 'Earlier: before the element before it', () => this.act.moveStep('earlier'));
      icon('down', 'Later: after the element after it', () => this.act.moveStep('later'));
      icon('outBox', 'Out of the box it is in', () => this.act.moveStep('out'));
      icon('inBox', 'Into the box before it', () => this.act.moveStep('in'));
      sep();
    }
    if (info.move.moved) {
      icon('reset', 'Put it back where it was', () => this.act.unmove());
      sep();
    }
    // in front or behind: of what it overlaps most, else one step
    const other = this.act.overlapping();
    if (other) {
      icon('front', `In front of the ${other}`, () => this.act.stack('above'));
      icon('back', `Behind the ${other}`, () => this.act.stack('behind'));
    } else {
      icon('front', 'One step towards the front', () => this.act.stack('forward'));
      icon('back', 'One step towards the back', () => this.act.stack('backward'));
    }
    sep();
    icon('close', 'Close (the element can no longer be dragged)', () => this.closeFly());
  }

}

/** An opacity value (0 stays 0; missing or unreadable: fully shown). */
const opacityOf = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
};

/** A colour that shows nothing (see-through). */
const isClear = (v: string) => v === 'transparent' || /^rgba\([^)]*[,/]\s*0(\.0+)?\)$/.test(v.trim());

const NO_FIT: Patch = { 'background-size': null, 'background-repeat': null, 'background-position': null };

/** A gradient to start from one colour (or a pleasant default when there is none). */
function startGradient(hex: string): Gradient {
  const a = hex && hex !== '#ffffff' ? hex : '#7a5ea8';
  return { kind: 'linear', angle: 135, stops: [a, partnerOf(a)] };
}
