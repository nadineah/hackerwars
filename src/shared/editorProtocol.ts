import type { EditBase, EditTarget, GroupScope, InsertKind, InsertPosition, Origin, ScopedRule, Slot, VisualEdit } from './edits';
import type { Looks } from './hoverLook';
import type { Behavior } from './behaviors';
import type { AiContextKind } from './types';

export type EditState = 'normal' | 'hover' | 'focus';

export type MoveMode = 'layout' | 'free';
export type MoveStep = 'earlier' | 'later' | 'out' | 'in';

/**
 * A part of the selected element with options of its own (the icon in a button, the overlay that darkens it on hover).
 * Changes to it are written to its own edit (`base`), next to the element's.
 */
export interface PartInfo {
  role: 'icon' | 'overlay';
  /** Its tree id (to select it on its own). */
  id: string;
  label: string;
  base: EditBase;
  editCss: Record<string, string>;
  editSlots: Partial<Record<Slot, Record<string, string>>>;
  computed: Record<string, string>;
  /** Icons: drawn by an SVG, a font glyph, or a small picture. */
  iconType?: 'svg' | 'font' | 'img';
  /** SVG icons: which properties make its colour follow `color` (on the svg itself, and on its shapes). */
  paint?: { root: string[]; shapes: string[] };
  /** SVG icons: its shape as a picture, to use as a mask so a gradient can colour it (absent: it cannot be made one). */
  svgMask?: string;
  /** Overlays: the element around it, whose own background is its hover look (not a layer over it). */
  around?: boolean;
  /** Overlays hidden right now: how the site shows it (from its own rules for hover, pressed, focused). */
  stateLook?: { opacity?: number; color?: string };
  /** Overlays: the pointer was over its element when measured, so the site's hover look may be what `computed` shows. */
  hovered?: boolean;
  /** An overlay: it shows while nothing is pointed at (a tint always over it), so the Normal look edits it too. */
  showsNormally?: boolean;
}

/** Messages between the side panel's editor and the page, over one port named `ww-editor` (closing it ends Edit Mode). */

/**
 * Which elements Edit Mode lists and picks: Smart (what you see plus the cards, rows and sections it sits in, one per
 * box), Drawn only (only what draws something itself), Everything (every element, as the page is built).
 */
export type ElementView = 'smart' | 'visual' | 'all';

export type Kind = 'image' | 'video' | 'link' | 'button' | 'field' | 'heading' | 'text' | 'list' | 'section' | 'decoration' | 'box' | 'page';

export interface TreeNode {
  /** Page-session id; a design decoration is `<id>::before` / `<id>::after`. */
  id: string;
  kind: Kind;
  label: string;
  detail: string;
  origin: Origin;
  hasChildren: boolean;
  hidden?: boolean;
  /** A hover-only element the site took off the page while it was being worked on: kept in its place (greyed) until it is back. */
  gone?: boolean;
  /** Hidden by a change made here (the tree's eye shows it again); otherwise the site hides it. */
  hiddenByYou?: boolean;
  edited?: boolean;
  /** Claude made the latest change to its edits (the tree shows ✦ instead of the dot). */
  byClaude?: boolean;
  /** Visual elements: a layout element (draws nothing itself) shown only while it is selected, e.g. by Select parent. */
  layout?: boolean;
  /**
   * What its background is, shown as a small swatch: a colour (or gradient), a picture, or a video; none of its own:
   * a picture or video inside it (a card), else transparent.
   */
  bg?: { color?: string; image?: true; video?: true; inner?: 'image' | 'video'; transparent?: true; text?: string; through?: string };
}

/**
 * One element the Claude box adds: free (floating on top), next to a tree id, or (no at) next to the selection.
 * repeat: next to every element like that place instead, also ones loaded later (every: about every n-th).
 */
export interface AddItem {
  /** Its edit id, chosen by the panel (so a follow-up can name what was added). */
  id: string;
  kind: InsertKind;
  position: InsertPosition;
  css?: Record<string, string>;
  text?: string;
  at?: 'free' | { id: string };
  behavior?: Record<string, unknown>;
  repeat?: { every?: number };
}

export interface SelectionInfo {
  id: string;
  kind: Kind;
  label: string;
  tag: string;
  origin: Origin;
  pseudo?: '::before' | '::after';
  /** How to find it again; the edit's own target when it already has one. */
  target: EditTarget;
  /** The edit (in the design being edited) that styles it, if any. */
  editId?: string;
  /** When Claude made the latest change to its edits (absent: the user did, or nothing is edited). */
  claudeAt?: number;
  editCss: Record<string, string>;
  /** Its hover / focus looks and the other style sets of its edit. */
  editSlots: Partial<Record<Slot, Record<string, string>>>;
  /** The CSS rules Claude wrote for it and what is inside it (`&` is the element), in any state. */
  editRules?: ScopedRule[];
  /** What it overlaps on the page (up to four), and whether it is drawn in front of each (absent: not known). */
  overlaps?: { id: string; label: string; front?: boolean }[];
  /** Its values normally and while pointed at, as measured on the page (only when it has a hover look to measure). */
  looks?: Looks;
  /** The looks it can have besides normal (hover for things people point at, focus for controls and fields). */
  states: Exclude<EditState, 'normal'>[];
  /** Its icon and hover overlay, when it has them (single selection only). */
  /**
   * overlays: when the hover layer has layers beside it (YouTube's outline and fill layers), all of them in drawing
   * order (the last on top), each edited on its own; overlay is still the one that paints.
   */
  parts: { icon?: PartInfo; overlay?: PartInfo; overlays?: PartInfo[] };
  /** It shows words besides its icon (false: none yet, only an icon, or a button or link with only an icon). Absent: not known. */
  words?: boolean;
  /** False: a text colour on it would reach none of its words (each sets its own colour), so none is offered. */
  colorReaches?: false;
  move: {
    mode: MoveMode;
    /** It can be moved in the layout (one element, not the page, not a decoration). */
    canLayout: boolean;
    /** It has been moved in the layout. */
    moved: boolean;
    /** How the element it is in lays out its children. */
    parent: 'flow' | 'row' | 'column' | 'grid';
    /** The site kept putting it back, so the move is not shown on this page view. */
    gaveUp?: boolean;
  };
  editText?: string;
  /** What its edit makes it do (docs/spec-behaviours.md). */
  editBehavior?: Behavior;
  /** "This and the others like it" is on for its edit. */
  editAll?: string;
  computed: Record<string, string>;
  box: { w: number; h: number };
  html: string;
  /** The applied designs' rules for it (read-only). */
  themeRules: string[];
  /** Its text when it is a plain text element (editable), else null. */
  text: string | null;
  caps: { resize: boolean; move: boolean; text: boolean; image: boolean; hide: boolean; add: boolean };
  /** The picture it shows (an image element's, else its background's): a stored one by token, or an SVG drawn into the design's CSS by its address; and whether it is an SVG drawing. */
  art?: { token?: string; svg: boolean; data?: string };
  /** It was added by hand in Edit Mode (Delete removes it). */
  added?: boolean;
  /** Which of ::before / ::after it does not draw yet (a decoration Claude adds goes there), or ones it drew for an edit. */
  freeDecorations?: ('::before' | '::after')[];
  similar: { selector: string; count: number } | null;
  /** Up to three ancestors, nearest first ("Card · 300x200"), for the AI. */
  parents: string[];
  /** What it sits in, as the current view lists it (outermost first, the page left out): a breadcrumb. */
  crumbs?: { id: string; label: string }[];
  /** How wide its words are (px), when they are narrower than its box: a text gradient is fitted to them. */
  textWidth?: number;
  /**
   * It only appears while something is pointed at (a menu, a tooltip, a preview), or sits inside such a thing: one look
   * (its own styles, which only show then), and the page keeps it shown while it is selected.
   */
  appearsOnHover?: boolean;
  /** Something else is drawn over its middle on the page (its name): changes to it may be hidden under that. */
  coveredBy?: string;
  /** An invisible layer: it draws nothing (no colour, border, words or pictures, in it or inside it), yet takes clicks. */
  invisible?: boolean;
  /** It turned out to show only while pointed at (stays set for this selection, also while it is shown again). */
  showsOnHover?: boolean;
  /** It is one of several items alike (a card in a feed, a row of a list): the actions people use on those first. */
  repeated?: number;
  /** More than one element is selected: a change applies to every one (one edit per base). */
  multi?: {
    count: number;
    /** "Select similar" is on: one edit for every element matching this selector (also ones that load later). */
    group?: string;
    /** With `group`: how many were left out (Shift-click), and who a change reaches (see settleGroupChange). */
    left?: number;
    scope?: GroupScope;
    /** Every selected element's tree id, for highlighting. */
    ids: string[];
    /** What each change is written to. */
    bases: EditBase[];
  };
}

export type ToPage =
  /** view: which elements the tree and page clicks show (default Smart). */
  | { t: 'start'; designId: string; edits: VisualEdit[]; view?: ElementView }
  /** Switch the view (the page answers with the selection's new tree path). */
  | { t: 'mode'; view: ElementView }
  | { t: 'retarget'; designId: string }
  | { t: 'stop' }
  /** add: Ctrl/Shift-click in the tree adds (or removes) it instead of selecting only it. */
  | { t: 'select'; id: string; add?: boolean }
  /** Select every element like the selected one. */
  | { t: 'selectSimilar' }
  /** Back to just the main selected element. */
  | { t: 'selectOnly' }
  /** The tree's eye: hide that element, or show it again (one it was hidden by here), without selecting it. */
  | { t: 'toggleHidden'; id: string }
  | { t: 'clear' }
  /** The selected element is only shown on hover and has gone: select what is on the page where it was. */
  | { t: 'selectUnder' }
  /** A hover-only element selected: select what it covers (the hover is let go). */
  | { t: 'selectBeneath' }

  /** Show the selection as if pointed at when it only shows on hover (on by default): the page fakes the hover. */
  | { t: 'fakeHover'; on: boolean }
  /** The looks the page shows for the selection, for as long as it is selected (the panel's Hover and Focus boxes). */
  | { t: 'looks'; hover: boolean; focus: boolean }
  /** Stacking: a step, to the front or back of what it overlaps, or in front of / behind one element it overlaps (id). */
  | { t: 'stack'; dir: 'above' | 'behind' | 'forward' | 'backward' | 'front' | 'back'; id?: string }
  /** The Corners option is in use (pointed at, focused or dragged): the selection's outline with its corners shows. */
  | { t: 'corners'; on: boolean }
  /** The Claude box: more of the page around the selection, described for the model, with what each ref changes. */
  /** ids: elements (tree ids) changed earlier in the conversation, described as they look now. */
  | { t: 'aiContext'; want: AiContextKind[]; ids?: string[] }
  /** Deletes the selection: an element added by hand is removed, a site element is taken out of the layout. */
  | { t: 'delete' }
  /** Adds an element before, after or inside the selected one (css: e.g. its picture). */
  /** text: the new element's words (else its kind's placeholder). */
  /** at: where it goes besides the selection: next to (or inside) an element by its tree id, or free (floating where the person is looking). */
  /**
   * The Claude box: new elements, and changes to and removals of elements it added, in one change (one undo step).
   * base: the edits to start from (the panel's changes to the selection already made), so all of it is one step.
   */
  | { t: 'add'; items: AddItem[]; changes?: { id: string; css: Record<string, string>; text?: string }[]; remove?: string[]; base?: VisualEdit[]; label: string }
  /** The Claude box: a short outline of the page (its main parts, with refs), to place new elements and name parts. */
  | { t: 'outline' }
  /** The Claude box: something Claude asked to see (docs/spec-claude-box.md); answered with the same req. */
  | { t: 'lookup'; req: number; name: string; input: Record<string, unknown> }
  /** The screenshot was taken: the editor's marks show again. */
  | { t: 'shotDone' }
  /** While Claude works, the selection stays as it is. */
  | { t: 'hold'; on: boolean }
  /** Move mode for the selection on or off (the side panel's Move button): the element itself can be dragged. */
  | { t: 'moveArm'; on: boolean }
  /** A level of the tree: the loaded range of a long list (start/end; none: the first batch), and a child that must be in it. */
  | { t: 'children'; id: string; start?: number; end?: number; reveal?: string }
  | { t: 'expanded'; ids: string[] }
  /** The saved state of the edits (after undo, redo, Options, Code, AI): applied and kept. */
  | { t: 'setEdits'; edits: VisualEdit[] }
  /** A live preview while a slider or colour is being dragged; not kept. */
  | { t: 'preview'; edits: VisualEdit[] }
  /** A live preview step that only changes these edits (the rest are as last sent): the page updates them in place. */
  | { t: 'previewChanged'; edits: VisualEdit[] }
  /** Show the selection's hover or focus look on the page (while that tab is open in the panel). */
  | { t: 'state'; state: EditState }
  /** How dragging moves the selection: within the layout, or freely (a visual offset). */
  | { t: 'moveMode'; mode: MoveMode }
  /** Moves the selection one step in the layout: before the previous / after the next element, out of its box, into the box before it. */
  | { t: 'moveStep'; dir: MoveStep }
  /** Puts a moved element back where it was. */
  | { t: 'unmove' }
  /** Picking: on, clicks on the page select; off, the page works as usual (the selection stays). */
  | { t: 'picking'; on: boolean };

export type FromPage =
  | { t: 'ready' }
  | { t: 'selected'; info: SelectionInfo; path: string[] }
  | { t: 'info'; info: SelectionInfo }
  | { t: 'cleared' }
  | { t: 'gone' }
  /** The selected element is hidden or gone for now (a hover preview, a closed menu); the selection is kept. */
  | { t: 'hoverOnly'; on: boolean }
  /** start/end: which of the `total` child elements are in `nodes` (the element's decorations come first, whichever part is loaded); view: the view it was built for. */
  | { t: 'children'; id: string; nodes: TreeNode[]; start: number; end: number; total: number; view: ElementView }
  | { t: 'treeChanged'; ids: string[] }
  /** The answer to aiContext: the description, and the edit base for each ref in it (plus "similar" and "page"). */
  | { t: 'aiContext'; text: string; refs: Record<string, EditBase> }
  /** The answer to outline: the outline for the model, each ref's tree id, and the edit base of each one a change can keep (plus "page"). */
  | { t: 'outline'; text: string; refs: Record<string, string>; bases: Record<string, EditBase>; look: string; lang: string }
  /** The answer to a lookup: what Claude is shown, refs it can change, and for a screenshot where it is on screen. */
  | { t: 'lookup'; req: number; text: string; refs?: Record<string, EditBase>; shot?: { x: number; y: number; w: number; h: number; dpr: number; fine: boolean } }
  /** A change made on the page (toolbar, drag, resize, keys): becomes one undo step. */
  | { t: 'commit'; edits: VisualEdit[]; label: string }
  | { t: 'undo' }
  | { t: 'redo' }
  | { t: 'openOptions' }
  /** Move mode went on or off (the Edit Bar's Move, the panel's button, or it ended by itself). */
  | { t: 'moveArm'; on: boolean }
  /** Picking was switched on the Edit Bar. */
  | { t: 'picking'; on: boolean }
  /** Something the person should know (an element that cannot be edited reliably). */
  /** select: an element the note names (its last mention in the text): the panel makes that name select it. */
  | { t: 'notice'; text: string; select?: { id: string; label: string } }
  /** A move asked for in the panel could not be made: said in its Position card (out: moving it out of its box helps). */
  | { t: 'moveProblem'; text: string; out?: boolean };
