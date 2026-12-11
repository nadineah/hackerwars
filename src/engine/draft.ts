/**
 * The design being made (spec §6, §7, §16): styles on groups, pictures placed on them, parts hidden, a stylesheet of
 * its own, and the brief. It is a value: every batch makes a new one (the one before is the rollback), and it compiles
 * to the element edits Edit Mode makes (shared/edits.ts), so everything the AI did can be picked, changed and undone
 * by hand in the editor, and a saved design needs neither the AI nor the sandbox to show again.
 *
 * Targets are kept by their selector (never by a scene's g-number, which lasts one revision).
 */
import { cleanValue, validateEdits, type Again, type EditTarget, type VarUse, type VisualEdit } from '../shared/edits';
import type { Checked } from './ops';
import { describe, LAYOUT_PROPS_WRITTEN, orderOf, type MoveTo } from './layout';
import type { Asset, GroupKind, Look, Placement, Problem, Scene, SceneGroup, Theme } from './types';

type Pseudo = '::before' | '::after';

export interface TargetRef {
  /** 'body' for the page itself. */
  selector: string;
  tag: string;
  kind: GroupKind;
  count: number;
  static?: boolean;
  free: Pseudo[];
  /** Other ways to find it, noted when the design was last saved (how many there were, selectors that found the same, where). */
  again?: Again;
}

export interface DraftStyle {
  ref: TargetRef;
  normal: Record<string, string>;
  hover: Record<string, string>;
  focus: Record<string, string>;
}

export interface Decoration {
  id: string;
  /** The session's picture (a2) and its stored token and size when it was placed. */
  asset: string;
  token: string;
  w: number;
  h: number;
  ref: TargetRef;
  placement: Placement;
  size?: string;
  dx?: string;
  dy?: string;
  opacity?: number;
  repeat?: boolean;
  fixed?: boolean;
  /** Which of the anchor's slots draws it (ornaments only). */
  pseudo?: Pseudo;
}

/** What the layout tools set on a part (layout.ts): only properties those tools write, each value built by them. */
export interface DraftLayout {
  ref: TargetRef;
  css: Record<string, string>;
  /** The tools that wrote it, in order (for the summary). */
  tools: string[];
}

/** One element placed elsewhere: the editor's own move (the same node; put back when the move is taken away). */
export interface DraftMove {
  ref: TargetRef;
  to: TargetRef;
  position: MoveTo;
}

export interface DraftState {
  v: 1;
  /** Counts applied batches. */
  revision: number;
  styles: DraftStyle[];
  decorations: Decoration[];
  hidden: TargetRef[];
  /** The layout tools' work (absent in drafts kept before the tools existed). */
  layout?: DraftLayout[];
  moves?: DraftMove[];
  css: string;
  theme: Theme;
  nextDecor: number;
  /** Machine-named variables of the site's that the page style sets, with what each coloured (noted when last saved). */
  vars?: Record<string, VarUse>;
}

export const emptyDraft = (): DraftState => ({ v: 1, revision: 0, styles: [], decorations: [], hidden: [], layout: [], moves: [], css: '', theme: {}, nextDecor: 1 });

/** Every selector the draft does something to. */
const selectorsOf = (state: DraftState): Set<string> => new Set([...state.styles.map((s) => s.ref.selector), ...state.decorations.map((d) => d.ref.selector), ...state.hidden.map((h) => h.selector), ...(state.layout ?? []).map((l) => l.ref.selector), ...(state.moves ?? []).map((m) => m.ref.selector)]);
/** Does the draft change the site's structure (anything the layout tools did)? */
export const hasStructure = (state: DraftState): boolean => state.hidden.length > 0 || (state.layout ?? []).length > 0 || (state.moves ?? []).length > 0 || state.decorations.some((d) => d.placement.startsWith('inline'));
/** The draft without the parts on these selectors. */
const without = (state: DraftState, lost: ReadonlySet<string>): DraftState => ({ ...state, styles: state.styles.filter((s) => !lost.has(s.ref.selector)), hidden: state.hidden.filter((h) => !lost.has(h.selector)), decorations: state.decorations.filter((d) => !lost.has(d.ref.selector)), layout: (state.layout ?? []).filter((l) => !lost.has(l.ref.selector)), moves: (state.moves ?? []).filter((m) => !lost.has(m.ref.selector)) });
/** The ids of the edits a selector's part of the draft compiles to. */
const idsFor = (state: DraftState, sel: string): string[] => [editIdFor(sel), editIdFor(`${sel}|::before`), editIdFor(`${sel}|::after`), editIdFor(`${sel}|move`), ...state.decorations.filter((d) => d.ref.selector === sel).map((d) => editIdFor(`${sel}|${d.id}`))];

/** Every selector the draft does something to or moves something next to (not the page itself). */
export const draftSelectors = (state: DraftState, tokens: NonNullable<Scene['tokens']> = []): string[] => {
  // (also the parts whose colour a machine-named variable gives, when the page style sets that variable)
  const set = state.styles.find((s) => s.ref.selector === 'body')?.normal ?? {};
  const coloured = tokens.filter((t) => t.fragile && t.name in set && t.on?.length).map((t) => t.on![0]);
  return [...new Set([...selectorsOf(state), ...(state.moves ?? []).map((m) => m.to.selector), ...coloured])].filter((s) => s !== 'body');
};

/**
 * The draft with what the page said about finding its parts again: for every part that is on the page now, how many
 * there are and the other selectors that find the same (a part that is not on this page keeps what it had); and for
 * the site's machine-named variables the page style sets, what each one coloured.
 */
export function withAnchors(state: DraftState, found: { at: string; ways: Record<string, { n: number; alts: string[] }> }, tokens: NonNullable<Scene['tokens']>): DraftState {
  const at = found.at.slice(0, 120);
  const note = <T extends TargetRef>(ref: T): T => {
    const w = found.ways[ref.selector];
    if (!w || ref.selector === 'body') return ref;
    return { ...ref, again: { n: w.n, ...(w.alts.length ? { alts: w.alts.slice(0, 4) } : {}), at } };
  };
  const set = state.styles.find((s) => s.ref.selector === 'body')?.normal ?? {};
  const vars: Record<string, VarUse> = {};
  for (const name of Object.keys(set)) {
    if (!name.startsWith('--')) continue;
    const t = tokens.find((x) => x.name === name && x.fragile && x.use && x.on?.length);
    if (t) vars[name] = { use: t.use!, on: t.on![0], ...(found.ways[t.on![0]]?.alts.length ? { alts: found.ways[t.on![0]].alts.slice(0, 3) } : {}) };
    else if (state.vars?.[name]) vars[name] = state.vars[name];
  }
  const { vars: _old, ...rest } = state;
  return {
    ...rest,
    styles: state.styles.map((s) => ({ ...s, ref: note(s.ref) })),
    decorations: state.decorations.map((d) => ({ ...d, ref: note(d.ref) })),
    hidden: state.hidden.map(note),
    layout: (state.layout ?? []).map((l) => ({ ...l, ref: note(l.ref) })),
    moves: (state.moves ?? []).map((m) => ({ ...m, ref: note(m.ref), to: note(m.to) })),
    ...(Object.keys(vars).length ? { vars } : {}),
  };
}

/** One element's selectors, strongest first: the one it goes by, then the other ways by name that found only it. */
const oneOf = (ref: TargetRef): string[] => [ref.selector, ...(ref.again?.n === 1 ? (ref.again.alts ?? []).filter((a) => !/ > /.test(a)) : [])].slice(0, 5);

export const PAGE_REF: TargetRef = { selector: 'body', tag: 'body', kind: 'page', count: 1, free: [] };

export const refOf = (g: SceneGroup): TargetRef => ({ selector: g.selector, tag: g.tag, kind: g.kind, count: g.count, ...(g.static ? { static: true } : {}), free: [...(g.free ?? [])] });

const isOrnament = (p: Placement) => p !== 'background' && !p.startsWith('inline');

/**
 * Applies a checked batch (ops.ts) to a draft and returns the new draft. `resolve` turns a batch's target (g3, page)
 * into what is kept. Picture edits are not done here (they make new pictures: the orchestrator does them first and
 * passes the assets as they are afterwards).
 */
export function applyBatch(state: DraftState, batch: Checked['batch'], resolve: (target: string) => TargetRef | null, assets: ReadonlyMap<string, Asset>, css?: string): { state: DraftState; problems: Problem[] } {
  const problems: Problem[] = [];
  const styles = state.styles.map((s) => ({ ...s, normal: { ...s.normal }, hover: { ...s.hover }, focus: { ...s.focus } }));
  let decorations = state.decorations.map((d) => ({ ...d }));
  let hidden = [...state.hidden];
  let layout = (state.layout ?? []).map((l) => ({ ...l, css: { ...l.css }, tools: [...l.tools] }));
  let moves = [...(state.moves ?? [])];
  let nextDecor = state.nextDecor;

  for (const op of batch.styles) {
    const ref = resolve(op.target);
    if (!ref) continue;
    let entry = styles.find((s) => s.ref.selector === ref.selector);
    if (!entry) styles.push((entry = { ref, normal: {}, hover: {}, focus: {} }));
    else entry.ref = ref;
    const set = entry[(op.look ?? 'normal') as Look];
    for (const [p, v] of Object.entries(op.css)) {
      if (v === null) delete set[p];
      else set[p] = v;
    }
  }
  for (const id of batch.detach) decorations = decorations.filter((d) => d.id !== id);
  for (const [i, op] of batch.attach.entries()) {
    const ref = resolve(op.target);
    const asset = assets.get(op.asset);
    if (!ref || !asset) continue;
    // the same id again replaces that decoration (moved, resized, another picture)
    const old = op.id ? decorations.find((d) => d.id === op.id) : undefined;
    if (old) decorations = decorations.filter((d) => d !== old);
    let pseudo: Pseudo | undefined;
    // On the page itself: a picture fixed in a corner of the window floats in front of the content (small, taking no
    // clicks), drawn by the page's own free pseudo-element; any other corner or edge is a layer of the page's
    // background. (Behind the content a picture is mostly hidden: sites paint their panels over the page.)
    const floats = ref.selector === 'body' && op.fixed === true && /-/.test(op.placement) && isOrnament(op.placement);
    if (isOrnament(op.placement) && (ref.selector !== 'body' || floats)) {
      const taken = new Set(decorations.filter((d) => d.ref.selector === ref.selector && d.pseudo).map((d) => d.pseudo));
      pseudo = (old?.pseudo && old.ref.selector === ref.selector ? old.pseudo : undefined) ?? ref.free.find((p) => !taken.has(p));
      // (the page with no slot left, or none of its own: the picture goes behind the content after all)
      if (!pseudo && !floats) {
        problems.push({ code: 'limit', at: `attach[${i}]`, why: 'That part already carries as many ornaments as it can (two): put this one on another part, or make it a background.' });
        if (old) decorations.push(old);
        continue;
      }
    }
    const id = op.id ?? `d${nextDecor++}`;
    if (op.id) nextDecor = Math.max(nextDecor, Number(op.id.slice(1)) + 1);
    decorations.push({ id, asset: op.asset, token: asset.token, w: asset.w, h: asset.h, ref, placement: op.placement, ...(op.size ? { size: op.size } : {}), ...(op.dx ? { dx: op.dx } : {}), ...(op.dy ? { dy: op.dy } : {}), ...(op.opacity !== undefined ? { opacity: op.opacity } : {}), ...(op.repeat ? { repeat: true } : {}), ...(op.fixed ? { fixed: true } : {}), ...(pseudo ? { pseudo } : {}) });
  }
  // the layout tools, in the order they were given
  for (const op of batch.layout) {
    const ref = resolve(op.target);
    if (!ref || ref.selector === 'body') continue;
    const sel = ref.selector;
    const entry = (): DraftLayout => {
      let e = layout.find((l) => l.ref.selector === sel);
      if (!e) layout.push((e = { ref, css: {}, tools: [] }));
      else e.ref = ref;
      if (!e.tools.includes(op.do)) e.tools.push(op.do);
      return e;
    };
    switch (op.do) {
      case 'hide':
        if (!hidden.some((h) => h.selector === sel)) hidden.push(ref);
        break;
      case 'show':
        hidden = hidden.filter((h) => h.selector !== sel);
        break;
      case 'reset':
        hidden = hidden.filter((h) => h.selector !== sel);
        layout = layout.filter((l) => l.ref.selector !== sel);
        moves = moves.filter((m) => m.ref.selector !== sel);
        break;
      case 'move': {
        const to = resolve(op.to);
        if (!to || to.selector === 'body') break;
        moves = [...moves.filter((m) => m.ref.selector !== sel), { ref, to, position: op.position }];
        break;
      }
      case 'reorder':
        entry().css.order = orderOf(op.position);
        break;
      case 'ungroup':
        entry().css.display = 'contents';
        break;
      default:
        Object.assign(entry().css, op.css);
    }
  }
  // (only what the tools write is ever kept here)
  for (const l of layout) for (const k of Object.keys(l.css)) if (!(LAYOUT_PROPS_WRITTEN as readonly string[]).includes(k)) delete l.css[k];
  layout = layout.filter((l) => Object.keys(l.css).length);
  // a picture that was edited has a new token: every place it is shown follows it
  for (const d of decorations) {
    const a = assets.get(d.asset);
    if (a && a.token !== d.token) Object.assign(d, { token: a.token, w: a.w, h: a.h });
  }
  const nextCss = css === undefined ? state.css : batch.replaceCss ? css : [state.css, css].filter((s) => s.trim()).join('\n');
  const theme: Theme = batch.theme ? { ...state.theme, ...batch.theme, ...(batch.theme.palette ? { palette: { ...(state.theme.palette ?? {}), ...batch.theme.palette } } : {}) } : state.theme;
  return { state: { v: 1, revision: state.revision + 1, styles: styles.filter((s) => Object.keys(s.normal).length || Object.keys(s.hover).length || Object.keys(s.focus).length), decorations, hidden, layout, moves, css: nextCss, theme, nextDecor, ...(state.vars ? { vars: state.vars } : {}) }, problems };
}

/** Takes decorations and style values off again (a safe fix, or the model's own correction by id). */
export function withoutParts(state: DraftState, fix: { detach?: string[]; unstyle?: { selector: string; look: Look; props: string[] }[] }): DraftState {
  const styles = state.styles.map((s) => ({ ...s, normal: { ...s.normal }, hover: { ...s.hover }, focus: { ...s.focus } }));
  for (const u of fix.unstyle ?? []) {
    const entry = styles.find((s) => s.ref.selector === u.selector);
    if (entry) for (const p of u.props) delete entry[u.look][p];
  }
  return { ...state, revision: state.revision + 1, styles: styles.filter((s) => Object.keys(s.normal).length || Object.keys(s.hover).length || Object.keys(s.focus).length), decorations: state.decorations.filter((d) => !(fix.detach ?? []).includes(d.id)) };
}

// ---- compiling to element edits -------------------------------------------------------------------------------

/** A stable edit id for a place in the design (so compiling again keeps the same edit). */
export function editIdFor(key: string): string {
  const hash = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
    return h.toString(16).padStart(8, '0');
  };
  return `e${hash(2166136261)}${hash(40503).slice(0, 4)}`;
}

const neg = (len: string): string => (len.startsWith('-') ? len.slice(1) : /^0(\D|$)/.test(len) ? len : `-${len}`);
const KIND_WORDS: Record<GroupKind, string> = { page: 'Page', header: 'Header', navigation: 'Navigation', sidebar: 'Sidebar', main: 'Main area', footer: 'Footer', surface: 'Surface', 'raised-surface': 'Pop-up', card: 'Card', heading: 'Heading', text: 'Text', 'muted-text': 'Small text', link: 'Link', button: 'Button', chip: 'Chip', search: 'Search', input: 'Field', icon: 'Icon', media: 'Picture', list: 'List', divider: 'Divider', other: 'Part' };
/** Kinds whose colour and type reach the words inside them (the editor's "words" targets). */
const WORDS = new Set<GroupKind>(['button', 'chip', 'link', 'heading', 'text', 'muted-text']);

const labelOf = (ref: TargetRef, more = ''): string => `${KIND_WORDS[ref.kind] ?? 'Part'}${ref.count > 1 ? ` (${ref.count} alike)` : ''}${more}`.slice(0, 80);

function targetOf(ref: TargetRef, pseudo?: Pseudo): EditTarget {
  if (ref.selector === 'body') return { selectors: ['body'], tag: 'body', ...(pseudo ? { pseudo } : {}) };
  return { selectors: [], tag: ref.tag, all: ref.selector, ...(pseudo ? { pseudo } : {}), ...(!pseudo && WORDS.has(ref.kind) ? { words: true as const } : {}), ...(ref.again ? { again: ref.again } : {}) };
}

/** An ornament's own CSS, built here (never taken from a model): it takes no room and ignores the pointer. */
export function ornamentCss(d: Decoration): Record<string, string> {
  const base: Record<string, string> = { content: '""', position: 'absolute', 'background-image': `url("${d.token}")`, 'background-repeat': 'no-repeat', 'background-position': 'center', 'background-size': 'contain', 'pointer-events': 'none', 'z-index': '1', ...(d.opacity !== undefined ? { opacity: String(d.opacity) } : {}) };
  const dx = d.dx ?? '0px';
  const dy = d.dy ?? '0px';
  const ratio = `${Math.max(1, d.w)} / ${Math.max(1, d.h)}`;
  // on the page itself: fixed in a corner of the window, in front of the content (it takes no clicks; the page
  // scrolls beneath it)
  if (d.ref.selector === 'body') {
    const [v, h] = d.placement.split('-');
    return { ...base, position: 'fixed', 'z-index': '2147482000', width: d.size ?? '160px', 'max-width': '34vw', 'max-height': '60vh', 'aspect-ratio': ratio, [v]: v === 'top' ? dy : neg(dy), [h]: h === 'left' ? dx : neg(dx) };
  }
  switch (d.placement) {
    case 'overlay':
      return { ...base, inset: '0', 'background-size': 'cover', 'border-radius': 'inherit', 'z-index': '0', opacity: String(d.opacity ?? 0.5) };
    case 'around': {
      const pad = neg(d.size ?? '12px');
      return { ...base, inset: pad, 'background-size': '100% 100%' };
    }
    case 'top':
    case 'bottom':
      return { ...base, left: '0', right: '0', height: d.size ?? '24px', [d.placement]: d.placement === 'top' ? dy : neg(dy), 'background-repeat': 'repeat-x', 'background-size': 'auto 100%' };
    case 'left':
    case 'right':
      return { ...base, top: '0', bottom: '0', width: d.size ?? '24px', [d.placement]: d.placement === 'left' ? dx : neg(dx), 'background-repeat': 'repeat-y', 'background-size': '100% auto' };
    default: {
      const [v, h] = d.placement.split('-');
      return { ...base, width: d.size ?? '64px', 'aspect-ratio': ratio, [v]: v === 'top' ? dy : neg(dy), [h]: h === 'left' ? dx : neg(dx) };
    }
  }
}

/** The layers of a part's background: the design's pictures on top, then whatever background-image its style gives. */
function backgroundCss(pictures: Decoration[], own: string | undefined): Record<string, string> {
  if (!pictures.length) return {};
  const layers = pictures.map((d) => {
    const attachment = d.fixed ? 'fixed' : 'scroll';
    const image = `url("${d.token}")`;
    const dx = d.dx ?? '0px';
    const dy = d.dy ?? '0px';
    // on the page: a picture standing in a corner of the window or page, or a strip along one of its edges, behind
    // the content (dx, dy as for ornaments: positive is right and down)
    if (d.placement === 'top' || d.placement === 'bottom') return { image, size: `auto ${d.size ?? '24px'}`, repeat: 'repeat-x', position: `left 0px ${d.placement} ${d.placement === 'top' ? dy : neg(dy)}`, attachment };
    if (d.placement === 'left' || d.placement === 'right') return { image, size: `${d.size ?? '24px'} auto`, repeat: 'repeat-y', position: `${d.placement} ${d.placement === 'left' ? dx : neg(dx)} top 0px`, attachment };
    if (d.placement !== 'background') {
      const [v, h] = d.placement.split('-');
      return { image, size: `${d.size ?? '160px'} auto`, repeat: 'no-repeat', position: `${h} ${h === 'left' ? dx : neg(dx)} ${v} ${v === 'top' ? dy : neg(dy)}`, attachment };
    }
    return { image, size: d.size ?? (d.repeat ? 'auto' : 'cover'), repeat: d.repeat ? 'repeat' : 'no-repeat', position: d.dx || d.dy ? `calc(50% + ${dx}) calc(50% + ${dy})` : 'center', attachment };
  });
  if (own && own !== 'none') layers.push({ image: own, size: 'auto', repeat: 'repeat', position: '0 0', attachment: 'scroll' });
  const join = (k: keyof (typeof layers)[number]) => layers.map((l) => l[k]).join(', ');
  return { 'background-image': join('image'), 'background-size': join('size'), 'background-repeat': join('repeat'), 'background-position': join('position'), ...(layers.some((l) => l.attachment === 'fixed') ? { 'background-attachment': join('attachment') } : {}) };
}

const cleaned = (css: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [p, v] of Object.entries(css)) {
    const c = cleanValue(p, v);
    if (c !== null) out[p] = c;
  }
  return out;
};

/**
 * The draft as element edits (and its stylesheet). Every edit is one Edit Mode could have made; ids are stable, so
 * compiling a changed draft changes only the edits that changed. `now` stamps them.
 */
export function compileDraft(state: DraftState, now = Date.now()): { edits: VisualEdit[]; css: string } {
  // the same check everything stored goes through: an edit it would drop is not one the page could show
  return { edits: validateEdits(rawEdits(state, now)), css: state.css };
}

/**
 * Would this draft lose something on its way to being saved? What is stored holds so many edits, and an edit so many
 * declarations; more is cut off without a word, which could be the very declaration a layout tool wrote. Also the
 * limit on decorations holds for the design as a whole, not for each batch. Returns why, or null.
 */
export function overflowOf(state: DraftState, foreign: VisualEdit[], maxDecorations: number): string | null {
  if (state.decorations.length > maxDecorations) return `A design holds at most ${maxDecorations} decorations (it would have ${state.decorations.length}): take some off first (detach), or reuse one.`;
  const raw = rawEdits(state, 0);
  const kept = new Map(validateEdits([...foreign.filter((e) => !raw.some((r) => r.id === e.id)), ...raw]).map((e) => [e.id, e]));
  const count = (e: VisualEdit) => Object.keys(e.css).length + Object.keys(e.hover ?? {}).length + Object.keys(e.focus ?? {}).length;
  for (const e of raw) {
    const k = kept.get(e.id);
    if (!k) return 'The design has more parts than can be saved: style groups rather than single elements, or take some work off first.';
    if (count(k) < count(e)) return `One part (${e.label}) would carry more declarations than can be saved (at most 40 each for its normal, hover and focus looks, layout included): set fewer properties on it.`;
  }
  return null;
}

function rawEdits(state: DraftState, now: number): VisualEdit[] {
  const edits: VisualEdit[] = [];
  const selectors = selectorsOf(state);
  for (const selector of selectors) {
    const style = state.styles.find((s) => s.ref.selector === selector);
    const here = state.decorations.filter((d) => d.ref.selector === selector);
    const hidden = state.hidden.find((h) => h.selector === selector);
    const laid = (state.layout ?? []).find((l) => l.ref.selector === selector);
    const move = (state.moves ?? []).find((m) => m.ref.selector === selector);
    const ref = style?.ref ?? here[0]?.ref ?? hidden ?? laid?.ref ?? move!.ref;
    const ornaments = here.filter((d) => d.pseudo && isOrnament(d.placement));
    const backgrounds = here.filter((d) => d.placement === 'background' || (selector === 'body' && !d.pseudo && isOrnament(d.placement)));
    const normal = cleaned({
      ...(style?.normal ?? {}),
      ...backgroundCss(backgrounds, style?.normal['background-image']),
      // an ornament is placed against its part: a part that is not a positioning box becomes one
      ...(ornaments.length && ref.static && !style?.normal.position ? { position: 'relative' } : {}),
      // the layout tools' own declarations, then hiding (which wins)
      ...(laid?.css ?? {}),
      ...(hidden ? { display: 'none' } : {}),
    });
    const hover = cleaned(style?.hover ?? {});
    const focus = cleaned(style?.focus ?? {});
    if (Object.keys(normal).length || Object.keys(hover).length || Object.keys(focus).length) {
      edits.push({ id: editIdFor(selector), target: targetOf(ref), label: labelOf(ref), origin: 'site', css: normal, ...(Object.keys(hover).length ? { hover } : {}), ...(Object.keys(focus).length ? { focus } : {}), ...(selector === 'body' && state.vars && Object.keys(state.vars).some((v) => v in normal) ? { vars: Object.fromEntries(Object.entries(state.vars).filter(([v]) => v in normal)) } : {}), updatedAt: now, by: 'claude', colourBy: 'claude' });
    }
    // an element placed elsewhere: the editor's own move, on the one element the selector finds
    if (move && !hidden) {
      edits.push({ id: editIdFor(`${selector}|move`), target: { selectors: oneOf(ref), tag: ref.tag }, label: labelOf({ ...ref, count: 1 }, ' (moved)'), origin: 'site', css: {}, move: { to: { selectors: oneOf(move.to), tag: move.to.tag }, position: move.position }, updatedAt: now, by: 'claude' });
    }
    for (const d of ornaments) {
      edits.push({ id: editIdFor(`${selector}|${d.pseudo}`), target: targetOf(ref, d.pseudo), label: labelOf(ref, ' ornament'), origin: 'site', css: cleaned(ornamentCss(d)), updatedAt: now, by: 'claude' });
    }
    for (const d of here.filter((x) => x.placement.startsWith('inline'))) {
      const css = cleaned({ display: 'block', width: d.size ?? '160px', 'max-width': '100%', 'max-height': '180px', 'aspect-ratio': `${Math.max(1, d.w)} / ${Math.max(1, d.h)}`, 'background-image': `url("${d.token}")`, 'background-size': 'contain', 'background-position': 'center', 'background-repeat': 'no-repeat', 'pointer-events': 'none', margin: '8px auto', ...(d.opacity !== undefined ? { opacity: String(d.opacity) } : {}) });
      edits.push({ id: editIdFor(`${selector}|${d.id}`), target: { selectors: oneOf(ref), tag: ref.tag }, label: 'Added image', origin: 'site', css, insert: { kind: 'image', position: d.placement === 'inline-before' ? 'before' : 'after' }, updatedAt: now, by: 'claude' });
    }
  }
  return edits;
}

/** The ids the draft compiles to (the engine's own edits among a design's). */
export const ownEditIds = (state: DraftState): Set<string> => new Set(compileDraft(state, 0).edits.map((e) => e.id));

/** A value as text with its keys in one order at every depth: the same data reads the same however it was stored. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}
/**
 * Are two edits the same edit (whenever they were stamped, whatever they are labelled)? Compared by what they hold,
 * never by the order of their keys: the browser's storage hands objects back with their keys in an order of its own.
 */
const same = (a: VisualEdit, b: VisualEdit): boolean => canonical({ ...a, updatedAt: 0, label: '' }) === canonical({ ...b, updatedAt: 0, label: '' });

/**
 * A kept draft against the design as it is saved now. A hand change always wins: a part of the draft whose edit was
 * changed or removed since (in Edit Mode, by going back a version) is dropped from the draft, and the edit as it is now
 * is the person's. Returns the draft that still holds, and the edits that are not the engine's (kept untouched).
 */
export function reconcile(state: DraftState, saved: VisualEdit[]): { state: DraftState; foreign: VisualEdit[] } {
  const compiled = compileDraft(state, 0).edits;
  const byId = new Map(saved.map((e) => [e.id, e]));
  const stale = new Set(compiled.filter((e) => !byId.has(e.id) || !same(e, byId.get(e.id)!)).map((e) => e.id));
  // a part with any edit changed by hand goes to the person whole (its other edits stay on the page as theirs)
  const lost = new Set<string>();
  for (const sel of selectorsOf(state)) if (idsFor(state, sel).some((id) => stale.has(id))) lost.add(sel);
  const next: DraftState = lost.size ? without(state, lost) : state;
  const own = ownEditIds(next);
  return { state: next, foreign: saved.filter((e) => !own.has(e.id)) };
}

/**
 * The edits to save when a session ends, against the design as it is saved NOW. The session began from `start`; the
 * person may have changed things by hand while it ran. Their change always wins: an edit that was the engine's own at
 * the start and is different now (changed, or deleted) was touched by hand, so the draft lets go of that part and the
 * edit stays as the person left it. Everything else that is the person's is kept; the engine's own edits are replaced
 * by the draft's. Returns the edits and the draft as it then stands (what is kept with the design).
 */
export function settleEdits(state: DraftState, start: VisualEdit[], latest: VisualEdit[], ownAtStart: ReadonlySet<string>, now = Date.now()): { edits: VisualEdit[]; css: string; state: DraftState } {
  const was = new Map(start.map((e) => [e.id, e]));
  const is = new Map(latest.map((e) => [e.id, e]));
  const touched = new Set([...ownAtStart].filter((id) => was.has(id) && (!is.has(id) || !same(was.get(id)!, is.get(id)!))));
  let next = state;
  if (touched.size) {
    const lost = new Set<string>();
    for (const sel of selectorsOf(state)) if (idsFor(state, sel).some((id) => touched.has(id))) lost.add(sel);
    next = without(state, lost);
  }
  const { edits, css } = compileDraft(next, now);
  const own = new Set(edits.map((e) => e.id));
  // kept: everything saved now, except what the draft writes itself, and except the engine's own older edits that
  // nobody touched (the draft no longer has them: it took them off)
  const kept = latest.filter((e) => !own.has(e.id) && !(ownAtStart.has(e.id) && !touched.has(e.id)));
  return { edits: validateEdits([...kept, ...edits]), css, state: next };
}

/** The design's edits to save: the person's own, then the engine's (as compiled now). */
export function mergedEdits(state: DraftState, foreign: VisualEdit[], now = Date.now()): { edits: VisualEdit[]; css: string } {
  const { edits, css } = compileDraft(state, now);
  const own = new Set(edits.map((e) => e.id));
  return { edits: validateEdits([...foreign.filter((e) => !own.has(e.id)), ...edits]), css };
}

/** The draft in a few lines, for the model (`name` gives a selector's group name in the scene now). */
export function draftSummary(state: DraftState, name: (selector: string) => string | undefined): string {
  const n = (ref: TargetRef) => (ref.selector === 'body' ? 'page' : name(ref.selector) ?? `(${ref.selector.slice(0, 40)}: not on this page now)`);
  const lines: string[] = [];
  if (state.theme.concept || state.theme.palette) lines.push(`theme: ${state.theme.concept ?? ''}${state.theme.palette ? ` palette ${Object.entries(state.theme.palette).map(([k, v]) => `${k}=${v}`).join(' ')}` : ''}`.trim());
  // with their values: a request to change the design ("a little darker", "make the links green") is answered from
  // these, and a designer that is shown only the names of what it set reads the page for the rest, a reply at a time
  const decls = (css: Record<string, string>) => Object.entries(css).map(([k, v]) => `${k}: ${v.length > 60 ? `${v.slice(0, 57)}…` : v}`).join('; ');
  const page = state.styles.find((s) => s.ref.selector === 'body');
  if (page) lines.push(`page{${decls(page.normal)}}`.slice(0, 1400));
  const parts = state.styles.filter((s) => s !== page);
  if (parts.length) lines.push(`styled: ${parts.map((s) => `${n(s.ref)}{${decls(s.normal)}${Object.keys(s.hover).length ? ` | hover: ${decls(s.hover)}` : ''}${Object.keys(s.focus).length ? ` | focus: ${decls(s.focus)}` : ''}}`).join(' ')}`.slice(0, 2600));
  if (state.decorations.length) lines.push(`decorations: ${state.decorations.map((d) => `${d.id}=${d.asset} ${d.placement} on ${n(d.ref)}${d.size ? ` ${d.size}` : ''}`).join('; ')}`.slice(0, 900));
  if (state.hidden.length) lines.push(`hidden: ${state.hidden.map(n).join(' ')}`);
  if (state.layout?.length) lines.push(`layout: ${state.layout.map((l) => `${n(l.ref)}{${Object.entries(l.css).map(([k, v]) => `${k}:${v}`).join('; ')}}`).join(' ')}`.slice(0, 1200));
  if (state.moves?.length) lines.push(`moved: ${state.moves.map((m) => `${n(m.ref)} ${m.position} ${n(m.to)}`).join('; ')}`);
  if (state.css.trim()) lines.push(`custom css (${state.css.length} characters; send css again with replaceCss: true to change it):\n${state.css.trim().slice(0, 1600)}${state.css.trim().length > 1600 ? '…' : ''}`);
  return lines.length ? lines.join('\n') : 'nothing yet';
}

/** The draft's structural changes in plain words, for the person (what the layout tools did, as it stands now). */
export function structureSummary(state: DraftState): string[] {
  const word = (ref: TargetRef): string => `the ${(KIND_WORDS[ref.kind] ?? 'part').toLowerCase()}${ref.count > 1 ? 's' : ''}`;
  const out: string[] = [];
  for (const h of state.hidden) out.push(`hid ${word(h)}`);
  for (const m of state.moves ?? []) out.push(`moved ${word(m.ref)}`);
  for (const l of state.layout ?? []) out.push(`changed the layout of ${word(l.ref)}`);
  for (const d of state.decorations) if (d.placement.startsWith('inline')) out.push(`added a picture ${d.placement === 'inline-before' ? 'before' : 'after'} ${word(d.ref)}`);
  return [...new Set(out)].slice(0, 8);
}
export { describe as describeLayout };
