import type { Day, Journey } from '../../../server/src/core/stats';
import type { Detection } from './safety/detect';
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
  /** The incident (safety/incidents.ts) because of which they may not share for now. */
  sharingPaused?: string | null;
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
  /** Hidden because of a copyright notice. */
  copyrightAt?: number | null;
  /** The child safety incident because of which nobody may see it, or delete it. */
  heldBy?: string | null;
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
  /** The child safety incident because of which nobody at all may see it. */
  heldBy?: string | null;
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
  /** For child safety (reason "child-safety"): its incident, and the picture it is about. */
  incidentId?: string;
  asset?: string | null;
  /** A copyright notice: what it says, and whether someone has still to be told. */
  claim?: CopyrightClaim;
  tell?: boolean;
}
export interface CopyrightClaim {
  work: string;
  name: string;
  email: string;
  contact: string;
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
  /** Stopped altogether; or suspended: may not share, and nothing of theirs is shown. */
  frozen?: boolean;
  noSharing?: boolean;
  /** Themes they have downloaded. */
  themes?: { had?: string[] };
}
/** When an account first took each step (the server's too: server/src/core/stats.ts), and the limits it ran into. */
export type JourneyDoc = Journey & { id: string };
export interface Hit {
  id: string;
  uid: string;
}
/** Someone on the waitlist (the server's too), by the SHA-256 of their address. */
export interface Waiting {
  id: string;
  email: string;
  invitedAt?: number;
  mail?: 'pending' | 'sent' | 'failed' | 'off';
  tries?: number;
  /** The one that says they are on it. */
  hello?: Waiting['mail'];
  helloTries?: number;
  /** Whether we were told of them. */
  news?: 'pending' | 'sent';
  noMail?: boolean;
  leave?: string;
}
/** A picture waiting for Remake (server/src/core/remake.ts): here only to unlink it from an account that is closed. */
export interface RemakeWaiting {
  id: string;
  uid: string;
  seenBy?: string[];
}
/** What was already told about a day's costs. */
export interface Alert {
  id: string;
  level: number;
}
/** A day's numbers (server/src/core/stats.ts). */
export type DayDoc = Day & { id: string };
/** Who a Stripe customer is (the server's too). */
export interface Customer {
  id: string;
  uid: string;
}
/** Something locked away (safety/evidence.ts). */
export interface EvidenceFile {
  name: string;
  sha256: string;
  md5: string;
  bytes: number;
  what: string;
  uploadedAt: number | null;
  public: boolean;
}
/** A child safety incident (safety/incidents.ts). Each part has its own state, so that none overwrites another's. */
export interface Incident {
  id: string;
  createdAt: number;
  /** Not decided yet; and whether the worker has something to do, and until when one is doing it. */
  open: boolean;
  busy: boolean;
  lease: number;
  source: 'hash' | 'ai' | 'user_report';
  /** Recognised as known; thought to be by the general AI check; or only said to be by someone. */
  classification: 'known_match' | 'suspected' | 'allegation';
  uid: string;
  themeId: string | null;
  versionId: string | null;
  reports: number;
  access: 'never_public' | 'restricted' | 'removed' | 'restored';
  account: { state: 'active' | 'sharing_paused' | 'suspending' | 'suspended' | 'restoring' | 'failed'; error: string };
  evidence: { state: 'pending' | 'quarantined' | 'failed' | 'destroying' | 'destroyed'; files: EvidenceFile[]; place: '' | 'dedicated' | 'fallback'; until: number | null; legalHold: boolean; error: string };
  scan: { state: 'pending' | 'off' | 'error' | 'done'; results: Detection[] };
  report: { state: 'not_required' | 'assessment' | 'pending' | 'finishing' | 'submitted' | 'failed'; id: string; openId: string; finishing?: boolean; by: '' | 'api' | 'hand'; test: boolean; attempts: number; nextTry: number; error: string; submittedAt: number | null };
  told: string;
  toldAt: number;
}
export interface IncidentLog {
  id: string;
  incidentId: string;
  who: string;
  what: string;
  at: number;
}
export interface Config {
  id: string;
  open?: boolean;
  emails?: string[];
  /** "safety": who NCMEC may contact (written here too). */
  firstName?: string;
  lastName?: string;
  /** "contact": server/src/core/contact.ts. */
  support?: string;
  safety?: string;
  copyright?: string;
  waitlist?: string;
  address?: string;
  agent?: string;
  /** "ai": the most to spend in a day. */
  dailyCapUsd?: number;
}
