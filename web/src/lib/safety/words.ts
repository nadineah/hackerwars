import type { Incident } from '../tables';
import type { Status } from './incidents';

/** How incidents are spoken of on the admin pages. */
export const STATUS_WORDS: Record<Status, string> = {
  USER_REPORTED: 'Reported by a user',
  ACCESS_RESTRICTED: 'Hidden, waiting for you',
  CSAM_SUSPECTED: 'Suspected',
  KNOWN_CSAM_MATCH: 'Known CSAM recognised',
  KNOWN_HARMFUL_MATCH: 'Known harmful material recognised, waiting for you',
  PROVIDER_TEST: 'Provider test media (a drill)',
  REPORTING_ASSESSMENT_REQUIRED: 'Suspected, waiting for you',
  REPORT_PENDING: 'Being reported to NCMEC',
  REPORT_SUBMITTED: 'Reported to NCMEC',
  REPORT_FAILED: 'Could not be reported',
  EVIDENCE_RETENTION_ACTIVE: 'Reported, evidence kept',
  LEGAL_HOLD: 'Legal hold',
  CLOSED: 'Closed',
};
export const CLASS_WORDS: Record<Incident['classification'], string> = {
  known_match: 'Known CSAM (Arachnid Shield)',
  known_harmful: 'Known harmful or abusive material (Arachnid Shield, not classed as CSAM)',
  provider_test: 'Test media or a drill: nothing real',
  suspected: 'Suspected, not confirmed',
  allegation: 'Someone’s report, not confirmed',
};
export const SOURCE_WORDS: Record<Incident['source'], string> = { hash: 'Fingerprint matching', ai: 'General AI check', user_report: 'A user' };
export const MODE_WORDS: Record<string, string> = { off: 'Off: nothing is sent', mock: 'Mock: drills go to a pretend NCMEC, nothing leaves the server', test: 'NCMEC’s test system: drills only', live: 'NCMEC production' };
export const when = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
