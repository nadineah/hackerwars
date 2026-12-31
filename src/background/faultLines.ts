/**
 * The page's checks (content/checks.ts) as faults that keep a turn open: which lines name a fault, which of those the
 * page had already when the turn began (not this turn's to hold it open for), and what Claude is asked to fix.
 */

/**
 * A line of the page's checks that names a fault. (The clear faults: what the checks say "if not on purpose" of, like a
 * part that stands out or a site colour kept, is left to the AI and does not hold a turn open.)
 */
export const FAULT = /still too faint|^Logo \(|^Picture over|^Picture not seen|^Decoration cut off|^Text shown twice|^Text cut off|^See-through boxes|^Layout moved by your rules|^Split control pulled apart|^The same see-through colour painted twice|^Pointed at, still the site's own background|^An animation of yours shows nothing|has thrown (an error|\d+ errors)|The page did not answer: it is frozen|^The script did NOT start|^The script was NOT saved|^The script started and the page froze|^Still the site's colour inside what you just changed|^Words straight on a busy picture|^Hidden, but the space it had is still kept|^No picture behind the page|wider than the window|keep the site's own colours/m;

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

/**
 * For a follow-up: the fault lines the page already had as the turn began, set apart at the end under words that say
 * so. The AI minds what its own change did, and reads the others only for when they are what the user asked about
 * (2026-12-26: a fault that stayed from turn to turn was explained at the start of every reply). A part laid out
 * against another box stays where it is: that one is held for even when it was there before.
 */
export function oldFaultsApart(text: string, known: Set<string>): string {
  if (!known.size) return text;
  const keep: string[] = [];
  const old: string[] = [];
  for (const l of text.split('\n')) (FAULT.test(l) && known.has(faultKey(l)) && !ALWAYS.test(l) ? old : keep).push(l);
  return old.length ? `${keep.join('\n')}\nAs it was before this turn (not from your change: leave these, and do not mention them, unless they are what the user asked about):\n${old.join('\n')}` : text;
}

/**
 * Faults held for even when the page had them as the turn began. A part laid out against another box is never meant.
 * A script that threw, or an animation that shows nothing, is only found once the user approved the script and it
 * ran: by the next turn it is "old", and it is still broken.
 */
const ALWAYS = /^Layout moved by your rules|^An animation of yours shows nothing|has thrown (an error|\d+ errors)/;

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
    if (/^Layout moved by your rules/.test(l) && layoutAsked) return false;
    return ALWAYS.test(l) || !known.has(faultKey(l));
  });
  const shows = /Measured: about (\d+)% of the background picture shows[^\n]*/.exec(text);
  if (shows && Number(shows[1]) < 15) lines.push(`${shows[0].slice(0, 500)} Give the picture a place of its own (a band the CSS gives a height), or let the parts over it show it through.`);
  return lines.join('\n').slice(0, 1500);
}
