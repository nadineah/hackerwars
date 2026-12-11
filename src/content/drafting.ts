/**
 * A design being made, shown on the real page before it is saved (spec §9.4, §16). It lives only in this page's
 * memory: the engine sends each checked step, the page shows it in place of the saved design, and nothing is written
 * until the session commits. Stopping, failing, or the engine going quiet takes it off again, so the saved design is
 * what shows. It is bound to this page's site, and ends by itself when its time is up (a worker that was stopped
 * cannot leave a half-made design on the page).
 */
import type { Design } from '../shared/types';
import { slotOf } from '../shared/scope';

interface Drafting {
  design: Design;
  /** The session it belongs to (a step from another session is refused). */
  session: string;
  until: number;
}

let now: Drafting | null = null;
let timer: number | undefined;

export const drafted = (): Design | null => (now && Date.now() < now.until ? now.design : null);
export const draftSession = (): string | null => (drafted() ? now!.session : null);

function arm(ttlMs: number, changed: () => void): void {
  const ttl = Math.min(120_000, Math.max(5_000, ttlMs));
  now!.until = Date.now() + ttl;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    // the engine went quiet (its worker stopped, the panel closed): the saved design shows again
    if (endDraft()) changed();
  }, ttl + 50);
}

/** Shows a step of the draft; false when it is not for this page's site, or another session is drafting here. */
export function setDraft(design: Design, session: string, ttlMs: number, changed: () => void): boolean {
  if (design.host !== location.hostname) return false;
  if (drafted() && now!.session !== session) return false;
  now = { design, session, until: 0 };
  arm(ttlMs, changed);
  changed();
  return true;
}

/** Keeps a draft showing while the engine is thinking (no new step yet). */
export function keepDraft(session: string, ttlMs: number, changed: () => void): boolean {
  if (!drafted() || now!.session !== session) return false;
  arm(ttlMs, changed);
  return true;
}

/** Takes the draft off; true if there was one. `session`: only that session's. */
export function endDraft(session?: string): boolean {
  if (!now || (session !== undefined && now.session !== session)) return false;
  now = null;
  window.clearTimeout(timer);
  timer = undefined;
  return true;
}

/**
 * The designs to show while a draft is on: the draft in place of its saved self, and instead of any other design in
 * its slot (as saving it will leave things). Once the saved design is newer than the draft, the draft is done.
 */
export function withDraft(saved: Design[]): Design[] {
  const d = drafted();
  if (!d) return saved;
  const stored = saved.find((x) => x.id === d.id);
  if (stored && stored.updatedAt > d.updatedAt) {
    endDraft();
    return saved;
  }
  return [...saved.filter((x) => x.id !== d.id && !(x.enabled && slotOf(x) === slotOf(d))), d];
}
