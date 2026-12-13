/**
 * The programmable design engine (docs/engine): the data that crosses its boundaries. Everything here is plain,
 * finite data: the model and the sandbox produce it, trusted code checks it (ops.ts) and the page applies it through
 * the same element edits Edit Mode makes (shared/edits.ts). Nothing in it is code.
 */

// ---- what a request may change (scope.ts) -----------------------------------------------------------------------

/** What a request may do. Decided from the person's own words and settings, never from the page or a model. */
export interface Capabilities {
  /** Colours, type, borders, shadows, gradients, hover and focus looks. */
  style: boolean;
  /** Pictures as backgrounds and ornaments that take no room and ignore the pointer. */
  decorate: boolean;
  /** New elements that take room on the page (a banner picture in the flow). */
  addElements: boolean;
  /** Moving, sizing or reflowing the site's own parts (with the layout tools, layout.ts; never as free-form CSS). */
  layout: boolean;
  /** Hiding the site's own parts (the hide tool). */
  hide: boolean;
  /** A stylesheet of its own, for what the operations cannot say. */
  customCss: boolean;
  /**
   * What the request named for layout and for hiding, when it named something. A guide for the designer, not a fence:
   * the request is met even when the page calls the part something else. Only parts a page may not work without
   * (navigation, search, fields) need to be named here to be hidden or moved.
   */
  layoutTargets?: string[];
  hideTargets?: string[];
  /** What the person said to leave as it is ("don't touch the sidebar"): no layout tool is used on these. */
  keep?: string[];
  /** The person said the structure is to stay as it is: also the design's own earlier layout work is left. */
  keepStructure?: true;
}

// ---- the page as the designer sees it (content/scene.ts) --------------------------------------------------------

export type GroupKind =
  | 'page' | 'header' | 'navigation' | 'sidebar' | 'main' | 'footer' | 'surface' | 'raised-surface' | 'card' | 'heading' | 'text' | 'muted-text'
  | 'link' | 'button' | 'chip' | 'search' | 'input' | 'icon' | 'media' | 'list' | 'divider' | 'other';

export type Box = [x: number, y: number, w: number, h: number];
/** How a container lays out its children. */
export type Flow = 'row' | 'column' | 'grid' | 'block' | 'inline' | 'other';

/** Elements that look and work alike, named for one revision of the page. */
export interface SceneGroup {
  /** g1, g2, … (only within this revision). */
  id: string;
  kind: GroupKind;
  tag: string;
  /** The selector that finds them again (kept in the saved design). */
  selector: string;
  count: number;
  /** The first one's box in the window (CSS pixels), and up to 12 members' boxes for the sandbox. */
  box: Box;
  boxes?: Box[];
  /** Solid background, text colour, corner radius, font size (as the page shows them now). */
  bg?: string;
  color?: string;
  radius?: number;
  font?: number;
  /** A few of its own words (never a field's value), to tell groups apart. */
  label?: string;
  interactive?: boolean;
  /** fixed or sticky: it stays in the window when the page scrolls. */
  pinned?: boolean;
  /** It holds photos or video: decoration stays off it. */
  media?: boolean;
  /** It cuts off what goes outside it. */
  clips?: boolean;
  /** Its position is static (an ornament on it makes it a positioning box). */
  static?: boolean;
  /** Which of ::before / ::after are free for an ornament (none on fields and images). */
  free?: ('::before' | '::after')[];
  /** How sure the kind is, 0–1. */
  sure?: number;
  /** Its selector uses a name that looks machine-made: it may stop matching when the site is next built. */
  fragile?: boolean;
  /** The listed group it lies inside (its id; on the page's side, that group's selector). */
  within?: string;
  /** Not found on the page now, but named by the design: hidden by it (`gone: 'hidden'`), or simply not listed. */
  gone?: 'hidden' | 'unlisted';
  /** How it lays out what is inside it, and how its container lays it out (for the layout tools). */
  flow?: Flow;
  inFlow?: Flow;
}

export interface Scene {
  /** The document it was read from (new on every load of the page), with `path` what a session is bound to. */
  doc?: string;
  /** Its address then: path and query. */
  at?: string;
  revision: number;
  host: string;
  path: string;
  viewport: { w: number; h: number; scrollY: number; pageH: number; dpr: number };
  tone: 'light' | 'dark';
  /** The page's main colours now, most used first. */
  palette: string[];
  groups: SceneGroup[];
  /** Controls and text in the window that ornaments must not cover (window pixels), for the sandbox. */
  protected: Box[];
  /** The page's own free slots for a picture that floats in a corner of the window (none: the site uses them itself). */
  pageFree?: ('::before' | '::after')[];
  /** More groups exist than were listed. */
  truncated?: boolean;
  /**
   * The site's own colour variables that hold its main colours now (name and value). Setting one on "page" recolours
   * everything of the site's that uses it, also parts a style on a group does not reach.
   */
  tokens?: { name: string; value: string; use?: 'background' | 'text'; on?: string[]; fragile?: boolean }[];
}

// ---- operations (ops.ts) --------------------------------------------------------------------------------------

export type Look = 'normal' | 'hover' | 'focus';

/** Where a picture goes on its anchor. Nothing here takes room except 'inline'. */
export type Placement =
  | 'background' // the anchor's own background (behind its content)
  | 'overlay' // over the whole anchor, see-through, ignoring the pointer
  | 'around' // a frame a little larger than the anchor
  | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  | 'top' | 'bottom' | 'left' | 'right'
  | 'inline-before' | 'inline-after'; // a picture in the flow, before or after the anchor (takes room)

export interface StyleOp {
  /** A group (g3), or "page". */
  target: string;
  look?: Look;
  /** property -> value; null takes a value of the engine's off. */
  css: Record<string, string | null>;
}

export interface AttachOp {
  /** Its own name, to change or remove it later (d1, d2, …). Given by the engine when left out. */
  id?: string;
  asset: string;
  target: string;
  placement: Placement;
  /** Its size: a CSS length or percentage of the anchor ("120px", "40%"); for a background: cover, contain, or a size. */
  size?: string;
  /** Moved from its place by this much (CSS lengths). */
  dx?: string;
  dy?: string;
  opacity?: number;
  /** background only: repeat it. */
  repeat?: boolean;
  /** background on "page" only: it stays while the page scrolls. */
  fixed?: boolean;
}

export interface AssetEditOp {
  asset: string;
  /** The picture tool's commands (shared/pictureTool.ts): recolor, move, scale, replace a part, … */
  edits: unknown[];
}

export interface Batch {
  /** The scene revision the batch was made for. */
  baseRevision?: number;
  styles?: StyleOp[];
  attach?: AttachOp[];
  /** Decorations (d3) taken off. */
  detach?: string[];
  assetEdits?: AssetEditOp[];
  /** The layout tools (layout.ts): {do: "move" | "resize" | "hide" | …, target, …}. */
  layout?: unknown[];
  /** Targets hidden: the hide tool by its older spelling. */
  hide?: string[];
  /** Custom CSS added to the design's own stylesheet (needs customCss); `replaceCss` swaps all of it. */
  css?: string;
  replaceCss?: boolean;
  /** The design brief, kept for the session (palette roles, motifs): free data, small. */
  theme?: Theme;
}

export interface Theme {
  concept?: string;
  /** Named colours ("bg", "surface", "text", "accent", …). */
  palette?: Record<string, string>;
  motifs?: string[];
  seed?: number;
}

export type ErrorCode =
  | 'bad_shape' | 'too_large' | 'unknown_target' | 'unknown_asset' | 'not_allowed' | 'unsafe_css' | 'stale_revision' | 'limit' | 'duplicate' | 'sandbox' | 'budget' | 'cancelled';

export interface Problem {
  code: ErrorCode;
  /** Where (styles[2], attach[0], css, …) and why, in a few words for the model. */
  at: string;
  why: string;
}

// ---- assets (the session's pictures) ----------------------------------------------------------------------------

export interface Asset {
  /** a1, a2, … within the session. */
  id: string;
  /** The stored picture (shared/art.ts token). */
  token: string;
  version: number;
  w: number;
  h: number;
  about: string;
  /** Its named parts, as the picture tool lists them (short). */
  parts: string;
  bytes: number;
  elements: number;
  /** painted: a raster picture (cannot be edited part by part). */
  kind: 'drawn' | 'painted';
}

// ---- quality (content/quality.ts) -------------------------------------------------------------------------------

export type IssueKind = 'contrast' | 'overflow' | 'clipping' | 'overlap' | 'obstruction' | 'layout-shift' | 'focus' | 'consistency' | 'popup' | 'performance' | 'missing-target' | 'layout-failed' | 'collapsed' | 'offscreen';

export interface Issue {
  id: string;
  kind: IssueKind;
  /** A group, a decoration (d2), or a short selector. */
  target: string;
  severity: 'high' | 'medium' | 'low';
  confidence: 'high' | 'medium' | 'low';
  details: string;
  suggestion?: string;
  /** How many alike were found (one line stands for them). */
  count?: number;
  /** A fix that is safe to make without asking (taking an own decoration off, …). */
  fix?: { detach?: string[]; unstyle?: { target: string; look: Look; props: string[] }[] };
}

export interface QualityReport {
  revision: number;
  checked: number;
  passed: number;
  fixed: number;
  issues: Issue[];
  /** What was not looked at (states not open, pages not visited). */
  untested: string[];
  truncated: boolean;
}

// ---- configuration (config.ts) ----------------------------------------------------------------------------------

export type ProviderId = 'anthropic' | 'gemini' | 'mock';

export interface EngineConfig {
  /** The programmable pipeline is used for chat designs (off: the classic one, unchanged). */
  enabled: boolean;
  designer: { provider: ProviderId; model: string };
  /** The cheap visual reviewer ('off': none). */
  reviewer: { provider: ProviderId | 'off'; model: string };
  /** The person agreed that screenshots may go to the reviewer's provider. */
  reviewConsent: boolean;
  /**
   * When the design is looked at. stages: the reviewer at each checkpoint (the default). finish: the reviewer once,
   * when the designer finishes (a fault found holds the finish back once). self: no reviewer; the designer is shown
   * its own screenshot once before the design is saved.
   */
  reviewAt: 'stages' | 'finish' | 'self';
  limits: Limits;
  /** Development builds: also record what the classic pipeline's turns use (numbers only), to compare the two. */
  trace: boolean;
  /**
   * When the layout tools may be used. asked: when the person's words call for it (the default). open: on every
   * request that is more than a recolour, at the designer's judgement (for benchmarking). off: never.
   */
  structure: Structure;
  /** How much a Gemini designer thinks before it answers (billed as output). Empty: the model's own default. */
  thinking: '' | 'low' | 'medium' | 'high';
  /**
   * Visual review passes (0: none): the designer's own model looks at screenshots of the page this many times, and the
   * designer may fix what it finds after each. effectiveConfig turns this into the reviewer and its limits.
   */
  reviewPasses: number;
  /** Image review passes (0: none): each picture drawn by hand is shown to the illustrator this many times to draw it again better. */
  imagePasses: number;
}

export type Structure = 'asked' | 'open' | 'off';

export interface Limits {
  maxTurns: number;
  maxSessionUsd: number;
  maxExecutions: number;
  maxReviews: number;
  maxReviewFixRounds: number;
  maxPrimaryScreenshots: number;
  maxOutputTokens: number;
  sandboxMs: number;
  /** The most memory the interpreter may use for one run. */
  sandboxMemoryMb: number;
  maxLayoutOps: number;
  /** Elements one design may move to another place. */
  maxMoves: number;
  maxCodeChars: number;
  maxAssets: number;
  maxSvgChars: number;
  maxSvgElements: number;
  maxAttachments: number;
  maxStyleOps: number;
  maxCssChars: number;
  maxToolResultChars: number;
  screenshotEdge: number;
}
