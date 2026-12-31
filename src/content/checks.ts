/**
 * What the page's own checks found, for the AI (docs/spec-picture-tool.md): readability (text and icons, which the
 * readability fixes already corrected where they could), the site's pop-ups (themed by the design's --ww-popup-*
 * colours, or left as the site's), the site's logo against what is behind it, the design's own pictures lying over the
 * page's words, how much of a background picture shows, and anything wider than the window. All of
 * it is worked out here, with no AI; the AI hears it after every save and can ask for it again with its check tool.
 */
import { getContrastReport } from './contrast';
import { popupsThemed } from './popups';
import { checkLogo } from './logo';
import { decorationsCut, picturesCovered, picturesOverWords, picturesUnseen, pinnedOverFittedPicture } from './overlap';
import { doubledText } from './doubled';
import { blendedParts } from './blended';
import { paintedCovers } from './seeThrough';
import { layoutShifts } from './layout';
import { splitControls } from './joined';
import { siteColoursLeft } from './leftover';
import { hoverLeft } from './hoverLeft';
import { pictureShows } from './pictureShows';
import { animationsHeld, rulesWithoutEffect, spaceKept } from './tookEffect';
import { scriptLogName, scriptMark } from '../shared/script';

/** At most this many problems are named, each briefly. */
const MAX_NAMED = 6;

/**
 * How the script of a design shown here stands, as the page knows it: running (the mark the running script leaves),
 * with any errors it threw, or not running. Until the user approves a script's text it does not run, so nothing it
 * does can be seen: said plainly, so that a reply does not claim otherwise.
 */
export function scriptLines(scripted: string[]): string[] {
  const data = document.documentElement.dataset;
  return scripted.slice(0, 2).map((id) => {
    const mark = scriptMark(id);
    if (!data[mark]) return 'The design\'s script is not running on this page. Nothing it does can be seen or tried now, so your reply says what it will do, not that it works.';
    const errors = Number(data[`${mark}Errors`] ?? 0);
    // (what it logged: its last lines, as the wrapper keeps them)
    let logged: string[] = [];
    try {
      const kept: unknown = JSON.parse(document.head?.querySelector(`meta[name="${scriptLogName(id)}"]`)?.getAttribute('content') ?? '[]');
      if (Array.isArray(kept)) logged = kept.filter((l): l is string => typeof l === 'string').slice(-8).map((l) => l.replace(/\s+/g, ' ').slice(0, 160));
    } catch {
      /* nothing readable was logged */
    }
    const log = logged.length ? ` It logged (last lines): ${logged.map((l) => `"${l}"`).join(' | ')}` : ' It logged nothing.';
    return errors
      ? `The design's script is running and has thrown ${errors === 1 ? 'an error' : `${errors} errors`}; the first: "${(data[`${mark}Error`] ?? '').slice(0, 200)}". Find the cause and send the script again, corrected.${log}`
      : `The design's script is running, with no error so far.${log}`;
  });
}

export function pageChecks(contrastOn: boolean, turn: { before?: { id: string; css: string } | null; changed?: string[]; prev?: { id: string; css: string } | null; added?: { selector: string; body: string }[] } = {}, scripted: string[] = []): string {
  const lines: string[] = [];
  // (how the design's script stands is said first: a long report is cut at its end)
  try {
    lines.push(...scriptLines(scripted));
  } catch {
    /* nothing to say */
  }
  if (contrastOn) {
    const r = getContrastReport();
    const left = r.failures.filter((f) => !f.reached);
    lines.push(`Readability: ${r.checked} texts and icons checked; ${r.fixed} were too faint and were corrected automatically${r.unknown ? `; ${r.unknown} could not be judged (over a picture or gradient: check those yourself)` : ''}${left.length ? `; ${left.length} still too faint:` : '; none left too faint.'}`);
    for (const f of left.slice(0, MAX_NAMED)) lines.push(`  ${f.selector.slice(0, 90)} "${f.text.slice(0, 30)}" ${f.ratio.toFixed(1)}:1 (${f.color} on ${f.background})`);
    if (left.length > MAX_NAMED) lines.push(`  …and ${left.length - MAX_NAMED} more`);
  } else lines.push('Readability fixes are switched off by the user: check text contrast yourself.');
  lines.push(popupsThemed() ? 'Pop-ups (tooltips, menus, dialogs) take the design\'s --ww-popup-* colours.' : 'Pop-ups (tooltips, menus, dialogs) keep the site\'s own colours: set :root { --ww-popup-bg; --ww-popup-text; --ww-popup-border } in your CSS to theme them.');
  try {
    for (const f of checkLogo().faults) lines.push(`Logo (${f.target}): ${f.details}. To fix: ${f.suggestion}.`);
  } catch {
    /* a page whose logo cannot be looked at has no word on it */
  }
  try {
    lines.push(...picturesOverWords());
    lines.push(...picturesUnseen());
    lines.push(...picturesCovered());
    lines.push(...decorationsCut());
    lines.push(...pinnedOverFittedPicture());
    lines.push(...doubledText());
  } catch {
    /* a page that cannot be asked what lies at a point has no word on it */
  }
  // what the design changed that it did not mean to (each on its own: one that cannot be worked out leaves the others)
  for (const check of [() => paintedCovers(), () => blendedParts(), () => layoutShifts(turn.before), () => splitControls(), () => siteColoursLeft(turn.changed ?? []), () => hoverLeft(), () => animationsHeld(), () => (turn.prev && turn.added?.length ? rulesWithoutEffect(turn.prev, turn.added) : []), () => (turn.prev && turn.added?.length ? spaceKept(turn.prev, turn.added) : [])]) {
    try {
      lines.push(...check());
    } catch {
      /* nothing to say */
    }
  }
  const wide = document.documentElement.scrollWidth - window.innerWidth;
  if (wide > 4) lines.push(`The page is ${wide}px wider than the window (a sideways scroll): something you added or sized overflows.`);
  const picture = pictureShows();
  if (picture) lines.push(picture);
  return lines.join('\n');
}
