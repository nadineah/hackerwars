// Which lines of the page's checks keep a turn open, and which a follow-up had already (src/background/faultLines.ts).
import { FAULT, faultKey, faultKeys, faultsIn } from '../src/background/faultLines';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const box = (what: string, colour: number) => `See-through boxes of the site's that are solid now, over other parts: ${what} (64x64, now rgb(${colour}, 234, 216)) lies over span#title. The site lays them over the page.`;
const start = ['Readability: 30 texts checked.', box('div#docs-branding-container', 243), 'Parts that blended in before (see-through, or the colour of what is behind them) and stand out now as patches: input#search (44x28).'].join('\n');
const known = faultKeys(start);
ok('only fault lines are known faults (not notes like readability or blended parts)', known.size === 1 && FAULT.test(box('x', 1)), [...known]);
ok('the same fault measured a little differently is still the one the page had', faultsIn(box('div#docs-branding-container', 240), known) === '');
ok('a new part under the same heading is a new fault (Codex review 2026-12-22: a 60-character key made it look known)', faultsIn(box('div#brand-logo-wrap', 243), known).startsWith('See-through boxes'), faultsIn(box('div#brand-logo-wrap', 243), known));
ok('the key leaves numbers out, and names in', faultKey('Text cut off (input.a, "Club 2026"): 199px') === faultKey('Text cut off (input.a, "Club 2027"): 206px') && faultKey('Text cut off (input.a)') !== faultKey('Text cut off (input.b)'));
const layout = 'Layout moved by your rules: div.panel (56x841 at 1384,59 -> 56x56 at 1384,59). Put them back.';
ok('a part laid out against another box is held for even when the turn began with it', faultsIn(layout, faultKeys(layout)) === layout);
ok('...but not when the submission says the user asked for the move (layout: true; Codex review 2026-12-22)', faultsIn(layout, new Set(), true) === '');
ok('a picture that hardly shows is asked about', /Give the picture a place of its own/.test(faultsIn('Measured: about 8% of the background picture shows in the window now.')));
ok('a part hidden with its space still kept is held for (2026-12-23: the AI said it had taken the space back)', faultsIn('Hidden, but the space it had is still kept (nothing around it took its place, so a gap is left): div.side (56x841 at 1384,59).', new Set()).startsWith('Hidden, but'));
ok('a first design from Themed up with no picture behind the page is held for (2026-12-23: small accents alone looked plain)', faultsIn('No picture behind the page: at this intensity the theme needs the setting itself behind the whole page.', new Set()).startsWith('No picture'));
ok('nothing to hold for: empty', faultsIn('Readability: fine.\nPop-ups take the design\'s colours.') === '');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
