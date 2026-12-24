// The click-target rule lives in every prompt, and the outline tells the model the real sizes.
import { firstDirection, systemPromptFor } from '../src/background/anthropic';
import { BOX_SYSTEM } from '../src/background/elementAi';
import { COST, GOAL, PITFALLS, SUMMARY, USABILITY } from '../src/background/commonRules';
import { clampLevel, INTENSITY_LEVELS, levelOf } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`);
};

for (const [p, art] of [['anthropic', false], ['openai', false], ['openai', true]] as const) {
  const t = systemPromptFor(p, art);
  ok(`${p}${art ? ' + illustrations' : ''}: never smaller, nothing covering, no hiding clickable elements`, /never make any link, button, input, select or other clickable element smaller than it is now/i.test(t) && /Nothing may cover a clickable element/.test(t) && /pointer-events:none/.test(t) && /Do not hide a clickable element/.test(t));
  ok(`${p}${art ? ' + illustrations' : ''}: readability targets apply in every state`, /Readable text: whenever you set or change a background/.test(t) && /4.5:1 for normal text and 3:1 for large text, in every state/.test(t) && /size, weight and spacing for secondary text/.test(t));
  ok(`${p}${art ? ' + illustrations' : ''}: the model is told the outline carries current sizes`, /current size in pixels of links, buttons/.test(t));
}
ok('the old, vaguer wording is gone', !/controls must stay clickable, do not hide essential navigation unless asked/.test(systemPromptFor('anthropic', false)));
ok('Simple follows the brief without mandatory decoration counts', /one clear visual idea/.test(systemPromptFor('anthropic', false)) && !/5-7 colours|2-3 recurring motifs|Avoid flat single-colour/.test(systemPromptFor('anthropic', false)));
ok('no minimum animation count at any level', [1, 2, 3].every((l) => !/at least three animated/.test(systemPromptFor('anthropic', true, l))));
for (const provider of ['anthropic', 'openai'] as const) {
  const prompts = [1, 2, 3].map((level) => systemPromptFor(provider, false, level));
  // (a first Bold or Ultra design hears its must-haves on the same, last line)
  const chosen = /\n\nThe user chose Intensity: (\w+)\.[^\n]*$/;
  ok(`${provider}: every level explains all three, and says which one the user chose, last`, prompts.map((p) => chosen.exec(p)?.[1]).join() === 'Subtle,Themed,Bold' && prompts.every((p) => /- Subtle: [^\n]*existing|- Subtle: [^\n]*layout, visual hierarchy and local contrast/.test(p) && /- Themed: /.test(p) && /- Bold: recompose the page/.test(p)));
  ok(`${provider}: the levels share one text, only the choice differs`, new Set(prompts.map((p) => p.replace(chosen, ''))).size === 1);
  ok(`${provider}: Subtle keeps art beside text; Themed allows readable backdrops`, /- Subtle: [^\n]*surface directly behind text solid/.test(prompts[0]) && /- Themed: [^\n]*Artwork can sit behind text that has a readable backing/.test(prompts[0]));
  ok(`${provider}: all levels preserve native and custom player controls and the same contrast targets`, prompts.every((p) => /Preserve native video and audio controls and custom player controls/.test(p) && /4.5:1 for normal text and 3:1 for large text/.test(p)));
  ok(`${provider}: a refinement keeps the levels and the choice, without the first-design brief`, /The user chose Intensity: Themed\.$/.test(systemPromptFor(provider, false, 2, true)) && !/one clear visual idea/.test(systemPromptFor(provider, false, 2, true)));
}
ok('without a level, Subtle', /The user chose Intensity: Subtle\.$/.test(systemPromptFor('anthropic', false)));
ok('OpenAI with images gets the art director and how to ask for pictures; without, the CSS designer pointing at Allow Artwork', /visual art director/.test(systemPromptFor('openai', true, 1)) && /"illustrations" field/.test(systemPromptFor('openai', true, 1)) && /checking "Allow Artwork"/.test(systemPromptFor('openai', false, 3)) && !/"illustrations" field/.test(systemPromptFor('openai', false, 3)));

ok('old five-step levels map to the three: 1-2 Subtle, 3-4 Themed, 5 Bold; a new level wins; unknown stays unknown', [1, 2, 3, 4, 5].map((i) => levelOf({ intensity: i })).join() === '1,1,2,2,3' && levelOf({ level: 2, intensity: 5 }) === 2 && levelOf({}) === undefined && levelOf(undefined) === undefined);

ok('the chat and the Add or modify box share the same rules: usability, goal, cost and the one summary', [USABILITY, PITFALLS].every((r) => systemPromptFor('anthropic', false).includes(r)) && [USABILITY, PITFALLS, GOAL, COST, SUMMARY].every((r) => BOX_SYSTEM.includes(r)));

ok('a design names the colours of pop-ups it cannot see', /--ww-popup-bg[^\n]*--ww-popup-text[^\n]*--ww-popup-border/.test(systemPromptFor('anthropic', false)));

// a first design is dependable, a follow-up attempts whatever is asked (owner, 2026-12-18)
ok('a first design is told to be dependable; a follow-up to attempt whatever is asked', /first design of this conversation/.test(systemPromptFor('anthropic', false, 2)) && !/This is a follow-up/.test(systemPromptFor('anthropic', false, 2)) && /This is a follow-up/.test(systemPromptFor('anthropic', false, 2, true)) && !/first design of this conversation/.test(systemPromptFor('anthropic', false, 2, true)));
const light = ['host: a.test', 'site tone: light (text mostly on #ffffff)'].join('\n');
const dir = (prompt: string, more: object = {}) => firstDirection({ pageContext: light, prompt, ...more } as Parameters<typeof firstDirection>[0]);
ok('a first design keeps the page light when the request names no dark look', /stays light/.test(dir('enchanted forest')) && /stays light/.test(dir('cozy cottagecore')));
ok('...and is left free when it does (dark, night, cyberpunk)', dir('dark forest') === '' && dir('a night sky') === '' && dir('cyberpunk neon') === '');
ok('...a dark page stays dark unless a light look is named', /stays dark/.test(firstDirection({ pageContext: 'site tone: dark (x)', prompt: 'ocean' })) && firstDirection({ pageContext: 'site tone: dark (x)', prompt: 'pastel ocean' }) === '');
ok('...and a follow-up, or a request with a picture, is never told', dir('enchanted forest', { refinement: true }) === '' && dir('enchanted forest', { base: { name: 'x', css: 'a{color:red}', ops: [] } }) === '' && dir('like this', { images: [{ data: 'x', mediaType: 'image/png' }] }) === '');
ok('...but a theme begun with New theme (an empty design) is a first design, and is told (2026-12-23)', /stays light/.test(dir('enchanted forest', { base: { name: 'x', css: '', ops: [] } })));
ok('from Themed up a picture behind the page is suggested, small accents alone are not (2026-12-23: themes came out plain)', /From Themed up, the picture behind the page/.test(systemPromptFor('anthropic', true, 2)) && /A Themed design has a picture behind the whole page/.test(systemPromptFor('anthropic', true, 2)) && !/small accents usually serve better/.test(systemPromptFor('anthropic', true, 2)));
ok('the model is pointed at the site’s colour variables and the listed parts', /site's own colour variables/.test(systemPromptFor('anthropic', false)) && /lists the page's parts/.test(systemPromptFor('anthropic', false)));

// Ultra: an extra level that goes as far as it can (owner, 2026-12-18)
ok('Ultra is the fourth level, explained in every prompt, and said last when chosen', INTENSITY_LEVELS.length === 4 && INTENSITY_LEVELS[3].name === 'Ultra' && /- Ultra: /.test(systemPromptFor('anthropic', false, 1)) && /The user chose Intensity: Ultra\. An Ultra design must have all three[^\n]*$/.test(systemPromptFor('anthropic', false, 4)));
ok('a follow-up is not told the must-haves again', /The user chose Intensity: Ultra\.$/.test(systemPromptFor('anthropic', false, 4, true)) && /The user chose Intensity: Bold\.$/.test(systemPromptFor('anthropic', false, 3, true)));
ok('...shown apart from the others, with a warning about tokens', INTENSITY_LEVELS[3].extra === true && /tokens/.test(INTENSITY_LEVELS[3].warning) && INTENSITY_LEVELS.slice(0, 3).every((l) => !('extra' in l)));
ok('...told to look once in a screenshot and fix (no open-ended rounds), only at Ultra', /This is Ultra: [^\n]*look at it once in a screenshot/.test(systemPromptFor('anthropic', false, 4)) && !/over a few rounds|over several rounds/.test(systemPromptFor('anthropic', false, 4)) && !/This is Ultra: /.test(systemPromptFor('anthropic', false, 3)) && !/This is Ultra: /.test(systemPromptFor('anthropic', false, 4, true)));
ok('...without the caution of a first design, and free to turn the page dark or light', !/first design of this conversation/.test(systemPromptFor('anthropic', false, 4)) && firstDirection({ pageContext: light, prompt: 'enchanted forest', level: 4 } as Parameters<typeof firstDirection>[0]) === '' && /stays light/.test(firstDirection({ pageContext: light, prompt: 'enchanted forest', level: 3 } as Parameters<typeof firstDirection>[0])));
ok('...and never reached by a number out of range (9 is Bold, 4 is Ultra)', clampLevel(9) === 3 && clampLevel(4) === 4 && clampLevel(0) === 1 && clampLevel('x') === 1);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
