/**
 * The page's checks (content/checks.ts) as faults that keep a turn open: which lines name a fault, which of those the
 * page had already when the turn began (not this turn's to hold it open for), and what Claude is asked to fix.
 */

/**
 * A line of the page's checks that names a fault. (The clear faults: what the checks say "if not on purpose" of, like a
 * part that stands out or a site colour kept, is left to the AI and does not hold a turn open.)
 */
export const FAULT = /still too faint|^Logo \(|^Picture over|^Picture not seen|^Text shown twice|^Text cut off|^See-through boxes|^Layout moved by your rules|^Split control pulled apart|^Still the site's colour inside what you just changed|^Words straight on a busy picture|^Hidden, but the space it had is still kept|^No picture behind the page|wider than the window|keep the site's own colours/m;

/**
 * A fault line known by what it names (every part in it), not by its measurements: the numbers are left out, so a
 * size or colour measured a little differently is the same fault, and a part newly named makes it a new one.
 */
export const faultKey = (line: string): string => line.replace(/\d+(\.\d+)?/g, '#').slice(0, 600);

/** How much of the picture behind the page shows, as a report says it (undefined: it says nothing of one). */
export const backdropShare = (report: string): number | undefined => {
  const m = /Measured: about (\d+)% of the background picture shows/.exec(report);
  return m ? Number(m[1]) : undefined;
};
/**
 * In a follow-up: is how much of the picture behind the page shows this turn's to answer for? Only when the turn made
 * it show clearly less than it did as the turn began (or there was none then). Seen 2026-12-24: asked for a rounder
 * search box, the AI was then told that only 14% of the background picture showed, as it had before, and to fix it;
 * it made the header and the sidebar more see-through, which nobody had asked for.
 */
export const backdropIsThisTurns = (note: string, atStart: number | undefined): boolean => {
  const now = backdropShare(note);
  return now === undefined || atStart === undefined || now < atStart - 5;
};
/**
 * What a follow-up is told after a save, without the measure of the picture behind the page when that is not this
 * turn's to answer for. The measure is said twice in such a message (by itself, and among the page's checks): both
 * go, so the AI is neither told of it nor held for it (Codex review).
 */
export const withoutOldBackdrop = (text: string, atStart: number | undefined): string =>
  backdropIsThisTurns(text, atStart) ? text : text.replace(/[ \t]*Measured: about \d+% of the background picture shows[^\n]*/g, '').replace(/\n{3,}/g, '\n\n');

/** The faults in a report, by their keys (what the page had as a turn began). */
export const faultKeys = (report: string): Set<string> => new Set(report.split('\n').filter((l) => FAULT.test(l)).map(faultKey));

/**
 * The lines of a saved-design message that name a measured fault: the checks' fault lines not already `known`, and a
 * background picture that hardly shows. A part laid out against another box is never meant: it is held for even when
 * it was there before this turn.
 */
export function faultsIn(text: string, known: Set<string> = new Set(), layoutAsked = false): string {
  // (a layout change the submission says the user asked for, layout: true, is not held for)
  const lines = text.split('\n').filter((l) => {
    if (!FAULT.test(l)) return false;
    const layout = /^Layout moved by your rules/.test(l);
    if (layout && layoutAsked) return false;
    return layout || !known.has(faultKey(l));
  });
  const shows = /Measured: about (\d+)% of the background picture shows[^\n]*/.exec(text);
  if (shows && Number(shows[1]) < 15) lines.push(`${shows[0].slice(0, 500)} Give the picture a place of its own (a band the CSS gives a height), or let the parts over it show it through.`);
  return lines.join('\n').slice(0, 1500);
}
