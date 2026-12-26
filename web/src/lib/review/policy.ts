import type { Reads } from '../db';
import type { CheckType, ModerationSettings } from '../tables';

/**
 * The rules theme review works by. Every check records the policy version it was run under, and every person who
 * submits records the submission terms they accepted: change a version when its meaning changes.
 */

/** How checks decide (thresholds, what blocks, the category map below). */
export const POLICY_VERSION = 'review-2026-12-15-shield';
/** The submission terms people accept before their first public submission (app/terms, app/community-guidelines). */
export const TERMS_VERSION = 'publishing-2026-12-15';

/** Every check, in the order they run. */
export const CHECKS: { type: CheckType; name: string }[] = [
  { type: 'validation', name: 'Submission validation' },
  { type: 'security', name: 'Security validation' },
  { type: 'script', name: 'Script security review' },
  { type: 'assets', name: 'Asset extraction and rendering' },
  { type: 'hash', name: 'Known-CSAM hash matching' },
  { type: 'text', name: 'Text moderation' },
  { type: 'images', name: 'Image moderation' },
  { type: 'technical', name: 'Technical theme validation' },
];
export const checkName = (type: CheckType): string => CHECKS.find((c) => c.type === type)?.name ?? type;

/** Always required, whatever the settings say: nobody can approve past these failing. */
export const ALWAYS_REQUIRED: CheckType[] = ['validation', 'security', 'assets'];
/**
 * Always among the required checks, whatever the stored settings say (settings saved before it existed do not name
 * it): a theme with JavaScript whose review is flagged, failed to run or is not set up needs a written reason. For a
 * theme with no script the check passes at once, so nothing changes for those.
 */
export const ALWAYS_REVIEWED: CheckType[] = ['script'];

export const DEFAULT_SETTINGS: ModerationSettings = {
  perDay: 10,
  outstanding: 5,
  packageBytes: 3_000_000,
  assetBytes: 1_500_000,
  assets: 24,
  required: ['validation', 'security', 'script', 'assets', 'text', 'images', 'technical'],
  timeoutMs: 30_000,
  retries: 2,
  // (always: a picture that was not screened for known material is never published)
  requireHashMatching: true,
  thresholds: {},
  reportsPerDay: 50,
  notifyByEmail: true,
  retentionDays: 90,
};

/** The settings as stored, with anything missing or out of range set to its default. Security checks cannot be turned off. */
export function settingsFrom(stored: Partial<ModerationSettings> | undefined): ModerationSettings {
  const s = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  const whole = (v: unknown, d: number, min: number, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d);
  const known = new Set(CHECKS.map((c) => c.type));
  return {
    perDay: whole(s.perDay, DEFAULT_SETTINGS.perDay, 1, 200),
    outstanding: whole(s.outstanding, DEFAULT_SETTINGS.outstanding, 1, 100),
    packageBytes: whole(s.packageBytes, DEFAULT_SETTINGS.packageBytes, 10_000, 50_000_000),
    assetBytes: whole(s.assetBytes, DEFAULT_SETTINGS.assetBytes, 10_000, 20_000_000),
    assets: whole(s.assets, DEFAULT_SETTINGS.assets, 1, 200),
    // ('hash' is governed by requireHashMatching, not by this list)
    required: [...new Set([...ALWAYS_REQUIRED, ...ALWAYS_REVIEWED, ...(Array.isArray(s.required) ? s.required : []).filter((c): c is CheckType => known.has(c) && c !== 'hash')])],
    timeoutMs: whole(s.timeoutMs, DEFAULT_SETTINGS.timeoutMs, 2_000, 120_000),
    retries: whole(s.retries, DEFAULT_SETTINGS.retries, 0, 5),
    requireHashMatching: true,
    thresholds: Object.fromEntries(Object.entries(s.thresholds ?? {}).filter(([k, v]) => k in CATEGORIES && typeof v === 'number' && v > 0 && v <= 1)),
    reportsPerDay: whole(s.reportsPerDay, DEFAULT_SETTINGS.reportsPerDay, 1, 100),
    notifyByEmail: s.notifyByEmail !== false,
    retentionDays: whole(s.retentionDays, DEFAULT_SETTINGS.retentionDays, 7, 3650),
  };
}

export async function moderationSettings(db: Reads): Promise<ModerationSettings> {
  return settingsFrom((await db.get('config', 'moderation'))?.moderation);
}

/**
 * Web Whimsy's own reading of a provider's categories: which part of the Community Guidelines each one is about.
 * A provider's flag is a prompt for a person, not a finding: the admin decides (an override needs a written reason).
 * `childSafety`: never shown in passing (the submission's pictures are held, and it goes to the restricted incidents).
 */
export const CATEGORIES: Record<string, { guideline: string; childSafety?: boolean }> = {
  sexual: { guideline: 'Sexual content and nudity' },
  'sexual/minors': { guideline: 'Child safety', childSafety: true },
  harassment: { guideline: 'Harassment' },
  'harassment/threatening': { guideline: 'Threats' },
  hate: { guideline: 'Hate' },
  'hate/threatening': { guideline: 'Hate and threats' },
  illicit: { guideline: 'Illegal goods or acts' },
  'illicit/violent': { guideline: 'Illegal goods or acts (violent)' },
  'self-harm': { guideline: 'Self-harm' },
  'self-harm/intent': { guideline: 'Self-harm' },
  'self-harm/instructions': { guideline: 'Self-harm' },
  violence: { guideline: 'Violence' },
  'violence/graphic': { guideline: 'Graphic violence' },
};
export const guidelineOf = (category: string): string => CATEGORIES[category]?.guideline ?? category;

/** Reasons an admin can give for rejecting (the user is told the label, and the admin's own explanation). */
export const REJECTION_CATEGORIES = [
  { id: 'guidelines', label: 'It breaks the Community Guidelines' },
  { id: 'sexual', label: 'Sexual content or nudity' },
  { id: 'hate', label: 'Hate, harassment or threats' },
  { id: 'violence', label: 'Violence or gore' },
  { id: 'security', label: 'It is unsafe, or deceives people about the website' },
  { id: 'copyright', label: 'It uses work its maker has no right to share' },
  { id: 'broken', label: 'It does not work, or breaks the website' },
  { id: 'quality', label: 'It is not ready for the library' },
  { id: 'misleading', label: 'Its name, description or screenshots are misleading' },
  { id: 'other', label: 'Another reason (explained below)' },
] as const;
export const rejectionLabel = (id: string): string => REJECTION_CATEGORIES.find((c) => c.id === id)?.label ?? 'Another reason';

/** What people can report a published theme for. Child safety has its own, restricted path (safety/incidents.ts). */
export const REPORT_CATEGORIES = [
  { id: 'inappropriate', label: 'Inappropriate content' },
  { id: 'copyright', label: 'Copyright infringement' },
  { id: 'security', label: 'A security concern (it hides or fakes important controls)' },
  { id: 'misleading', label: 'Misleading content' },
  { id: 'broken', label: 'Broken theme' },
  { id: 'other', label: 'Something else against the Community Guidelines' },
] as const;
/** Reports made before these categories, as they were labelled then. */
export const OLD_REPORT_LABELS: Record<string, string> = {
  harmful: 'Harmful or deceptive', sensitive: 'Targets a sensitive page', 'personal-info': 'Personal information in previews', sexual: 'Sexual or inappropriate',
};
export const reportLabel = (id: string): string => REPORT_CATEGORIES.find((c) => c.id === id)?.label ?? OLD_REPORT_LABELS[id] ?? id;
