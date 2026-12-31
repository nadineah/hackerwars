import type { ClaudePlan } from './claudePlan';
export type Position = 'beforebegin' | 'afterbegin' | 'beforeend' | 'afterend';

/** The only DOM mutations a design may perform. No arbitrary JS. */
export type DomOp =
  | { op: 'hide'; selector: string }
  | { op: 'setText'; selector: string; text: string }
  | { op: 'addClass'; selector: string; className: string }
  | { op: 'move'; selector: string; target: string; position: Position }
  | {
      op: 'insert';
      target: string;
      position: Position;
      tag: string;
      text?: string;
      className?: string;
      style?: string;
      src?: string;
      /** With tag div: a drawn picture's token, shown inline as real SVG (shared/inlineSvg.ts). */
      svg?: string;
    };

export type DesignScope = 'site' | 'page';

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  /** Input tokens served from the prompt cache (billed at a discount). */
  cacheReadTokens?: number;
  /** Input tokens written to the prompt cache this request. */
  cacheWriteTokens?: number;
}

/** What an installed theme remembers of a collection it was applied with (its address on the website: the Library links to it). */
export interface CollectionTag {
  id: string;
  title: string;
  slug: string;
}
/**
 * Set on designs installed from the community website. Once installed a theme is the person's: they may change it by
 * hand or with the AI (Design.aiTouched), and an update from the website replaces it, their changes included.
 */
export interface CommunityMeta {
  themeId: string;
  versionId: string;
  version: number;
  slug: string;
  hash: string;
  creator: string;
  /** Which pages of `host` the theme covers. Narrower than the design's whole-site slot. */
  pathScope: import('../../theme-core/src').PathScope;
  /** Designs this install turned off, so Remove can turn them back on. */
  displacedIds: string[];
  /** The website the theme came from (used to fetch updates from the same trusted origin). */
  origin: string;
  installedAt: number;
  /**
   * The collections it was applied with, when it was: the Library lists such themes together, with one switch for all.
   * (Several: a maker may put one theme in more than one collection, and both may be applied.)
   */
  collections?: CollectionTag[];
  /** Its script was changed or taken away by hand (Edit Mode) since it came in. */
  scriptChanged?: boolean;
}
/** Has the person changed their installed theme since it came in: with the AI, by hand in Edit Mode, or its script? */
export const changedSinceInstall = (d: Pick<Design, 'community' | 'aiTouched' | 'edits'>): boolean => !!d.community && (!!d.aiTouched || !!d.edits?.length || !!d.community.scriptChanged);
/** Is an installed theme's script still the one that was listed (the one the reviewers read)? Not once the AI has changed the theme, or the person the script. */
export const scriptAsListed = (d: Pick<Design, 'community' | 'aiTouched'>): boolean => !!d.community && !d.aiTouched && !d.community.scriptChanged;

export interface Design {
  /** Its Intensity (1-4, see INTENSITY_LEVELS), when known. */
  level?: number;
  /** The old five-step Intensity (1-5), on designs saved before the three levels: read through levelOf. */
  intensity?: number;
  id: string;
  /** Hostname the design applies to (e.g. "www.youtube.com"). */
  host: string;
  /** 'site' (default, also for older designs) applies to every page of `host`; 'page' only to `path`. */
  scope?: DesignScope;
  /** Pathname for page-scoped designs, e.g. "/watch". */
  path?: string;
  name: string;
  prompt: string;
  css: string;
  ops: DomOp[];
  enabled: boolean;
  /** Set when this design was copied from another site/page and has not been adapted by the model yet. */
  copiedFrom?: { host: string; path?: string; name: string };
  /** Present when installed from the community website. */
  community?: CommunityMeta;
  /** An installed theme the AI has since changed: it is tidied like the AI's own designs again (needsTidying). */
  aiTouched?: boolean;
  /** The site's see-through boxes were worked out once when this theme was first saved, and kept see-through by a rule of its own (content/seeThrough.ts): no fix is made on page load. */
  seeThroughSaved?: boolean;
  /** A plain copy of a website theme the AI had not changed: when that theme came in (it stays untidied: needsTidying). */
  fromWebsite?: number;
  /** A short, human descriptor shown under the name in the library ("Paper textures · Soft colors"). */
  descriptor?: string;
  /** A tiny, blurred preview (data URL) with all text and detail removed before it was stored. */
  thumb?: string;
  /** Manual visual-editor edits: a layer above the CSS and ops (see shared/edits.ts). */
  edits?: import('./edits').VisualEdit[];
  /** JavaScript of the design, with what the person approved of it (shared/script.ts). It runs only once approved. */
  script?: import('./script').DesignScript;
  /** When the edits last changed (saving edits does not change updatedAt, so the design is not re-applied). */
  editsUpdatedAt?: number;
  createdAt: number;
  updatedAt: number;
  /** The last time it was switched on or used (made, refined, restored); older designs fall back to updatedAt. */
  lastActiveAt?: number;
  usage?: Usage;
  /** What the design engine keeps with a design it made: its draft and pictures, so a later turn builds on them (docs/engine). */
  engine?: import('../engine/orchestrator').EngineState;
}

export type ThemeId = 'light' | 'dark' | 'afterhours';

/** swatch = [background, accent, card] colors shown in the settings picker. */
export const THEME_OPTIONS: { id: ThemeId; label: string; swatch: [string, string, string] }[] = [
  { id: 'light', label: 'Light', swatch: ['#fbf4ee', '#7a5ea8', '#fffaf6'] },
  { id: 'dark', label: 'Dark', swatch: ['#1d2029', '#a58bf0', '#262a35'] },
  { id: 'afterhours', label: 'After Hours', swatch: ['#2b211c', '#f0ae4b', '#362a23'] },
];

/** The look the panel has until someone picks one (the owner, 2026-12-29). */
export const DEFAULT_THEME: ThemeId = 'afterhours';
/** Nothing saved: the default. Saved themes from older versions: the old cream "default" and the old blue "light" both become the new Light. */
export const normalizeTheme = (v: unknown): ThemeId => (v === undefined || v === null || v === '' ? DEFAULT_THEME : v === 'dark' ? 'dark' : v === 'afterhours' ? 'afterhours' : 'light');

export type Provider = 'anthropic' | 'openai';

/** Running token counts, summed over every API response that reported usage. */
export interface UsageTotals {
  /** Input tokens that were NOT served from the prompt cache. */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Number of API responses counted. */
  requests: number;
}

export interface ModelUsage extends UsageTotals {
  provider: Provider;
}

export interface UsageStats {
  /** When counting started (first recorded response, or the last reset); null if nothing recorded yet. */
  since: number | null;
  anthropic: UsageTotals;
  openai: UsageTotals;
  byModel: Record<string, ModelUsage>;
  /**
   * The same counts for the account's running month only (Settings, "Credits by AI model"): `month` names it (the time
   * it ends, as the account says; 'all': an account with no monthly credits), and a new month starts them again.
   */
  month?: string;
  monthByModel?: Record<string, ModelUsage>;
}

/** The name of an account's running month, for those counts: when it renews or ends; 'all' when it has no month. */
export const usageMonth = (a: { renews?: number | null; ends?: number | null }): string => String(a.renews ?? a.ends ?? 'all');

export const emptyTotals = (): UsageTotals => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  requests: 0,
});

/** Everything the provider billed as tokens for these totals: new + cached + cache writes + output. */
export const totalTokens = (t: UsageTotals): number =>
  t.inputTokens + t.outputTokens + t.cacheReadTokens + t.cacheWriteTokens;

/** The Web Whimsy account, as the side panel shows it. */
export interface AccountState {
  /** This build has accounts. */
  available: boolean;
  /** Signed in as; null: signed out. */
  email: string | null;
  /** Signed out because the sign-in ended by itself: the account no longer exists ('gone'), or the sign-in ended. */
  ended?: 'gone' | 'ended';
  /** Signed in, but Web Whimsy is not open to them yet. */
  waiting?: boolean;
  /** (absent: our server could not be reached) */
  plan?: 'free' | 'plus';
  /** AI left, used this month and used ever, in millionths of a dollar, and when the month renews (or ends). */
  left?: number;
  used?: number;
  usedEver?: number;
  renews?: number | null;
  /** The plan is cancelled and stops at this time. */
  ends?: number | null;
  /** The plan is paused: no payments, no new monthly credits, until `resumes` (null: until resumed). */
  planPaused?: { resumes: number | null } | null;
  /** The last renewal's payment failed. */
  paymentFailed?: boolean;
  /** Our server could not be asked: no connection ('offline'), or it answered with an error ('server'). */
  unreachable?: 'offline' | 'server';
  /**
   * Has what comes with paying (a plan, AI bought on top, or an admin): Bold and Ultra, the thinking settings, themes
   * without the lifetime limit. Absent: the server did not say (an older server), and nothing is shown as locked.
   */
  paying?: boolean;
  admin?: boolean;
  /** Introductory AI left (inside `left`), in millionths of a dollar. */
  intro?: number;
  /** Decorative library themes they may still take without paying; null: no limit. */
  themesLeft?: number | null;
  /** Everyone's free AI together is at its ceiling: their introductory credit waits until `resets`. */
  paused?: { kind: 'day' | 'week'; resets: number } | null;
}

/** The intensity levels there are without paying (Subtle and Themed); Bold and Ultra come with paying. The server decides (server/src/core/money.ts PLAN.freeLevels). */
export const FREE_LEVELS = 2;
/** Nothing is locked for this account: its server said it pays (or is an admin), or did not say (an older server). */
export const hasFull = (a: AccountState | null | undefined): boolean => !a || a.paying !== false;

export interface Settings {
  /** Anthropic API key (Claude models). */
  apiKey: string;
  /** OpenAI API key (GPT models). */
  openaiKey: string;
  /** Gemini API key (the design engine; development builds only: with an account our server holds the key). */
  geminiKey?: string;
  /** The model that designs (the chat, the element box). */
  model: string;
  /** The model that draws the pictures a design names (the illustrator). */
  artModel: string;
  /** How hard each of them thinks at each intensity level. */
  thinking: ThinkingPlan;
  /** Edit Mode's AI: its own designer and illustrator, and how hard they think (never the chat's per-intensity plan). */
  editor: EditorAi;
  theme: ThemeId;
  /** Save blurred previews of designs (on by default). Previews hold no text or detail. */
  previews: boolean;
}

/** What "Web Whimsy chooses" was saved as, before people chose the designer and the illustrator themselves: read as the recommended designer. */
export const AUTO_MODEL = 'auto';

/** A model people can choose, with the word shown beside its name: "Gemini Helium (recommended)". */
export interface ModelChoice {
  id: string;
  name: string;
  note: string;
}
/**
 * The designers, the recommended one first (owner's decisions, 2026-12-19, from the comparison in
 * docs/spec-claude-agent.md section 9). Every one of them made sound designs in testing; the notes say what sets it apart.
 * GPT-6.2 Sol was taken off on 2026-12-26 (owner): in that day's comparison of scripts it cost the most of the
 * mid-priced models, was the slowest, and failed a hard case that cheaper ones passed. It is still an illustrator.
 */
export const DESIGNER_MODELS: ModelChoice[] = [
  { id: 'gemini-helium', name: 'Gemini Helium', note: 'recommended' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'cheap and fast' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', note: 'fast' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', note: 'fuller themes' },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', note: 'expensive' },
  { id: 'claude-fable-5-1', name: 'Claude Fable 5.1', note: 'most capable, expensive' },
];
/** The illustrators, the recommended one first. */
export const ART_MODELS: ModelChoice[] = [
  { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', note: 'recommended, slower' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', note: 'fast' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'cheap and fast' },
  { id: 'gemini-helium', name: 'Gemini Helium', note: 'detailed' },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', note: 'expensive' },
];
export const DEFAULT_MODEL = DESIGNER_MODELS[0].id;
export const DEFAULT_ART_MODEL = ART_MODELS[0].id;
export const choiceLabel = (m: ModelChoice): string => `${m.name} (${m.note})`;
/** A stored choice as one of the list (an old or unknown one becomes the recommended). */
export const designerModel = (id: unknown): string => (DESIGNER_MODELS.some((m) => m.id === id) ? (id as string) : DEFAULT_MODEL);
export const artModel = (id: unknown): string => (ART_MODELS.some((m) => m.id === id) ? (id as string) : DEFAULT_ART_MODEL);

/** How hard a model thinks about a request (each provider has its own name for it; thinking is paid for as output). */
export type Thinking = 'low' | 'medium' | 'high';
export const THINKING: Thinking[] = ['low', 'medium', 'high'];
/** For the designer and for the illustrator: how hard it thinks at each intensity level (Subtle, Themed, Bold, Ultra). */
export interface ThinkingPlan {
  designer: Thinking[];
  art: Thinking[];
}
export const DEFAULT_THINKING: ThinkingPlan = { designer: ['low', 'low', 'low', 'medium'], art: ['low', 'low', 'low', 'medium'] };
/** A stored plan as a whole one (anything missing or unknown is the default). */
export function thinkingPlan(raw: unknown): ThinkingPlan {
  const row = (v: unknown, d: Thinking[]): Thinking[] => d.map((x, i) => (Array.isArray(v) && THINKING.includes(v[i] as Thinking) ? (v[i] as Thinking) : x));
  const r = (raw && typeof raw === 'object' ? raw : {}) as { designer?: unknown; art?: unknown };
  return { designer: row(r.designer, DEFAULT_THINKING.designer), art: row(r.art, DEFAULT_THINKING.art) };
}
/** How hard `who` thinks at this intensity level. */
export const thinkingAt = (plan: ThinkingPlan, who: keyof ThinkingPlan, level: number | undefined): Thinking => plan[who][Math.min(4, Math.max(1, Math.round(level ?? 2))) - 1] ?? 'low';

/**
 * Edit Mode's AI (the box under the element list): a change to one element should be quick and cheap, so it has its
 * own designer and illustrator, and one setting for how hard they think. There is no intensity here: it works on the
 * design as it is.
 */
export interface EditorAi {
  model: string;
  artModel: string;
  effort: Thinking;
}
/** Edit Mode's designers: the same models as the chat's, with the cheap and fast one recommended. */
export const EDITOR_DESIGNER_MODELS: ModelChoice[] = [
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'recommended' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', note: 'fast' },
  { id: 'gemini-helium', name: 'Gemini Helium', note: 'thorough, slower' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', note: 'fuller changes' },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', note: 'expensive' },
  { id: 'claude-fable-5-1', name: 'Claude Fable 5.1', note: 'most capable, expensive' },
];
/** Edit Mode's illustrators: the chat's. */
export const EDITOR_ART_MODELS: ModelChoice[] = ART_MODELS;
export const DEFAULT_EDITOR_AI: EditorAi = { model: 'claude-haiku-5-5', artModel: 'gpt-6.2-sol', effort: 'low' };
/** Stored settings as whole ones (anything missing or unknown is the default). */
export function editorAi(raw: unknown): EditorAi {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof EditorAi, unknown>>;
  return {
    model: EDITOR_DESIGNER_MODELS.some((m) => m.id === r.model) ? (r.model as string) : DEFAULT_EDITOR_AI.model,
    artModel: EDITOR_ART_MODELS.some((m) => m.id === r.artModel) ? (r.artModel as string) : DEFAULT_EDITOR_AI.artModel,
    effort: THINKING.includes(r.effort as Thinking) ? (r.effort as Thinking) : DEFAULT_EDITOR_AI.effort,
  };
}

export const MODEL_OPTIONS: { id: string; label: string; vision: boolean; provider: Provider }[] = DESIGNER_MODELS.map((m) => ({ id: m.id, label: choiceLabel(m), vision: true, provider: /^claude/i.test(m.id) ? 'anthropic' : 'openai' }));

/** Which provider serves a model id. Anything that is not a Claude id (or the default) is treated as an OpenAI model. */
export const providerOf = (modelId: string): Provider => (/^(claude|auto$)/i.test(modelId.trim()) ? 'anthropic' : 'openai');

/**
 * Whether the selected model accepts image input. Listed models say so; an unlisted Claude id is
 * treated as text-only, an unlisted OpenAI id as image-capable (current GPT models accept images; if
 * yours does not, the API error is shown).
 */
export const supportsImages = (modelId: string): boolean =>
  MODEL_OPTIONS.find((m) => m.id === modelId)?.vision ?? providerOf(modelId) === 'openai';

export const MAX_ATTACHMENTS = 8;

export interface ImageAttachment {
  mediaType: 'image/jpeg';
  /** 'screenshot' = the user's current page; 'reference' = inspiration they uploaded. */
  label?: 'screenshot' | 'reference' | 'asset';
  /** base64, no data: prefix */
  data: string;
}

export type DesignMap = Record<string, Design>;

// ---- Messages ----------------------------------------------------------

export interface PageContext {
  host: string;
  /** Normalized pathname of the page. */
  path: string;
  url: string;
  title: string;
  context: string;
}

export type ContentMessage =
  /** Try out a theme from the library, with its pictures (by token): until the page is left. Answers whether it is on. */
  | { type: 'ww:try'; design: Design; art: Record<string, string>; page: string; /** When the preview ends (ms since 1970): it stays with its tab until then. */ until?: number; /** Its script runs too: the person said so for this preview. */ effects?: boolean }
  | { type: 'ww:extract' }
  /** A design's script is to stop on this page (the design was switched off, changed, or its script was). */
  | { type: 'ww:script:stop'; designId: string }
  /** A script is being tried on this page while the AI works (not yet approved): the page says so for a few seconds. */
  | { type: 'ww:script:trial' }
  | { type: 'ww:setOriginal'; original: boolean }
  | { type: 'ww:getState' }
  | { type: 'ww:contrastReview'; designId: string; version: number; path: string }
  /** Preview screenshots: skeletonise the page (text -> bars, images blurred), then restore it. */
  | { type: 'ww:previewBegin' }
  | { type: 'ww:previewEnd' }
  /** Show the snipping overlay; answers with the dragged rectangle, or null if cancelled. */
  | { type: 'ww:snip' }
  | { type: 'ww:snipCancel' }
  /** Which element-edit values this new stylesheet for design `designId` changes on the page (answers EditClaim[]). */
  | { type: 'ww:editClaims'; designId: string; css: string }
  | { type: 'ww:targets'; selectors: string[] }
  /** How much of the design's background picture can be seen now (words for the AI, '' without one). */
  | { type: 'ww:pictureShows' }
  /** Whether a picture lies behind the whole page (a first design from Themed up must have one). */
  | { type: 'ww:backdrop' }
  /** The page's checks. before: the design's CSS when this turn began (a follow-up edit: what moved since); changed: the selectors just written. */
  | { type: 'ww:checks'; before?: { id: string; css: string }; changed?: string[]; /** The version before this save, and the rules the save added: which of them changed nothing. */ prev?: { id: string; css: string }; added?: { selector: string; body: string }[] }
  /** A new theme's rule that keeps the site's see-through boxes see-through ('' when none). */
  | { type: 'ww:seeThroughRule'; /** The theme's CSS as saved: which of its rules lose their background. */ css: string }
  /** What these new rules style, marked for close-ups (closeUps.ts), and the marks taken off again. */
  | { type: 'ww:closeUps'; rules: { selector: string; body: string }[]; /** The version before (a part hidden is looked at where it was). */ prev?: { id: string; css: string } }
  | { type: 'ww:closeUpsDone' }
  /** For a follow-up edit: which of these selectors find a container whose position, stacking or clipping matters to others. */
  | { type: 'ww:structural'; selectors: string[] }
  /** A design shown while it is being written: the rules that are whole so far ('' takes it away). */
  | { type: 'ww:live'; css: string; /** The site it is being written for: shown nowhere else. */ host?: string }
  /** Live drawings to fade out: those kept as these pictures, or all when no list is given. */
  /** The chat's Claude looks at or tries the page (docs/spec-claude-agent.md); shotDone after a screenshot. */
  | { type: 'ww:look'; name: string; input?: Record<string, unknown> }
  | { type: 'ww:picture'; work: import('../content/picture').PictureWork }
  /** The design engine asks the page (docs/engine; src/engine/pageCalls.ts). */
  | { type: 'ww:engine'; call: import('../engine/pageCalls').PageCall };

export interface ContrastReviewTarget {
  selector: string;
  kind: 'background' | 'opacity';
  source?: string;
}

export interface ContentState {
  host: string;
  original: boolean;
  appliedIds: string[];
  /** The version (updatedAt) of each applied design. */
  versions?: Record<string, number>;
  /** True only if Web Whimsy's CSS/HTML is really present in the page right now. */
  applied: boolean;
  /** Readability check: how many text colours were adjusted on this page. */
  contrast?: { fixed: number; checked: number; unknown: number };
  /** How many doubled borders are drawn once on this page. */
  borders?: number;
  /**
   * Parts of the applied designs that the site seems to have renamed or changed since they were made: found another
   * way (`refound`), not found on the page they were made on (`lost`), or now meaning far more than they did (`grown`).
   */
  fit?: { refound: number; lost: number; grown: number };
}

/** Preferences that hold no secrets (the page scripts may read these; they never read the API keys). */
export interface Prefs {
  /** Nudge unreadable text darker or lighter after a design is applied. */
  contrastFix: boolean;
  /** Draw doubled borders once (on designs that need tidying: needsTidying, siteThemesToo). */
  borderFix: boolean;
  /** Keep video players in their own colours where a design's inherited colours would reach them (same designs). */
  playerColours: boolean;
  /** Also tidy themes installed from the website (borders, player colours). Off: they were drawn and checked by hand. */
  siteThemesToo: boolean;
}

export type BackgroundMessage = {
  type: 'ww:generate';
  tabId: number;
  prompt: string;
  /** Continue this conversation (and refine its design). Omit to start a new one. */
  conversationId?: string;
  /** Where a NEW design applies. Ignored when the conversation already has a design. */
  scope?: DesignScope;
  /** Lets the panel cancel this request with a `ww:cancel` message. */
  requestId?: string;
  /** Work on a whole page ("Polish this page"): for the best model, when Web Whimsy chooses it. */
  whole?: boolean;
  /** Allow Artwork: Claude may have pictures painted for this message (whether and how many is its call). */
  illustrations?: boolean;
  /** Interactive Effects: false when the user unticked it for this site (no script is written). Absent: ticked. */
  javascript?: boolean;
  /** "Use site's own code" is ticked for this website (Advanced): a script may ask to run inside the site's own JavaScript. */
  siteCode?: boolean;
  /** How far the redesign goes, 1-4 (see INTENSITY_LEVELS): the first message of a chat only. */
  level?: number;
  /** Images for THIS message only: reference uploads and/or a screenshot. Requires an image-capable model. */
  images?: ImageAttachment[];
  /** "Adapt to this page" (a new chat only): the saved design whose look this page is to get. */
  adapt?: { host: string; id: string };
  /** Sent in Simplified mode: this request uses the default models and thinking, not the ones chosen in Advanced. */
  simple?: boolean;
};

export type CancelMessage = { type: 'ww:cancel'; requestId: string };

/** crop: only that part of the window (CSS pixels, with the screen's pixel ratio); fine: it has text or small parts, kept sharp. */
export type CaptureMessage = { type: 'ww:capture'; tabId: number; crop?: { x: number; y: number; w: number; h: number; dpr: number; fine: boolean } };
export type CaptureResponse = { ok: true; data: string } | { ok: false; error: string };

/** All writes to saved data go through the background worker's serialized queue. */
export type MutateMessage = { type: 'ww:mutate'; host: string } & (
  /** id = null turns every design for the host off. `enabled` defaults to true. */
  | { action: 'activate'; id: string | null; enabled?: boolean }
  | { action: 'setScope'; id: string; scope: DesignScope; path: string }
  /** Clears the token usage counters. */
  | { action: 'resetUsage' }
  /** Copies a saved design onto `host` (the target) with no AI call, and starts a conversation about it. */
  /** asCopy: a copy kept next to the original on the same site, named "Name 2". */
  | { action: 'copyDesign'; sourceHost: string; sourceId: string; scope: DesignScope; path: string; asCopy?: boolean }
  /** The design's chat (answered as conversationId), made when it has none yet: an installed theme has none until something is asked of it. */
  | { action: 'chatFor'; id: string }
  /** The design's chat starts over (one message, from its current version); the design is not changed. */
  | { action: 'clearChat'; id: string }
  /** Brings a cleared chat back as it was (within a day, while nothing new was asked in it). */
  | { action: 'undoClearChat'; id: string }
  /** Deletes a design and its chat. */
  | { action: 'delete'; id: string }
  /** Prepares a design's CSS for the website's publishing flow; the response carries the URL to open. */
  | { action: 'exportDraft'; id: string }
  /** Stores a small PNG favicon (data URL) for `host`, shown in the library next to its designs. */
  | { action: 'saveFavicon'; dataUrl: string }
  /** Makes a blurred, detail-free preview of design `id` from the tab that is open (only if it is on screen and switched on). */
  | { action: 'capturePreview'; id: string }
  /** Deletes every saved preview image. */
  | { action: 'clearThumbs' }
  | { action: 'rename'; id: string; name: string }
  /** The user approved the script of design `id` as it was shown: `hash` is the fingerprint of that text (shared/script.ts). */
  | { action: 'scriptApprove'; id: string; hash: string }
  /** Switches the script of design `id` off (its look stays) or on again. */
  | { action: 'scriptOff'; id: string; off: boolean }
  /** The user has just allowed user scripts in Chrome: what is approved is registered now. */
  | { action: 'scriptsSync' }
  | { action: 'deleteConversation'; id: string }
  /** "Go back to this version" on a chat entry (a replaced one comes back as a new version). */
  | { action: 'restore'; conversationId: string; messageId: string }
  /** Undo (-1) or redo (+1) one version of a chat's design: by the chat, or by its design (from the editor). */
  | { action: 'stepRevision'; conversationId?: string; designId?: string; dir: -1 | 1 }
  /**
   * Save or leaving Edit Mode: the hand edits of design `id` since its last version become a version. baseline (Edit Mode
   * starting): only a version saved before edits were kept takes the current ones as its own.
   */
  | { action: 'saveVersion'; id: string; baseline?: boolean }
  /**
   * Edit Mode's AI wrote, changed (`script`) or removed (null) the script of design `id`; with `create`, a design is made
   * for it when none applies here. It is saved as a version, with the hand edits made since the last one.
   */
  | { action: 'setScript'; id?: string; create?: { scope: 'site' | 'page'; path: string }; script: { code: string; about: string; siteCode?: boolean; change?: string; name?: string } | null }
  /** Saves the visual-editor edits of design `id`, or creates a design for them (`create`) when none applies here. */
  | { action: 'setEdits'; id?: string; create?: { scope: 'site' | 'page'; path: string }; edits: unknown; expectVersion?: number }
  /** A new, empty theme made by hand (with its own chat); it becomes the one switched on here. */
  | { action: 'newTheme'; scope: 'site' | 'page'; path: string }
  /** A new design left without anything in it (no message, no edit) is removed, with its chat. */
  | { action: 'dropIfEmpty'; id: string }
  /** Stores an image the user chose in the editor (a small data URL); the response carries its token. */
  | { action: 'saveArt'; dataUrl: string; w: number; h: number; still?: string; prompt?: string; made?: 'ai' | 'hand'; from?: string }
);

/** "Ask Claude about this element" (side panel only). */
/** mode: restyle the selected element (default), or add a new element next to or inside it. */
/** What the Claude box can ask to see around the selection before answering (gathered from the page by the panel). */
export type AiContextKind = 'parents' | 'children' | 'siblings' | 'similar' | 'page';
export const AI_CONTEXT_KINDS: AiContextKind[] = ['parents', 'children', 'siblings', 'similar', 'page'];
/**
 * One change from Claude: to the selection, to every element like it ("similar"), to the page, or to an element it
 * was shown (a ref like "e12"); in the normal look, or while pointed at or focused.
 */
export type AiChange = { target: string; state: 'normal' | 'hover' | 'focus'; css: Record<string, string> };
/** One request to the Claude box (docs/spec-claude-box.md). */
export type ClaudeMessage = {
  type: 'ww:claude';
  prompt: string;
  /** Lets the panel stop this request with a `ww:cancel` message. */
  requestId?: string;
  /** The selection (absent when nothing is selected), with what can be done to it. */
  el?: unknown;
  added?: boolean;
  canRewrite?: boolean;
  canDecorate?: boolean;
  canPlaceNext?: boolean;
  /** The page's outline (its main parts as refs), its colours and fonts, its language, and the person's date and time. */
  outline?: string;
  look?: string;
  lang?: string;
  today?: string;
  /** Paint pictures with the image model (the Paint pictures switch). */
  paint?: boolean;
  /** Interactive Effects is unticked for this website: no script is written. "Use site's own code" is ticked for it. */
  javascript?: boolean;
  siteCode?: boolean;
  /** The theme the edits are saved on (its website and id), when there is one: its script is shown to the AI. */
  host?: string;
  designId?: string;
  /** This selection's conversation so far, the names of what it added (a1, …), and what the selection was added for. */
  conversation?: string;
  names?: string[];
  addedFor?: string;
  /** What Claude may change besides "selection" (similar, page, r3, e12). */
  targets?: string[];
  /** What this conversation changed before, as it looks now. */
  context?: string;
  /** The selection's outline, its rules now, and a screenshot of it (base64 JPEG). */
  selOutline?: string;
  selRules?: string;
  shot?: string;
  /** Screenshots and snips the user attached to this message (base64 JPEG). */
  attached?: string[];
  /** Continuing a request: the messages so far, and what each of Claude's last calls gave. */
  transcript?: unknown[];
  results?: { id: string; text: string; image?: string; error?: boolean }[];
  /** Pictures painted earlier in this request (their ids), and the tokens it has used so far. */
  known?: string[];
  spent?: number;
};
/** The Claude box: paint one picture now (Claude sees it before using it). */
export type PaintMessage = { type: 'ww:paint'; id: string; prompt: string; shape?: string; transparent?: boolean; quality?: string; /** How large it shows (small, medium, large): it is kept at that size. */ size?: string; /** A stored picture's token: it is changed as the prompt says, the rest kept. */ editOf?: string; /** The user's own picture it is painted from (base64 JPEG, made small). */ photo?: string };
export type PaintResponse = { ok: true; token: string; image: string; w: number; h: number } | { ok: false; error: string };
/**
 * One step of a Claude box request: lookups Claude asked for, an answer to apply (painted pictures already stored, drawn
 * ones not yet: the panel cleans them), or its last words; the transcript to continue with, and the tokens it used.
 */
export type ClaudeResponse =
  | { ok: true; transcript: unknown[]; calls: { id: string; name: string; input: Record<string, unknown> }[]; plan?: { id: string; plan: ClaudePlan }; text: string; more: boolean; tokens: { in: number; out: number } }
  | { ok: false; error: string; cancelled?: true };

export type GenerateResponse =
  | { ok: true; conversation: Conversation; design: Design }
  | { ok: false; error: string; cancelled?: boolean; /** A passing fault (no connection, a busy provider): trying the same again may work. */ retry?: boolean };

// ---- Conversations -------------------------------------------------------

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** (assistant) This reply told the user a painted picture would have to be painted again, and asked: the next message is their answer. */
  asksRepaint?: boolean;
  createdAt: number;
  /** A user's message: the page (its path) it was sent from. Absent on messages from before this was kept. */
  path?: string;
  /** A user's message that was "Polish this page": that kind of page is not offered it again. */
  polish?: boolean;
  /** This turn included a screenshot of the page (the image itself is not stored). */
  screenshot?: boolean;
  /** How many screenshots or snips came with this message (when more than one). */
  screenshotCount?: number;
  /** Number of reference images the user attached (the images themselves are not stored). */
  imageCount?: number;
  /**
   * Assistant entries: the design as it stood after this one (enables going back to it). `edits` are the element
   * edits; versions saved before they were kept have none, and going back to one leaves the edits as they are.
   */
  snapshot?: { css: string; ops: DomOp[]; edits?: import('./edits').VisualEdit[]; script?: { code: string; about: string; siteCode?: boolean } };
  /** This reply could not do part of the request without a script, and Chrome's switch for user scripts is off: the panel shows how to turn it on. */
  needsJavascript?: boolean;
  /**
   * Not a reply: a version made another way. "edits": hand edits from Edit Mode; "restore": a replaced version brought
   * back. Both have an empty text and are never sent to the model as messages.
   */
  kind?: 'edits' | 'restore';
  /** What changed: the element edits a hand-edits version or a reply changed ("Heading “Welcome”: color, padding"). */
  changes?: string[];
  /** A revision that was undone and then replaced by a newer change (kept in the transcript, never applied again). */
  discarded?: boolean;
  usage?: Usage;
  /**
   * What the request this reply answers used, in credits (credits.ts): the account's own count before and after the
   * whole turn. Absent when that could not be told (own keys; the count unreadable; another request ran beside it).
   */
  credits?: number;
  /**
   * Development builds: what this reply cost in dollars, from the use each provider reported and its prices: every
   * model request of the turn (also the ones behind tools and checks), and the pictures painted or edited for it.
   */
  cost?: { llm: number; image: number; model?: string; arch?: 'legacy' | 'engine' };
}

export interface Conversation {
  id: string;
  host: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  /** The design this conversation is refining. */
  designId?: string;
  /**
   * The page outline sent with the first turn. Reused on later turns (same path) so the cached
   * prompt prefix stays byte-identical instead of changing with every fresh extraction.
   */
  pageContext?: { host?: string; path: string; text: string };
  /** Mirrors the design's scope for display in lists. */
  scope?: DesignScope;
  path?: string;
  messages: ChatMessage[];
  /** The applied revision (0-based index into revisionsOf); absent = the latest. */
  revisionIndex?: number;
  /** Back/Forward moves, shown as activity lines and told to the model. */
  events?: import('./revisions').RevisionEvent[];
  /** The settings the chat's first design was made with; later turns are refinements and do not reapply them. */
  /** (intensity and polish: older chats, read through levelOf; polish is ignored) */
  session?: { level?: number; intensity?: number; polish?: number };
}

/** How far a redesign goes. Every level is explained to the model; images are allowed separately. */
export const INTENSITY_LEVELS = [
  { level: 1, name: 'Subtle', hint: 'New colors, fonts and shapes; the layout stays' },
  { level: 2, name: 'Themed', hint: 'A cohesive themed setting' },
  { level: 3, name: 'Bold', hint: 'A bold rework of the page' },
  // (an extra beside the others: it goes as far as it can and costs accordingly, said under the row when chosen)
  { level: 4, name: 'Ultra', hint: 'Maximum creative transformation', warning: 'May use significantly more tokens.', extra: true },
] as const;
/** The level that goes as far as it can (shown apart from the others, with a warning). */
export const ULTRA_LEVEL = 4;
/**
 * Whether Ultra can be asked for (owner, 2026-12-31: not in version 1). Off, the panel does not show it and no new
 * design is made at it: one asked for at Ultra (a level kept from before, an Ultra theme given to another site) is
 * made at Bold. Everything that makes an Ultra design is kept as it is: true brings the level back (the words that
 * name what a plan includes then say "Bold and Ultra" again: the panel's, the website's, the server's planwords).
 */
export const ULTRA_OFFERED: boolean = false;
/** The levels a person can choose. */
export const OFFERED_LEVELS = INTENSITY_LEVELS.filter((l) => ULTRA_OFFERED || l.level !== ULTRA_LEVEL);
/** A level as it can be asked for now: Ultra, while it is not offered, is Bold. */
export const offeredLevel = (level: number): number => (!ULTRA_OFFERED && level === ULTRA_LEVEL ? ULTRA_LEVEL - 1 : level);
/** A design's level when none is known (designs from before levels were kept). */
export const DEFAULT_LEVEL = 1;
/** The level a new design starts at in the panel, until the person picks another: Themed. */
export const NEW_DESIGN_LEVEL = 2;
/** A safe level from anything (messages, storage): 1-4. Ultra only when it was asked for exactly: a number out of range never becomes the costly level. */
export const clampLevel = (v: unknown): number => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return DEFAULT_LEVEL;
  return n === ULTRA_LEVEL ? ULTRA_LEVEL : Math.min(3, Math.max(1, n));
};
/** The level of a design or chat, also when it was saved with the old five-step Intensity (1-2 Subtle, 3-4 Themed, 5 Bold). */
export const levelOf = (x?: { level?: number; intensity?: number } | null): number | undefined => {
  if (x?.level !== undefined) return clampLevel(x.level);
  if (x?.intensity === undefined) return undefined;
  const old = Math.round(Number(x.intensity));
  return !Number.isFinite(old) ? undefined : old <= 2 ? 1 : old <= 4 ? 2 : 3;
};

