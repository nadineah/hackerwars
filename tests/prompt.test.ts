// The click-target rule lives in every prompt, and the outline tells the model the real sizes.
import { agentSettings, chatTools, firstDirection, systemPromptFor, type GenerateInput } from '../src/background/anthropic';
import { PAINT_TOOL, PICTURE_PROPS, PICTURE_TOOL } from '../src/background/agentTools';
import { BOX_PICTURE_TOOL, BOX_SYSTEM } from '../src/background/elementAi';
import { SCRIPT_RULES, SHARED_PROMPT } from '../src/background/sharedPrompt';
import { siteNotes } from '../src/background/siteNotes';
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
ok('from Themed up a picture behind the page is suggested, small accents alone are not (2026-12-23: themes came out plain)', /From Themed up, the picture behind the page/.test(systemPromptFor('anthropic', true, 2)) && /A Themed design for a look or a mood has a picture behind the whole page/.test(systemPromptFor('anthropic', true, 2)) && !/small accents usually serve better/.test(systemPromptFor('anthropic', true, 2)));
ok('the model is pointed at the site’s colour variables and the listed parts', /site's own colour variables/.test(systemPromptFor('anthropic', false)) && /lists the page's parts/.test(systemPromptFor('anthropic', false)));

// Ultra: an extra level that goes as far as it can (owner, 2026-12-18)
ok('Ultra is the fourth level, explained in every prompt, and said last when chosen', INTENSITY_LEVELS.length === 4 && INTENSITY_LEVELS[3].name === 'Ultra' && /- Ultra: /.test(systemPromptFor('anthropic', false, 1)) && /The user chose Intensity: Ultra\. An Ultra design must have all three[^\n]*$/.test(systemPromptFor('anthropic', false, 4)));
ok('a follow-up is not told the must-haves again', /The user chose Intensity: Ultra\.$/.test(systemPromptFor('anthropic', false, 4, true)) && /The user chose Intensity: Bold\.$/.test(systemPromptFor('anthropic', false, 3, true)));
ok('...shown apart from the others, with a warning about tokens', INTENSITY_LEVELS[3].extra === true && /tokens/.test(INTENSITY_LEVELS[3].warning) && INTENSITY_LEVELS.slice(0, 3).every((l) => !('extra' in l)));
ok('...told to look once in a screenshot and fix (no open-ended rounds), only at Ultra', /This is Ultra: [^\n]*look at it once in a screenshot/.test(systemPromptFor('anthropic', false, 4)) && !/over a few rounds|over several rounds/.test(systemPromptFor('anthropic', false, 4)) && !/This is Ultra: /.test(systemPromptFor('anthropic', false, 3)) && !/This is Ultra: /.test(systemPromptFor('anthropic', false, 4, true)));
ok('...without the caution of a first design, and free to turn the page dark or light', !/first design of this conversation/.test(systemPromptFor('anthropic', false, 4)) && firstDirection({ pageContext: light, prompt: 'enchanted forest', level: 4 } as Parameters<typeof firstDirection>[0]) === '' && /stays light/.test(firstDirection({ pageContext: light, prompt: 'enchanted forest', level: 3 } as Parameters<typeof firstDirection>[0])));
ok('...and never reached by a number out of range (9 is Bold, 4 is Ultra)', clampLevel(9) === 3 && clampLevel(4) === 4 && clampLevel(0) === 1 && clampLevel('x') === 1);

// ---- the chat's shared instructions (one fixed text) and the settings sent after them (2026-12-24)
const asked = (more: Partial<GenerateInput>): string => agentSettings({ provider: 'anthropic', apiKey: 'k', model: 'm', prompt: 'p', host: 'example.com', path: '/', scope: 'site', pageContext: '', history: [], ...more });
const themedFirst = asked({ level: 2, illustrations: true });
const themedLater = asked({ level: 2, illustrations: true, refinement: true });
const ultraFirst = asked({ level: 4 });
ok('the shared instructions name no request: no chosen intensity, no first design, no artwork setting of this request', !/The user chose Intensity|This is the first design|This is a follow-up|This is Ultra:|REQUEST SETTINGS/.test(SHARED_PROMPT) && /END OF SHARED INSTRUCTIONS/.test(SHARED_PROMPT));
ok('...and say both sides of Allow Artwork, every level, and that testing after a save is for every level', /Allow Artwork OFF: every new picture is SVG/.test(SHARED_PROMPT) && /Allow Artwork ON: a new design for a look or a mood has at least one painted picture; a request for specific changes that names no picture has none: submit it with no_picture: true/.test(SHARED_PROMPT) && /- Themed: [^\n]*When the request names a look or a mood, use a picture behind the whole page[^\n]*When it names specific changes and no picture, make those changes without a picture\./.test(SHARED_PROMPT) && !/allowance/.test(SHARED_PROMPT) && ['Subtle', 'Themed', 'Bold', 'Ultra'].every((l) => SHARED_PROMPT.includes(`- ${l}: `)) && /At every intensity, after saving, test at least once/.test(SHARED_PROMPT));
ok('...with nothing of the tools that were cut (page scripts, the picture collection, handing over) or of drawing with the picture tool', !/page_script|remake|hand_over|collection of pictures/.test(SHARED_PROMPT) && !/picture tool draws/.test(SHARED_PROMPT) && /The picture tool inspects existing SVG pictures and has the illustrator change them/.test(SHARED_PROMPT));
ok('a first design: Allow Artwork and the scope, the first-design paragraph, and the level with its must-have LAST', /^REQUEST SETTINGS\n\nAllow Artwork: ON\.[^\n]*\n\nScope: the whole site\.\n\nJavaScript: [^\n]*\n\nThis is the first design of this conversation\./.test(themedFirst) && /The user chose Intensity: Themed\. A Themed design for a look or a mood has a picture behind the whole page[^\n]*A request for specific changes that names no picture has none\.$/.test(themedFirst));
ok('...the scope and the artwork setting follow the request', /Scope: only the current page\./.test(asked({ scope: 'page' })) && /Allow Artwork: OFF\. Painted pictures are not allowed for this request: every picture is an SVG\./.test(asked({ level: 1 })));
ok('a follow-up: attempt whatever is asked, no first-design caution, the level without a must-have', /This is a follow-up:[^\n]*the caution of a first design does not apply now/.test(themedLater) && !/first design of this conversation|dependable option/.test(themedLater) && /The user chose Intensity: Themed\.$/.test(themedLater));
ok('Ultra: its own paragraph in place of the first design\'s, and all three must-haves last', /This is Ultra:/.test(ultraFirst) && !/dependable option/.test(ultraFirst) && /An Ultra design must have all three[^\n]*$/.test(ultraFirst));
ok('the first-design paragraph in the owner\'s wording (no colour variables named)', /prefer the site's native variables, layout and light\/dark direction unless the user asks otherwise/.test(themedFirst) && !/colour variables/.test(themedFirst));
// (owner, 2026-12-25: at Bold that sentence talked the design out of being bold; on Wikipedia Bold came out like Themed)
const boldFirst = asked({ level: 3 });
ok('a first design at Bold is not told to prefer the dependable option; at Subtle and Themed it is; the rest of the paragraph is the same', !/dependable option/.test(boldFirst) && /This is the first design of this conversation\. The user should see immediately that it worked: a cohesive palette, nothing broken or hard to read, at their intensity\. The user can refine it later\./.test(boldFirst) && /dependable option/.test(asked({ level: 1 })) && /dependable option/.test(themedFirst) && /The user can refine it later\./.test(themedFirst));
// ---- the picture tool: the chat only looks at and changes a picture; Edit Mode still asks the illustrator through it
const chatProps = Object.keys((PICTURE_TOOL.input_schema as { properties: Record<string, unknown> }).properties).join();
const boxProps = Object.keys((BOX_PICTURE_TOOL.input_schema as { properties: Record<string, unknown> }).properties);
ok('the chat\'s picture tool: of, look, change (a new picture is named in a <picture> line; a change is made by the illustrator)', chatProps === 'of,look,change,keep,doing' && /say what to change in change\. The illustrator makes the change/.test(PICTURE_TOOL.description) && /counts as one of the turn\'s six pictures/.test(PICTURE_TOOL.description) && /Do not call this tool to create a new picture: declare new pictures in a <picture> line/.test(PICTURE_TOOL.description) && !/describe|generate|ww-scatter|kit has/.test(PICTURE_TOOL.description) && PICTURE_TOOL.description.split(/\s+/).length < 300, chatProps);
ok('...the designer is not shown the edit commands any more (the illustrator answers with them)', !/"do":/.test(PICTURE_TOOL.description) && !/"do":/.test(BOX_PICTURE_TOOL.description) && !/"do":/.test(SHARED_PROMPT));
ok('the shared instructions: a picture is changed by the illustrator, in the picture, not with CSS effects on top of it', /Pass the exact artwork token in of and say what to change\. The illustrator makes the change\./.test(SHARED_PROMPT) && /made in the picture, not with CSS effects on top of it/.test(SHARED_PROMPT) && !/apply targeted edits/.test(SHARED_PROMPT));
ok('Edit Mode\'s picture tool keeps describe (it has no <picture> lines); the tool\'s code still knows every setting', ['describe', 'w', 'h', 'of', 'look', 'change'].every((k) => boxProps.includes(k)) && !boxProps.includes('generate') && !boxProps.includes('draw') && !boxProps.includes('edits') && /of with change: say what to change/.test(BOX_PICTURE_TOOL.description) && ['describe', 'draw', 'generate', 'of', 'look', 'edits'].every((k) => k in PICTURE_PROPS), boxProps);
ok('the paint tool is as it was', PAINT_TOOL.name === 'paint_picture' && /image model/.test(PAINT_TOOL.description));

// ---- the chat's tools in the owner's wording (2026-12-24); Edit Mode's are as they were
const withArt = chatTools(true);
const noArt = chatTools(false);
const tool = (list: typeof withArt, name: string) => list.find((t) => t.name === name) as { description: string; input_schema: { properties: Record<string, { description?: string; items?: { properties: Record<string, { description?: string }> } }> } } | undefined;
const words = (name: string) => tool(withArt, name)?.description ?? '';
ok('the chat\'s tools: nine without painting, ten with it, the paint tool only then', noArt.map((t) => t.name).join() === 'outline,inspect,screenshot,interact,design,check,behavior,picture,submit_design' && withArt.map((t) => t.name).join() === 'outline,inspect,screenshot,interact,design,check,behavior,picture,paint_picture,submit_design', withArt.map((t) => t.name));
ok('...the same tools whatever else differs (one saved copy per artwork setting)', JSON.stringify(chatTools(true)) === JSON.stringify(withArt));
ok('the lookups say what they are for, and none speaks of a selection (the chat has none)', /identify the actual element and rule responsible/.test(words('inspect')) && /Prefer a close-up when investigating one specific area/.test(words('screenshot')) && /one part of the page \(selector or ref\)/.test(words('outline')) && /changes are restored when you finish/.test(words('interact')) && /Character offset/.test(tool(withArt, 'design')!.input_schema.properties.from.description ?? '') && !['outline', 'inspect', 'screenshot', 'interact', 'design'].some((n) => /select(ion|ed (area|element))|&/.test(words(n))), ['outline', 'screenshot'].map(words));
ok('no tool speaks of page scripts that are gone', !/page_script|script executed/.test(JSON.stringify(withArt)));
ok('the check tool: results come after every save, asked again when the view changed', /already returned after every save/.test(words('check')) && /after scrolling to new content\)/.test(words('check')));
ok('the behaviour tool: only what the user requested, one call each', /only adding or changing functionality the user requested/.test(words('behavior')) && /replaces its native click action/.test(words('behavior')));
ok('the chat\'s paint tool points to a <picture> line for what the CSS needs; Edit Mode\'s does not', /use a <picture> line instead of this call/.test(words('paint_picture')) && !/<picture>/.test(PAINT_TOOL.description) && /otherwise the request is refused\.$/.test(tool(withArt, 'paint_picture')!.input_schema.properties.replaces.description ?? ''));
const submit = tool(withArt, 'submit_design')!;
ok('submit_design: saves and applies, in the submission format; no brief, no behaviours field', /^Save and immediately apply a complete theme or a targeted edit\./.test(submit.description) && /submission format/.test(submit.description) && !('plan' in submit.input_schema.properties) && !('behaviors' in submit.input_schema.properties));
ok('...an img takes a data: picture or a picture token (no outside address), and a div an SVG picture\'s token', submit.input_schema.properties.ops.items!.properties.src.description === 'For img only: a data:image URL or a Web Whimsy picture token.' && /a declared ww-picture:NAME/.test(submit.input_schema.properties.ops.items!.properties.svg.description ?? '') && !/https/i.test(JSON.stringify(submit.input_schema.properties.ops)));
ok('...and the other settings of an op are kept', ['op', 'selector', 'target', 'position', 'text', 'className', 'tag', 'style'].every((k) => k in submit.input_schema.properties.ops.items!.properties));

// ---- moving pictures (owner, 2026-12-24): the simplest way first, a background where it can do the job
const moving = SHARED_PROMPT.slice(SHARED_PROMPT.indexOf('Moving pictures:'), SHARED_PROMPT.indexOf('6. NEW THEMES'));
ok('moving pictures have their own part of the artwork section, before section 6', SHARED_PROMPT.indexOf('5. ARTWORK') < SHARED_PROMPT.indexOf('Moving pictures:') && moving.length > 200 && /Use the simplest way that does what was asked/.test(moving) && /A background picture is the safest placement/.test(moving));
ok('...the whole picture from CSS; a lit version or a masked sweep for a flash that follows its shape', /The whole picture, from your CSS/.test(moving) && /change with keep: true/.test(moving) && /mask-image: url/.test(moving));
ok('...and motion inside the picture is made by the illustrator', /Motion inside the picture that always runs[^\n]*the illustrator makes it/.test(moving));
ok('the picture tool: motion is asked for in change, and keep: true makes a second version', /say so in change/.test(PICTURE_TOOL.description) && /add keep: true/.test(PICTURE_TOOL.description) && 'keep' in (PICTURE_TOOL.input_schema as { properties: Record<string, unknown> }).properties);

ok('a part that answers the mouse is made by the illustrator too, and needs the picture inline', /pointed at or pressed[^\n]*the illustrator makes this too/.test(moving) && /It only works in an inline picture/.test(moving) && /move it inline in the same edit/.test(moving) && /only works where the picture is placed inline/.test(PICTURE_TOOL.description));
ok('...and a picture that does not show is a matter of placement, not of changing it', /placed wrongly: fix where it is placed in your CSS, not with a change/.test(PICTURE_TOOL.description));

// ---- JavaScript in Edit Mode (2026-12-26): its AI writes scripts by the same rules as the chat's
ok('a script can be for one part of a website: its first line names its pages (the Docs notes say so for documents)', /\/\/#ww-pages: \/document/.test(SCRIPT_RULES) && /\/\/#ww-pages: \/document/.test(siteNotes('docs.google.com')) && /Sheets \(\/spreadsheets\)/.test(siteNotes('docs.google.com')));
ok('the chat and Edit Mode\'s AI are given the same lines on how a script is written', SCRIPT_RULES.split('\n').length === 10 && SHARED_PROMPT.includes(SCRIPT_RULES) && BOX_SYSTEM.includes(SCRIPT_RULES));
// (2026-12-26, the owner's Moonlit chat: a word counter counted keys, fireflies listened on the wrong document and were held still by !important, and "That fixed it!" was said of a script that had not run)
ok('a script\'s rules: a count comes from the page, not from keys; typing may go to an inner frame; no !important on what an animation changes; its elements are named ww-', /keys and clicks miss pasting, undo, menus and what was there before/.test(SCRIPT_RULES) && /typing goes to an inner frame, listen there/.test(SCRIPT_RULES) && /Do not put !important on a property an animation changes/.test(SCRIPT_RULES) && /adds elements with a class beginning ww-/.test(SCRIPT_RULES));
ok('a design carries several named scripts, sent one at a time, approved and switched off together; site notes come last, on that website only', /Each has a short name and does one thing/.test(SHARED_PROMPT) && /Send one script at a time: its name in script_name/.test(SHARED_PROMPT) && /approved together and switched off together/.test(SHARED_PROMPT) && /SITE NOTES \(docs\.google\.com\)[\s\S]*kix-documentmetrics-widget[\s\S]*Do not count the words yourself[\s\S]*_docs_annotate_getAnnotatedText\(''\)[\s\S]*$/.test(agentSettings({ host: 'docs.google.com', level: 2, scope: 'site', javascript: 'on' } as never)) && !/SITE NOTES/.test(agentSettings({ host: 'en.wikipedia.org', level: 2, scope: 'site', javascript: 'on' } as never)) && !/SITE NOTES/.test(SHARED_PROMPT));
ok('...and a script that has not run is never said to work; the turn waits for the approval, and the checks say how the script stands and what it logged', /Never say a script works or is fixed unless you have seen it run/.test(SHARED_PROMPT) && /starts on this page at once, as a trial for this turn/.test(SHARED_PROMPT) && /The user approves the final script when you end, and it is kept only if they do/.test(SHARED_PROMPT) && /the last lines it logged/.test(SHARED_PROMPT));
ok('...no guessing at a site\'s inner workings: log what is found and read it first; what follows the page is updated from the page\'s own signs of change', /Do not guess how a site works inside/.test(SHARED_PROMPT) && /have it log what it finds with console\.log/.test(SHARED_PROMPT) && /say when it would take the site's own code/.test(SHARED_PROMPT) && /Follow the page, not only the user/.test(SHARED_PROMPT) && /do not ask the user to do it by hand/.test(SHARED_PROMPT));
ok('Edit Mode\'s AI: a script only where <javascript> allows one, given whole with what it does, and nothing runs before approval', /a script where <javascript> allows one/.test(BOX_SYSTEM) && /when they say you may not write a script, do not write one/.test(BOX_SYSTEM) && /Nothing runs until the user approves the scripts/.test(BOX_SYSTEM) && /<theme_script> holds the theme's scripts now/.test(BOX_SYSTEM) && /Send one script at a time: its name in script_name/.test(BOX_SYSTEM) && !/The only code that runs is/.test(BOX_SYSTEM) && !/custom code/.test(BOX_SYSTEM));

// ---- placing an accent picture (2026-12-24): beside a part of a row it is a layer of its own, never under a bar
ok('an accent beside a part of a row is laid beside it as a layer, and never placed under a bar that stays in place', /it is laid beside that part as a layer of its own, so nothing of the site moves/.test(SHARED_PROMPT) && /Never place it under a bar that stays in place \(the page context lists them\)/.test(SHARED_PROMPT) && !/Do not insert it among the header/.test(SHARED_PROMPT));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
