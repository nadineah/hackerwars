/**
 * What the engine asks of the page's content script (one message type, `ww:engine`). Every call is answered from the
 * page as it is now; none of them runs anything a model wrote.
 */
import type { Design } from '../shared/types';
import type { Box, QualityReport, Scene } from './types';
import type { QualityInput } from '../content/quality';

/** The document a session is bound to: the page as it was loaded then, at that address (path and query). */
export interface Bind {
  doc: string;
  at: string;
}

export type PageCall = (
  /** The page's groups. */
  | { call: 'scene'; max?: number; near?: Box }
  /** Remember the page as it is (before the design shows): the selectors whose boxes are compared later. */
  | { call: 'baseline'; selectors: string[] }
  /** Show this step of the draft, let the page settle, then answer with the new scene and the checks. */
  | { call: 'draft'; design: Design; session: string; ttlMs: number; quality: QualityInput; max?: number }
  | { call: 'keep'; session: string; ttlMs: number }
  | { call: 'end'; session: string }
  | { call: 'quality'; input: QualityInput }
  /** Which of these selectors lie under a window box (a reviewer's region). */
  | { call: 'at'; region: Box; selectors: string[] }
  /** For the parts a design changes: how many each selector finds now, and other selectors that find the same. */
  | { call: 'anchors'; selectors: string[] }
  /** Which of these variables of the site's hold a colour on the page now (answer: their names). */
  | { call: 'colours'; names: string[] }
  /** Before a screenshot: is anything private showing, and hide what is typed; after it: show it again. */
  | { call: 'mask'; on: boolean }
  /** After a screenshot: is the page still blanked by the mask with this token (nothing appeared, nothing wore off)? */
  | { call: 'masked'; token: string }
  /** Is the page still the one the session is bound to? */
  | { call: 'ping' }
) & { bind?: Bind };

export interface DraftAnswer {
  ok: boolean;
  why?: string;
  /** The page is no longer the one the session was bound to (reloaded, or gone to another address). */
  gone?: boolean;
  scene?: Scene;
  report?: QualityReport;
}
/** Other ways to find the same parts (content/anchors.ts), and the page's path they were found on. */
export interface Anchors {
  at: string;
  ways: Record<string, { n: number; alts: string[] }>;
}
export interface MaskAnswer {
  /** Why no screenshot may be taken of the page as it is (a password field is showing, …); null: it may. */
  sensitive: string | null;
  /** The mask that is on now (asked about again after the screenshot). */
  token?: string;
}
