import type { Journey } from '../../../server/src/core/stats';
import type { Appearance, LicenseId, PathScope } from '../../../theme-core/src';

/** What is kept, collection by collection (db.ts). Times are milliseconds. */

/** Someone with an account; the id is Firebase's, the same everywhere. All but `email` is public. */
export interface Person {
  id: string;
  email: string;
  username: string;
  displayName: string;
  bio: string;
  avatarId: string | null;
  official: boolean;
  createdAt: number;
}
export interface Pointer {
  id: string;
  to: string;
}

export type ThemeStatus = 'draft' | 'published' | 'unpublished';
export type VersionState = 'draft' | 'published' | 'retired';
export interface Preview {
  id: string;
  mediaId: string;
  role: 'before' | 'after' | 'extra';
  position: number;
  alt: string;
}
export type CheckState = 'passed' | 'refused' | 'appealed' | 'approved' | 'denied';
/** What the check before publishing said about a theme, as it was then. */
export interface ThemeCheck {
  fingerprint: string;
  state: CheckState;
  reason: string;
  appeal: string;
  createdAt: number;
}
export interface Theme {
  id: string;
  ownerId: string;
  slug: string;
  title: string;
  description: string;
  hostname: string;
  tags: string[];
  appearance: Appearance;
  status: ThemeStatus;
  license: LicenseId;
  compatNotes: string;
  unpublishedBy: 'owner' | 'moderation' | null;
  /** Reported, and hidden until a moderator has looked; and the version one found fine. */
  hiddenAt: number | null;
  clearedVersionId: string | null;
  currentVersionId: string | null;
  /** Every version, newest first, without its CSS (that is in `versions`). */
  versions: { id: string; version: number; state: VersionState; publishedAt: number | null; changeNotes: string; cssHash: string; pictures: string[] }[];
  previews: Preview[];
  saves: number;
  check: ThemeCheck | null;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  /** To search by, kept up to date by put() in repo/themes.ts. */
  previewIds: string[];
  pictures: string[];
  appealed: boolean;
}
export interface Issue {
  code: string;
  message: string;
  line?: number;
}
export interface Version {
  id: string;
  themeId: string;
  version: number;
  hostname: string;
  pathScope: PathScope;
  css: string;
  formatVersion: number;
  minExtensionVersion: string | null;
  changeNotes: string;
  hash: string;
  validationStatus: 'valid' | 'invalid';
  validationReport: { errors: Issue[]; warnings: Issue[] };
  createdAt: number;
}

/** An uploaded picture; `hash` is the fingerprint of artwork, which themes name it by. */
export interface Media {
  id: string;
  ownerId: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  hash: string | null;
  createdAt: number;
}
export interface Picture {
  id: string;
  mediaId: string;
}
export interface RefusedPicture {
  id: string;
  reason: string;
  createdAt: number;
}
export interface Save {
  id: string;
  userId: string;
  themeId: string;
  createdAt: number;
}
export interface Report {
  id: string;
  themeId: string;
  reporterId: string | null;
  reason: string;
  detail: string;
  status: 'open' | 'actioned' | 'dismissed';
  createdAt: number;
  resolvedBy: string | null;
  resolvedAt: number | null;
  resolutionNote: string | null;
}
export interface ModLog {
  id: string;
  actorId: string | null;
  action: string;
  themeId: string | null;
  note: string;
  createdAt: number;
}
/** CSS a moderator took down, by its owner: they cannot publish it again as a new theme (others may use the same CSS). */
export interface TakenDown {
  id: string;
  createdAt: number;
}
/** `gone`: when Firestore may delete it. */
export interface Count {
  id: string;
  n: number;
  gone: Date;
}
export interface Account {
  id: string;
  plan?: string;
  frozen?: boolean;
  /** Themes they have downloaded. */
  themes?: { had?: string[] };
}
/** When an account first took each step (the server's too: server/src/core/stats.ts), and the limits it ran into. */
export type JourneyDoc = Journey & { id: string };
export interface Hit {
  id: string;
  uid: string;
}
/** Who a Stripe customer is (the server's too). */
export interface Customer {
  id: string;
  uid: string;
}
export interface Config {
  id: string;
  open?: boolean;
  emails?: string[];
}
