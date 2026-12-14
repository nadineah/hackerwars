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
  /** Whether this report hid the theme: it then holds it until it is answered (repo/holds.ts). Older ones: assumed so. */
  hid?: boolean;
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
  /** "inbox": more business addresses to sort mail by (the contact ones are always included), e.g. billing@. */
  mailboxes?: { address: string; category: string }[];
  /** "ai": the most to spend in a day. */
  dailyCapUsd?: number;
}

/**
 * A copyright (DMCA) case (repo/copyright.ts): one notice, and what came of it. A notice is an allegation, never a finding;
 * `status` is where the case is, and the theme's own state (hidden or not) is kept on the theme. Dates are the real ones
 * (the counter-notice window runs from `counter.receivedAt`, not from when anyone looked at it).
 */
export interface CopyrightCase {
  id: string;
  themeId: string;
  /** The version the notice was about, and its maker. */
  versionId: string | null;
  ownerId: string;
  /** The notice's report (repo/moderation.ts), when it came through the form; or how it came. */
  reportId: string | null;
  source: 'form' | 'email';
  claim: CopyrightClaim;
  noticeAt: number;
  /**
   * kept_down: a recorded decision (with counsel) keeps the theme down, and keeps holding it. decision: the worker would
   * not restore it (late, missed): a person decides; it holds meanwhile. settled: this case no longer holds the theme,
   * but something else did when it was due back; whoever lifts the last hold puts it back (repo/holds.ts).
   */
  status: 'notice' | 'needs_info' | 'taken_down' | 'counter_received' | 'counter_valid' | 'court_hold' | 'decision' | 'kept_down' | 'restored' | 'settled' | 'withdrawn' | 'dismissed';
  takenDownAt: number | null;
  counter: CounterNotice | null;
  counterValidAt: number | null;
  /** When the owner confirmed they sent the counter-notice on to the claimant (from Zoho). */
  forwardedAt: number | null;
  /** The restoration window (business-days.ts), set when a counter-notice is found valid. */
  restoreEarliest: number | null;
  restoreLatest: number | null;
  restoredAt: number | null;
  courtNoticeAt: number | null;
  closedNote: string;
  /** For a notice by email: the parts the law asks for, as the owner found them in it, and where the original is. */
  noticeChecks?: { location: string; goodFaith: boolean; perjury: boolean; signature: string; reference: string };
  /** Counter-notices returned as incomplete (the maker may send a corrected one). */
  countersReturned?: number;
  updatedAt: number;
}
export interface CounterNotice {
  name: string;
  address: string;
  phone: string;
  email: string;
  /** What was removed and where it was. */
  material: string;
  /** Sworn: removed by mistake or misidentification; consents to the court's jurisdiction; accepts service. */
  mistake: boolean;
  jurisdiction: boolean;
  service: boolean;
  signature: string;
  receivedAt: number;
  source: 'form' | 'email';
}

/**
 * Something the owner has to do (repo/tasks.ts): look at a notice, send an email from Zoho, decide on a restoration.
 * One per thing to do (the id says what for), so reminders never pile up twice.
 */
export interface Task {
  id: string;
  source: { kind: 'copyright' | 'incident' | 'report' | 'email' | 'system'; id: string };
  kind: string;
  title: string;
  /** What to do, and for emails the text to send (copied into Zoho). */
  text: string;
  /** Who it goes to, for an email to send. */
  to: string;
  priority: 'urgent' | 'normal';
  status: 'open' | 'done' | 'dismissed';
  /** An internal target, not a legal deadline (those are on the case). */
  dueAt: number;
  createdAt: number;
  doneAt: number | null;
  doneBy: string | null;
  /** For a sent email: the owner's note (a Zoho reference, or when). */
  doneNote: string;
}

/**
 * A business email, copied from the mailbox provider (lib/inbox) so it can be read beside cases: VIEWING ONLY, replies
 * are written in Zoho. Only safe plain text is kept: no HTML, no images, no attachments (only that there were some), and
 * no link is ever followed or made clickable. The id comes from the provider's own (account and message), so a message
 * is never kept twice.
 */
export interface InboxMessage {
  id: string;
  provider: string;
  accountId: string;
  folderId: string;
  messageId: string;
  /** The Message-ID header, and the ones it answers (In-Reply-To, References): conversations are grouped by these. */
  headerId: string;
  references: string[];
  /** The conversation: the first message of it we know of (by the headers above), else this one. */
  threadId: string;
  /**
   * The business address it came to, matched against the configured ones (Delivered-To when the provider gives it, else
   * To and CC; '' when none matches), and what that address is for.
   */
  mailbox: string;
  category: InboxCategory;
  /** What the addresses said; an admin may change `category`. */
  autoCategory: InboxCategory;
  from: string;
  fromName: string;
  replyTo: string;
  to: string[];
  cc: string[];
  subject: string;
  receivedAt: number;
  /** The message as plain text, cut to a safe length. For safety mail, links are removed altogether. */
  text: string;
  hasAttachments: boolean;
  /** Safety mail: written details only, behind one more click; never attachments, never sent anywhere else. */
  restricted: boolean;
  /** Local state, not written back to Zoho (the token only reads). */
  unread: boolean;
  archived: boolean;
  /** Where it is listed: its category, or "archived:" and its category (one field, so a box is one search: repo/inbox.ts). */
  shelf: InboxCategory | `archived:${InboxCategory}`;
  /** Safety mail whose alert to the owner has not gone yet (sent, and tried again, by sync.ts). */
  alertPending?: boolean;
  /** Answered from Zoho, as an admin says (with when, or a reference): never claimed by the site itself. */
  repliedAt: number | null;
  repliedNote: string;
  /** A case it belongs to (a copyright case, a child safety incident, a report). */
  caseRef: { kind: 'copyright' | 'incident' | 'report'; id: string } | null;
  syncedAt: number;
}
export type InboxCategory = 'support' | 'copyright' | 'safety' | 'billing' | 'waitlist' | 'other';
/** Where reading one mailbox account got to, and how it went (lib/inbox/sync.ts). */
export interface InboxSync {
  id: string;
  provider: string;
  /** The newest message already kept: the next pass reads back to a little before it (overlap: nothing is missed). */
  newestAt: number;
  lastOkAt: number | null;
  lastTryAt: number;
  failures: number;
  error: string;
  /** When the owner was last alerted about it failing (so an alert is not repeated every few minutes). */
  alertedAt: number | null;
  /** A pass that had more to read than it could: where the next one carries on, and the newest it had seen. */
  resume: { start: number; newest: number; failed?: number | null } | null;
  /** Mail older than this was never read here (the first pass reads back so far): it is only in Zoho. */
  since?: number;
  /** When the last few days were read again in full (a daily check that nothing was missed). */
  checkedAt?: number;
  /** A pass in progress holds the account until then (two passes never read it at once), renewed as it goes. */
  leaseUntil?: number | null;
  leaseToken?: string;
  /** The oldest message that could not be read: every pass reads back to it until it has been. */
  retryFrom?: number | null;
}
