import { INTEGRATION_PROTOCOL_VERSION, type Appearance, type PathScope, type ThemeVersionSummary } from './format';

/**
 * The ONLY messages the website may send the extension (chrome.runtime.sendMessage with the extension id,
 * allowed by the manifest's "externally_connectable" for the website's origins). The extension validates
 * the sender's origin and every field; anything unlisted is rejected. There is no way to run code,
 * read page contents, read other storage or change arbitrary settings through this channel.
 */
export const PROTOCOL = INTEGRATION_PROTOCOL_VERSION;

export type ExtCapability = 'install-theme' | 'preview-theme' | 'installed-list' | 'draft-export' | 'my-designs' | 'review-preview' | 'install-collection';

/** The most themes a collection holds (the website's limit, and the most the extension takes in one request). */
export const MAX_COLLECTION_THEMES = 24;

export type PingRequest = { type: 'whimsyweb:ping'; protocol: number };
export type InstallRequest = {
  type: 'whimsyweb:install';
  protocol: number;
  themeId: string;
  /** Pin an exact version (the one the visitor was looking at). Omit for "current". */
  versionId?: string;
};
/**
 * A collection: several themes of one maker, asked about in ONE confirmation. The extension reads the collection from
 * the website itself (GET /api/v1/collections/{id}: every theme as GET /api/v1/themes/{id} gives it, in one answer),
 * checks every theme exactly as it checks a single one, shows them all, and installs the ones the person leaves
 * ticked. Each theme counts as a theme taken, as when applied alone.
 */
export type InstallCollectionRequest = { type: 'whimsyweb:install-collection'; protocol: number; collectionId: string };
/** What the website says a collection is: its name, its maker, and its public themes in its maker's order. */
export interface CollectionSummary {
  collectionId: string;
  slug: string;
  title: string;
  creator: { username: string };
  themes: ThemeVersionSummary[];
}
/** Shows a theme on its website in a new tab, until that page is left. Nothing is installed. */
export type PreviewRequest = { type: 'whimsyweb:preview'; protocol: number; themeId: string; versionId?: string };
export type StatusRequest = { type: 'whimsyweb:status'; protocol: number; requestId: string };
export type InstalledRequest = { type: 'whimsyweb:installed'; protocol: number };
export type GetDraftRequest = { type: 'whimsyweb:get-draft'; protocol: number; draftId: string };
export type UninstallRequest = { type: 'whimsyweb:uninstall'; protocol: number; themeId: string };
/** The person's own designs (not themes taken from the library), for the sharing page to list. Read in the page only, never sent on. */
export type MyDesignsRequest = { type: 'whimsyweb:my-designs'; protocol: number };
/** Prepares one of them for sharing, as the panel's Share does: answers with a draft id for get-draft. */
export type ShareDesignRequest = { type: 'whimsyweb:share-design'; protocol: number; designId: string };
/** For moderators: shows a submitted (not yet public) version on its website in a new tab, like a preview. The server checks they are one. */
export type ReviewPreviewRequest = { type: 'whimsyweb:review-preview'; protocol: number; submissionId: string };

/** Signs the extension in as the person signed in on the website. `state` is what the extension sent them there with. */
export type SignInRequest = { type: 'whimsyweb:sign-in'; protocol: number; state: string } & ({ token: string } | { refreshToken: string });
/** The website signed out: the extension does too, when it is signed in as the same person. */
export type SignOutRequest = { type: 'whimsyweb:sign-out'; protocol: number; uid: string };
export type ExtRequest = SignInRequest | SignOutRequest | PingRequest | InstallRequest | InstallCollectionRequest | PreviewRequest | StatusRequest | InstalledRequest | GetDraftRequest | UninstallRequest | MyDesignsRequest | ShareDesignRequest | ReviewPreviewRequest;

export type ErrorCode =
  | 'bad-request'
  | 'unsupported-protocol'
  | 'forbidden-origin'
  | 'not-found'
  | 'unavailable' // unpublished / moderated / removed
  | 'invalid-theme' // failed validation inside the extension
  | 'integrity' // hash mismatch
  | 'too-old' // extension older than the theme requires
  | 'network'
  | 'unsupported-target' // not a website themes can be for
  | 'busy'
  | 'declined'
  | 'not-allowed' // not for this account (its free themes used, say): the message says why and what to do
  | 'failed';

export type ExtError = { ok: false; code: ErrorCode; message: string };

export type PingResponse = { ok: true; protocol: number; extensionVersion: string; capabilities: ExtCapability[] };
export type InstallResponse = { ok: true; requestId: string };
export type PreviewResponse = { ok: true; previewing: true };

/**
 * Lifecycle of an install request. "applied" is only reported once the extension has really stored the
 * theme and switched it on; the website must never claim success before that.
 */
export type InstallState = 'awaiting-confirmation' | 'applied' | 'declined' | 'failed';
/** What became of one theme of a collection: applied now, had already (and on), left unticked, or not applied (why). */
export interface CollectionThemeResult {
  themeId: string;
  title: string;
  hostname: string;
  state: 'applied' | 'had' | 'skipped' | 'failed';
  message?: string;
  code?: ErrorCode;
}
export type StatusResponse = {
  ok: true;
  requestId: string;
  state: InstallState;
  /** (for a collection: its first theme) */
  themeId: string;
  /** A collection was asked for: it, and each of its themes ("applied" overall when at least one was). */
  collectionId?: string;
  themes?: CollectionThemeResult[];
  version?: number;
  hostname?: string;
  /** True when a tab on the target site is open and the theme is active there right now. */
  activeOnOpenTab?: boolean;
  message?: string;
  code?: ErrorCode;
};

export interface InstalledTheme {
  themeId: string;
  versionId: string;
  version: number;
  hostname: string;
  enabled: boolean;
  title: string;
}
export type InstalledResponse = { ok: true; themes: InstalledTheme[] };
export type UninstallResponse = { ok: true };

/** A theme exported from the extension for publishing on the website. Structured data, never a URL parameter. */
export interface ExportedDraft {
  title: string;
  hostname: string;
  pathScope: PathScope;
  css: string;
  appearance?: Appearance;
  /** Its pictures, to be taken in by the website: where `token` is in the CSS goes the name it gives each. */
  pictures?: { token: string; data: string }[];
  /** Pictures that could not come along (left blank in the CSS), each with why, in plain words, for the maker. */
  left?: string[];
  /** Its JavaScript, when it has one: shared only after the website's checks and an administrator's approval of this exact text. */
  script?: import('./script').ThemeScript;
}
export type GetDraftResponse = { ok: true; draft: ExportedDraft };

export interface MyDesign {
  id: string;
  name: string;
  hostname: string;
  /** The page it is for, when it is for one page only. */
  path?: string;
  updatedAt: number;
  /** A small picture of it on its website, when the extension has one (a data: URL). */
  thumb?: string;
}
export type MyDesignsResponse = { ok: true; designs: MyDesign[] };
export type ShareDesignResponse = { ok: true; draftId: string };

export type SignInResponse = { ok: true; signedIn: true };
export type SignOutResponse = { ok: true; signedOut: boolean };
export type ExtResponse = SignInResponse | SignOutResponse | PingResponse | InstallResponse | PreviewResponse | StatusResponse | InstalledResponse | GetDraftResponse | UninstallResponse | MyDesignsResponse | ShareDesignResponse | ExtError;

export const isExtError = (r: unknown): r is ExtError => !!r && typeof r === 'object' && (r as { ok?: unknown }).ok === false;

/** Compare dotted extension versions ("0.2.0" < "0.10.0"). */
export function versionAtLeast(have: string, need: string): boolean {
  const a = have.split('.').map((n) => parseInt(n, 10) || 0);
  const b = need.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return true;
}
