// The click-target rule lives in every prompt, and the outline tells the model the real sizes.
import { systemPromptFor } from '../src/background/anthropic';
import { BOX_SYSTEM } from '../src/background/elementAi';
import { COST, GOAL, PITFALLS, SUMMARY, USABILITY } from '../src/background/commonRules';
import { levelOf } from '../src/shared/types';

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
  const chosen = /\n\nThe user chose Intensity: (\w+)\.$/;
  ok(`${provider}: every level explains all three, and says which one the user chose, last`, prompts.map((p) => chosen.exec(p)?.[1]).join() === 'Subtle,Themed,Bold' && prompts.every((p) => /- Subtle: [^\n]*existing|- Subtle: [^\n]*layout, visual hierarchy and local contrast/.test(p) && /- Themed: /.test(p) && /- Bold: recompose the page/.test(p)));
  ok(`${provider}: the levels share one text, only the choice differs`, new Set(prompts.map((p) => p.replace(chosen, ''))).size === 1);
  ok(`${provider}: Subtle keeps art beside text; Themed allows readable backdrops`, /- Subtle: [^\n]*surface directly behind text solid/.test(prompts[0]) && /- Themed: [^\n]*Artwork can sit behind text that has a readable backing/.test(prompts[0]));
  ok(`${provider}: all levels preserve native and custom player controls and the same contrast targets`, prompts.every((p) => /Preserve native video and audio controls and custom player controls/.test(p) && /4.5:1 for normal text and 3:1 for large text/.test(p)));
  ok(`${provider}: a refinement keeps the levels and the choice, without the first-design brief`, /The user chose Intensity: Themed\.$/.test(systemPromptFor(provider, false, 2, true)) && !/one clear visual idea/.test(systemPromptFor(provider, false, 2, true)));
}
ok('without a level, Subtle', /The user chose Intensity: Subtle\.$/.test(systemPromptFor('anthropic', false)));
ok('OpenAI with images gets the art director and how to ask for pictures; without, the CSS designer pointing at Allow non-vector images', /visual art director/.test(systemPromptFor('openai', true, 1)) && /"illustrations" field/.test(systemPromptFor('openai', true, 1)) && /checking "Allow non-vector images"/.test(systemPromptFor('openai', false, 3)) && !/"illustrations" field/.test(systemPromptFor('openai', false, 3)));

ok('old five-step levels map to the three: 1-2 Subtle, 3-4 Themed, 5 Bold; a new level wins; unknown stays unknown', [1, 2, 3, 4, 5].map((i) => levelOf({ intensity: i })).join() === '1,1,2,2,3' && levelOf({ level: 2, intensity: 5 }) === 2 && levelOf({}) === undefined && levelOf(undefined) === undefined);

ok('the chat and the Add or modify box share the same rules: usability, goal, cost and the one summary', [USABILITY, PITFALLS].every((r) => systemPromptFor('anthropic', false).includes(r)) && [USABILITY, PITFALLS, GOAL, COST, SUMMARY].every((r) => BOX_SYSTEM.includes(r)));

ok('a design names the colours of pop-ups it cannot see', /--ww-popup-bg[^\n]*--ww-popup-text[^\n]*--ww-popup-border/.test(systemPromptFor('anthropic', false)));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
