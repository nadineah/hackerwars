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
  /** The public submission policy they accepted (review/policy.ts), and when: asked again when it changes materially. */
  publishingTerms?: { version: string; at: number } | null;
}
export interface Pointer {
  id: string;
  to: string;
}

export type ThemeStatus = 'draft' | 'published' | 'unpublished';
/**
 * draft: being edited by its maker. pending: submitted for review, frozen (never changed again). rejected / withdrawn: a
 * submitted version that was not published (kept, frozen). published: the one the public gets. retired: published before.
 */
export type VersionState = 'draft' | 'pending' | 'rejected' | 'withdrawn' | 'published' | 'retired';
/** What the public sees of a theme besides its CSS: the published listing, or the maker's working copy of it. */
export interface MetaSnapshot {
  title: string;
  description: string;
  tags: string[];
  appearance: Appearance;
  compatNotes: string;
  previews: Preview[];
}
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
  versions: { id: string; version: number; state: VersionState; publishedAt: number | null; changeNotes: string; cssHash: string; pictures: string[]; /** It has JavaScript. */ script?: boolean; /** An administrator withdrew this version's JavaScript (its look stays): who, when, why. It stays withdrawn, also after a later version is published. */ scriptRevoked?: { by: string; at: number; reason: string } }[];
  previews: Preview[];
  saves: number;
  /**
   * Curation, set by us: in the library's "most saved" order (its first), themes with a rank come before the rest, lowest
   * first, and then by saves. Never shown, so it says nothing to anyone about how popular a theme is. Null or missing: none.
   */
  rank?: number | null;
  check: ThemeCheck | null;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  /** To search by, kept up to date by put() in repo/themes.ts. */
  previewIds: string[];
  pictures: string[];
  appealed: boolean;
  /**
   * The maker's working copy of the listing (lib/review): edits go here, never to the published listing above, which only
   * an admin's approval changes. Null or missing: the same as the published listing.
   */
  draftMeta?: MetaSnapshot | null;
  /** The submission waiting for review (one at a time), if any. */
  pendingSubmissionId?: string | null;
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
  /** Its JavaScript, when it has one (part of `hash`): published only after the script check and an administrator's approval. */
  script?: import('../../../theme-core/src').ThemeScript | null;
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
/**
 * Themes of one maker, bundled under a name (repo/collections.ts). It holds no theme itself: what others see of it is
 * the themes in it that are public at that moment, and it is listed only while at least two are.
 */
export interface Collection {
  id: string;
  ownerId: string;
  slug: string;
  title: string;
  description: string;
  /** Its themes, in the maker's order: only their own. */
  themeIds: string[];
  /** public: everyone sees it. private: only its maker does. */
  status: 'public' | 'private';
  /** A moderator made it private: its maker cannot make it public again. */
  hiddenBy?: 'moderation' | null;
  createdAt: number;
  updatedAt: number;
}
/** Someone said a collection's name or description should not be shown. */
export interface CollectionReport {
  id: string;
  collectionId: string;
  reporterId: string | null;
  detail: string;
  status: 'open' | 'actioned' | 'dismissed';
  createdAt: number;
  resolvedBy: string | null;
  resolvedAt: number | null;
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
  /** About a theme that is gone (repo/gone.ts): `themeId` is the id of its record in goneThemes. */
  gone?: boolean;
  /** For child safety (reason "child-safety"): its incident, and the picture it is about. */
  incidentId?: string;
  asset?: string | null;
  /** A copyright notice: what it says, and whether someone has still to be told. */
  claim?: CopyrightClaim;
  /** Whether this report hid the theme: it then holds it until it is answered (repo/holds.ts). Older ones: assumed so. */
  hid?: boolean;
  /** What kind of report may hide a theme at once (repo/moderation.ts createReport). Older hiding reports: sexual. */
  hideKind?: 'sexual' | 'violent' | null;
  /**
   * Such a report that did not hide the theme, and why: this version was cleared after an earlier review, the reporter's
   * earlier hiding reports were dismissed too often, or they used up today's hiding allowance for that kind.
   */
  whyNotHidden?: 'cleared' | 'distrusted' | 'allowance' | null;
  tell?: boolean;
  /** The exact version that was reported (the published one at the time). */
  versionId?: string | null;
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
  /** Themes they have downloaded (`open`: the accessibility ones among them; `before`: decorative ones an earlier account of theirs took). */
  themes?: { had?: string[]; open?: string[]; before?: number; sorted?: boolean };
  /** Introductory AI left (the server's: server/src/core/account.ts). */
  intro?: number;
  /** The one-way mark of the address it is used under (the server's: server/src/core/claims.ts). */
  claimKey?: string;
}
/**
 * What is free once for each person (the server's: server/src/core/claims.ts), kept under a one-way mark of an address.
 * Written here only when an account is deleted: what it had left. `gone`: when Firestore deletes the record by itself.
 */
/**
 * A theme that was public and is gone (repo/gone.ts): what it was, the fingerprints of its pictures, when, and who made
 * it: `uid` while their account exists, then only `marks`, the one-way marks of their address (the ids of `claims`).
 */
export interface GoneTheme {
  id: string;
  slug: string;
  hostname: string;
  pictures: string[];
  publishedAt: number | null;
  deletedAt: number;
  uid: string;
  marks: string[];
  /** When a moderator had its pictures refused for good (after a report), and which of them that block itself put on the refused list. */
  blockedAt?: number | null;
  blockedPictures?: string[];
}
export interface ClaimDoc {
  id: string;
  uid: string;
  intro: number;
  themes: number;
  at: number;
  gone?: Date;
}
/** When an account first took each step (the server's too: server/src/core/stats.ts), and the limits it ran into. */
export type JourneyDoc = Journey & { id: string };
export interface Hit {
  id: string;
  uid: string;
}
/** Someone on the waitlist (the server's too), by the SHA-256 of their address. */
/** A change of email address waiting for the new address to be confirmed (id: the hash of the link's secret). */
export interface EmailChange {
  id: string;
  userId: string;
  email: string;
  createdAt: number;
  expiresAt: number;
}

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
  /**
   * known_match: recognised as known CSAM (Shield "csam"). known_harmful: recognised as known harmful or abusive material of
   * children that the provider does not class as CSAM (Shield "harmful-abusive-material"): blocked like a match, reported
   * only if an admin decides it is reportable. provider_test: the provider's harmless test media (a drill: never reported).
   * suspected: thought to be by a general AI check. allegation: only said to be by someone.
   */
  classification: 'known_match' | 'known_harmful' | 'provider_test' | 'suspected' | 'allegation';
  uid: string;
  themeId: string | null;
  versionId: string | null;
  /** A theme submission held by review (its own pictures are the evidence, not the theme's live ones). */
  submissionId?: string | null;
  /**
   * A reporting drill an admin started: a harmless generated picture, sent only to the mock or to NCMEC's test system,
   * never to production. Real incidents are never sent anywhere but production.
   */
  drill?: boolean;
  reports: number;
  access: 'never_public' | 'restricted' | 'removed' | 'restored';
  account: { state: 'active' | 'sharing_paused' | 'suspending' | 'suspended' | 'restoring' | 'failed'; error: string };
  /** none: nothing is kept in the evidence bucket (only what a provider recognised, or what is reported, ever is). */
  evidence: { state: 'none' | 'pending' | 'quarantined' | 'failed' | 'destroying' | 'destroyed'; files: EvidenceFile[]; place: '' | 'dedicated' | 'fallback'; until: number | null; legalHold: boolean; error: string };
  scan: { state: 'pending' | 'off' | 'error' | 'done'; results: Detection[] };
  report: {
    state: 'not_required' | 'assessment' | 'pending' | 'finishing' | 'submitted' | 'failed';
    /** NCMEC's report number (its confirmation), once it is finished. */
    id: string;
    openId: string;
    finishing?: boolean;
    by: '' | 'api' | 'hand';
    /** Sent to NCMEC's test system, or to the built-in mock: NOT a real report. */
    test: boolean;
    /** Where it went, or would go: off, mock, test or live. */
    mode?: string;
    /** The admin who said to send it, where production reporting is not automatic. */
    approvedBy?: string;
    /** The last tries, oldest first: when, and what happened. */
    tries?: { at: number; what: string }[];
    attempts: number;
    nextTry: number;
    error: string;
    submittedAt: number | null;
  };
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
/**
 * A signed-in browser (lib/auth.ts): its id travels in the session cookie, so one session can be ended on its own (signing
 * out), and all of them at once (signing out everywhere). Nothing secret is kept here.
 */
export interface WebSession {
  id: string;
  uid: string;
  createdAt: number;
  expiresAt: number;
  /** Set when it was signed out (or everywhere was). */
  endedAt: number | null;
  /** A short description of the browser, to recognise it by (never shown to anyone else). */
  device: string;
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
  /** "ai": the most introductory (free) AI all accounts together may use in a day and in a week (server/src/core/freecap.ts). */
  freeDayCapUsd?: number;
  freeWeekCapUsd?: number;
  /** "admins": who holds the highest role (the most sensitive settings); when unset, the first of `emails`. */
  owners?: string[];
  /** "moderation": the theme review settings (review/policy.ts, settingsFrom fills in the rest). */
  moderation?: Partial<ModerationSettings>;
  /** "dmca": the designated agent and its registration (lib/dmca.ts dmcaFrom reads it). */
  dmca?: unknown;
  /** "safetyHealth": what the safety worker last found when it checked the providers (no secrets, no material). */
  checks?: Record<string, { ok: boolean; detail: string; at: number }>;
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

// ------------------------------------------------------------------------------------------ theme review (lib/review)

export type SubmissionStatus = 'SUBMITTED' | 'PROCESSING' | 'PENDING_REVIEW' | 'CHECK_ERROR' | 'CHANGES_REQUESTED' | 'APPROVED' | 'PUBLISHED' | 'REJECTED' | 'WITHDRAWN' | 'QUARANTINED' | 'SUPERSEDED';
export type CheckResult = 'PENDING' | 'RUNNING' | 'PASSED' | 'FLAGGED' | 'FAILED' | 'ERROR' | 'SKIPPED' | 'NOT_CONFIGURED';
export type CheckType = 'validation' | 'security' | 'script' | 'assets' | 'hash' | 'text' | 'images' | 'technical';

/** One item of what was submitted: a screenshot, an uploaded picture its CSS uses, or a drawing in its CSS. */
export interface SubmittedAsset {
  kind: 'preview' | 'picture' | 'drawing';
  /** The media id (screenshots, pictures), or the drawing's own fingerprint. */
  ref: string;
  sha256: string;
  bytes: number;
}

/**
 * A theme, or a change to one, sent for review: exactly what would be published, frozen (the version, the listing, the
 * pictures). Nothing becomes public without an admin approving this very package (`packageHash`).
 */
export interface Submission {
  id: string;
  themeId: string;
  versionId: string;
  versionNumber: number;
  submitterId: string;
  type: 'new' | 'update';
  status: SubmissionStatus;
  /** The published version when it was sent (an update): it stays published until this one is. */
  previousVersionId: string | null;
  previousVersionNumber: number | null;
  meta: MetaSnapshot;
  /** Picture fingerprints its CSS uses. */
  pictures: string[];
  assets: SubmittedAsset[];
  packageHash: string;
  packageBytes: number;
  policyVersion: string;
  createdAt: number;
  updatedAt: number;
  /** Higher first in the queue (flags, errors, age). */
  priority: number;
  /** Each check's latest result, and what stands out (kept here so that the queue is one search). */
  summary: Partial<Record<CheckType, CheckResult>>;
  flagged: boolean;
  categories: string[];
  blocking: boolean;
  checkErrors: boolean;
  /** Checks waiting to run (a first run, or reruns), and until when a worker holds it. */
  queued: CheckType[];
  lease: number;
  /** Who holds the lease: every write while processing checks it, so a late or second worker changes nothing. */
  leaseToken?: string;
  /** Explanations an admin recorded for going ahead despite a flag, or a check that could not run. */
  overrides: { check: CheckType; by: string; at: number; reason: string }[];
  reviewerId: string | null;
  decidedAt: number | null;
  decision: { action: 'approve' | 'reject' | 'changes'; by: string; at: number; category: string; internal: string; userText: string } | null;
  publishedAt: number | null;
  publishError: string;
  /** Its pictures must not be shown, not even to admins in passing (a safety flag): only words and counts. */
  restricted: boolean;
  incidentId: string | null;
}

export interface CheckFinding {
  code: string;
  message: string;
  severity: 'block' | 'warn' | 'info';
  /** The asset it is about (a review asset id, or a submitted asset's ref). */
  asset?: string;
}
/** One run of one check on one submission. Never overwritten: a rerun is a new record (`run`). */
export interface CheckRun {
  id: string;
  submissionId: string;
  check: CheckType;
  run: number;
  name: string;
  provider: string;
  providerVersion: string;
  policyVersion: string;
  result: CheckResult;
  startedAt: number;
  finishedAt: number | null;
  findings: CheckFinding[];
  categories: { name: string; flagged: boolean; score: number | null; input: string }[];
  error: string;
  retries: number;
  assetIds: string[];
  /** A failure nobody can approve past (security, the package itself, required fingerprint matching). */
  blocking: boolean;
  /** Estimated, in US dollars. */
  costUsd: number;
  /** Kept with the record itself, so that a crash before the decision cannot lose it: a child-safety category was flagged... */
  childSafety?: boolean;
  /** ...or a trusted provider recognised known material (its reference: only ever read for the restricted incident). */
  known?: { ref: string; provider: string; classification?: string; test?: boolean; matchType?: 'exact' | 'near' | null } | null;
  /** The known-material check: one record per picture scanned (never the picture, never a way to it). */
  scans?: ScanRecord[];
}

/** What a known-material provider said about one picture of a submission. */
export interface ScanRecord {
  kind: SubmittedAsset['kind'];
  /** The submitted item (media id, or the drawing's fingerprint). */
  ref: string;
  provider: string;
  state: 'NOT_CONFIGURED' | 'PENDING' | 'NO_MATCH' | 'MATCH' | 'ERROR';
  classification: string;
  matchType: 'exact' | 'near' | null;
  test: boolean;
  /** Of the bytes that were scanned. */
  sha256: string;
  contentType: string;
  httpStatus: number;
  attempts: number;
  ms: number;
  at: number;
  error: string;
}

/** A picture made for review (a drawing rendered, a screenshot as it was checked): private, admins only. */
export interface ReviewAsset {
  id: string;
  submissionId: string;
  kind: SubmittedAsset['kind'];
  ref: string;
  sha256: string;
  /** Not to be shown (a safety flag). */
  held: boolean;
  createdAt: number;
}

/** A moderation answer for an exact picture or text, by provider, model and policy: reused only while all are the same. */
export interface ModerationCache {
  id: string;
  result: CheckResult;
  categories: CheckRun['categories'];
  at: number;
}

/** Whether someone may publish to the public library (their own private themes are never affected). By user id. */
export interface Privilege {
  id: string;
  restriction: { kind: 'temporary' | 'indefinite' | 'permanent'; reason: string; since: number; until: number | null; by: string } | null;
  history: { action: 'restrict' | 'restore'; kind: string; reason: string; at: number; by: string; until: number | null }[];
}

/** Append-only: what an admin (or the system) did, and to what. */
export interface AdminAction {
  id: string;
  adminId: string;
  action: string;
  targetType: 'submission' | 'theme' | 'user' | 'report' | 'config' | 'incident' | 'collection';
  targetId: string;
  before: string;
  after: string;
  reason: string;
  userText: string;
  at: number;
}

/** A private note by an admin. Never shown to anyone else. */
export interface AdminNote {
  id: string;
  targetType: 'submission' | 'theme' | 'user' | 'report' | 'incident';
  targetId: string;
  by: string;
  text: string;
  at: number;
}

/** Something a person is told about their themes (on their account; emailed too when mail is set up). */
export interface Notice {
  id: string;
  userId: string;
  kind: 'received' | 'published' | 'changes' | 'rejected' | 'removed' | 'restricted' | 'restored' | 'deleted';
  themeId: string | null;
  title: string;
  text: string;
  /** What the moderator wrote to the maker, shown in its own space (older notices have it inside text). */
  message?: string;
  at: number;
  read: boolean;
  /** Closed by its person (the × in the Notification Center): no longer shown. */
  dismissed?: boolean;
  mail: 'pending' | 'sent' | 'failed' | 'off';
}

export interface ModerationSettings {
  perDay: number;
  outstanding: number;
  packageBytes: number;
  assetBytes: number;
  assets: number;
  /** Checks that must have PASSED (or have a recorded exception) before approval. Validation and security always are. */
  required: CheckType[];
  timeoutMs: number;
  retries: number;
  /** Publication needs fingerprint matching that is set up and working (the highest role only). */
  requireHashMatching: boolean;
  /** A category counts as flagged at or above this score, as well as whenever the provider flags it. */
  thresholds: Record<string, number>;
  reportsPerDay: number;
  notifyByEmail: boolean;
  /** Days before the pictures made for review of a rejected, withdrawn or superseded submission are deleted. */
  retentionDays: number;
}
