// What a guided creation flow writes from its answers (src/sidepanel/guidePrompt.ts): plain sentences, only what was
// chosen or typed, nothing technical, and short enough for one message.
import { nothingMade } from '../src/shared/revisions';
import { BUTTON_TOUCHES, buttonChoices, PET_TRAITS } from '../src/sidepanel/guidePrompt';
import { AESTHETICS, COLORS, createNeeds, DETAILS, emptyAnswers, firstScreenNeeds, GOALS, GUIDE_CARDS, guidePrompt, improveExample, IMPROVE_EXAMPLE, listed, PET_PARTS, PET_STYLES, PHOTO_LOVES, PHOTO_STYLES, type GuideAnswers } from '../src/sidepanel/guidePrompt';

let fails = 0;
const ok = (name: string, cond: boolean, got?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(got));
};
const with_ = (change: Partial<GuideAnswers>): GuideAnswers => ({ ...emptyAnswers(), ...change });

ok('four cards, in the owner\'s order and words', GUIDE_CARDS.map((c) => c.title).join('|') === 'Match my aesthetic|Inspired by a photo|Improve my experience|Add my pet' && GUIDE_CARDS.every((c) => c.steps.length === 2), GUIDE_CARDS);
ok('lists read as a sentence does', listed(['a']) === 'a' && listed(['a', 'b']) === 'a and b' && listed(['a', 'b', 'c']) === 'a, b, and c');
ok('the choices the owner listed are all there', AESTHETICS.length === 12 && COLORS.length === 13 && DETAILS.length === 8 && PHOTO_LOVES.length === 5 && PHOTO_STYLES.length === 9 && GOALS.length === 6 && PET_STYLES.length === 7 && PET_PARTS.length === 4);
// (the last of each: a drawn picture, not a painted one. Owner, 2026-12-31)
ok('both picture cards end with Simple drawing', PHOTO_STYLES.at(-1)!.id === 'drawn' && PET_STYLES.at(-1)!.id === 'drawn' && PHOTO_STYLES.at(-1)!.label === 'Simple drawing' && PET_STYLES.at(-1)!.label === 'Simple drawing');

// ---- Match my aesthetic
const cozy = guidePrompt('aesthetic', with_({ styles: ['romantic', 'cozy'], colors: ['green', 'pink', 'cream'], details: ['ribbons', 'flowers'] }), 'example.com');
ok('aesthetic: a look for the site, and what is named is to be seen on the page itself, in the screen\'s order', cozy === 'Give this website a cozy and romantic look in pink, green, and cream. I want to see flowers and greenery and ribbons and lace on the page itself, where they show, worked into the site’s own parts (dividers, frames, headings, bullets). Keep everything easy to read and use.', cozy);
const touched = guidePrompt('aesthetic', with_({ styles: ['cozy'], buttons: ['flowers', 'bows'], ownButtons: ' little acorns ' }), null);
ok('aesthetic: "Buttons should include…": the touches ticked and the one typed', touched === 'Give this website a cozy look. Buttons should include tiny bows, little flowers, and little acorns. Keep everything easy to read and use.', touched);
ok('aesthetic: three touches are offered, those of the chosen details first; one that is ticked stays offered', buttonChoices(with_({})).map((c) => c.id).join() === 'bows,flowers,stars' && buttonChoices(with_({ details: ['animals', 'nature'] })).map((c) => c.id).join() === 'paws,leaves,bows' && buttonChoices(with_({ details: ['animals', 'nature'], buttons: ['hearts'] })).map((c) => c.id).join() === 'paws,leaves,bows,hearts' && BUTTON_TOUCHES.length === 8);
ok('aesthetic: a touch alone can be sent', createNeeds('aesthetic', with_({ buttons: ['bows'] })) === null && createNeeds('aesthetic', with_({ ownButtons: 'acorns' })) === null);
const elegant = guidePrompt('aesthetic', with_({ styles: ['elegant'], ownStyle: ' coastal cottage,  celestial ', anyColors: true, colors: ['red'] }), null);
ok('aesthetic: "an" before a vowel, typed styles join the list, "Choose colors for me" leaves the swatches out', elegant.startsWith('Give this website an elegant, coastal cottage, and celestial look. Choose the colors for me.') && !/red/.test(elegant), elegant);
const minimal = guidePrompt('aesthetic', with_({ styles: ['minimalist'] }), null);
ok('aesthetic: minimalist with no detail chosen asks for little decoration, and nothing is said of what was not chosen', /Keep decoration to a minimum/.test(minimal) && !/I want to see|Buttons should|in [a-z]+\./.test(minimal), minimal);
ok('aesthetic: minimalist with a detail chosen keeps that detail', /I want to see geometric patterns on the page itself/.test(guidePrompt('aesthetic', with_({ styles: ['minimalist'], details: ['geometric'] }), null)) && !/Keep decoration to a minimum/.test(guidePrompt('aesthetic', with_({ styles: ['minimalist'], details: ['geometric'] }), null)));
const own = guidePrompt('aesthetic', with_({ colors: ['blue'], ownColor: '#A1B2C3', more: 'Tiny bows on the buttons' }), null);
ok('aesthetic: no style chosen still reads well; a colour of their own is named by its code; typed words are kept and closed', own === 'Give this website a new look that suits my taste in blue and #a1b2c3. Tiny bows on the buttons. Keep everything easy to read and use.', own);
ok('aesthetic: nothing answered cannot be sent, one answer can', createNeeds('aesthetic', emptyAnswers()) !== null && createNeeds('aesthetic', with_({ details: ['stars'] })) === null && createNeeds('aesthetic', with_({ more: 'frogs' })) === null && createNeeds('aesthetic', with_({ anyColors: true })) === null);

// ---- Inspired by a photo
ok('photo: a picture is needed to go on, and to send', firstScreenNeeds('photo', emptyAnswers()) !== null && createNeeds('photo', emptyAnswers()) !== null && firstScreenNeeds('photo', with_({ picture: {} })) === null && createNeeds('photo', with_({ picture: {} })) === null);
const photo = guidePrompt('photo', with_({ picture: {}, loves: ['mood', 'colors'], photoStyle: 'watercolor', more: 'Capture the cozy lighting' }), 'example.com');
ok('photo: the attached photo, what is loved, the style, the typed words', photo === 'Use my attached photo as inspiration for this website’s theme. Capture its colors and mood and atmosphere. Interpret it in a soft watercolor style. Capture the cozy lighting. Create a cohesive design while keeping the website comfortable to use.', photo);
ok('photo: "Match the original" (the default) stays with the photo\'s own style', /Stay close to the photo’s own style\./.test(guidePrompt('photo', with_({ picture: {} }), null)) && emptyAnswers().photoStyle === 'original');
ok('photo: Simple drawing asks for drawn pictures, not painted ones', guidePrompt('photo', with_({ picture: {}, photoStyle: 'drawn' }), null).includes('Interpret it as simple flat drawings: drawn pictures, not painted ones.'));
ok('pet: Simple drawing asks for a drawn picture of the pet that still looks like them', guidePrompt('pet', with_({ picture: {}, petName: 'Mochi', petStyle: 'drawn' }), null).includes('Create a simple flat drawing of Mochi (a drawn picture, not a painted one) that keeps their recognizable markings and appearance.') && guidePrompt('pet', with_({ picture: {}, petStyle: 'drawn' }), null).includes('Create a simple flat drawing of them (a drawn picture, not a painted one)'));
ok('photo: every style reads as a sentence', PHOTO_STYLES.filter((s) => s.id !== 'original' && s.id !== 'drawn').every((s) => /Interpret it in an? [a-z, ]+ style\./.test(guidePrompt('photo', with_({ picture: {}, photoStyle: s.id }), null))));

// ---- Improve my experience
const yt = guidePrompt('improve', with_({ goals: ['side'], more: 'I want to read the comments while watching a video' }), 'youtube.com');
ok('improve: the site by name, the goal, the person\'s own words, the look kept (the default)', yt === 'Improve my experience on youtube.com. I want to keep several parts of the page in view side by side. What I have in mind: I want to read the comments while watching a video. Keep the current look: no new colors and no pictures. Keep the website working as it normally does.', yt);
ok('improve: goals that say too little need words; the others do not', createNeeds('improve', with_({ goals: ['add'] })) !== null && createNeeds('improve', with_({ goals: ['side'] })) !== null && createNeeds('improve', with_({ goals: ['arrange'] })) !== null && createNeeds('improve', with_({ goals: ['read', 'calm', 'more'] })) === null && createNeeds('improve', with_({ goals: ['add'], more: 'a clock' })) === null);
ok('improve: no goal and no words cannot be sent; words alone can', createNeeds('improve', emptyAnswers()) !== null && createNeeds('improve', with_({ more: 'bigger text' })) === null);
ok('improve: the site is named as people say it, without www', guidePrompt('improve', with_({ goals: ['read'] }), 'www.youtube.com').startsWith('Improve my experience on youtube.com. ') && guidePrompt('improve', with_({ goals: ['read'] }), null).startsWith('Improve my experience on this website. '));
ok('improve: the other looks', /Make the look cleaner and simpler while you are at it, without pictures\./.test(guidePrompt('improve', with_({ goals: ['read'], look: 'cleaner' }), 'a.com')) && /Freshen up its colors and type as well, without pictures\./.test(guidePrompt('improve', with_({ goals: ['read'], look: 'fresh' }), 'a.com')));
ok('improve: the example in the box follows the first chosen goal', improveExample(emptyAnswers()) === IMPROVE_EXAMPLE && improveExample(with_({ goals: ['add', 'calm'] })) === 'Hide recommended videos and unnecessary sidebars.' && improveExample(with_({ goals: ['add'] })) === 'Add a word count goal that celebrates my progress.');
ok('improve: nothing in it turns JavaScript or a permission on', !/javascript|script|permission/i.test(guidePrompt('improve', with_({ goals: GOALS.map((g) => g.id), more: 'x' }), 'a.com')));

// ---- Add my pet
const mochi = guidePrompt('pet', with_({ picture: {}, petName: ' Mochi ', more: 'She loves sleeping and chasing butterflies' }), 'example.com');
ok('pet: by name, the default style and part; a companion alone leaves the rest of the look', mochi === 'Add my pet Mochi to this website, using the attached reference photo. Create a cute cartoon version of Mochi that keeps their recognizable markings and appearance. Include Mochi as a little companion that keeps me company while I browse. Do not give the website a new look: no picture behind the page, and its own colors and backgrounds stay. About Mochi: She loves sleeping and chasing butterflies. Keep it charming without covering important website content.', mochi);
ok('pet: only a whole pet-inspired world asks for a new look; decorations and movement are added to the page as it is', /Work playful little details into the site’s own parts as small drawn shapes: buttons or chips shaped like a paw or a bone, paw prints as bullets or dividers[.] Give my pet gentle movements and playful reactions[.] Do not give the website a new look: no picture behind the page, and its own colors and backgrounds stay[.]/.test(guidePrompt('pet', with_({ picture: {}, petParts: ['decor', 'motion'] }), null)) && /reference photo[.] Create a cute cartoon version of them that keeps their recognizable markings and appearance[.] Do not give the website a new look/.test(guidePrompt('pet', with_({ picture: {}, petParts: [] }), null)));
const world = guidePrompt('pet', with_({ picture: {}, petStyle: 'pixel', petParts: ['world', 'motion', 'decor', 'companion'] }), null);
ok('pet: no name reads well; every part in the screen\'s order; a whole world does not leave the look alone', world === 'Build this website’s theme around my pet, using the attached reference photo. Create a pixel art version of them that keeps their recognizable markings and appearance. Include my pet as a little companion that keeps me company while I browse. Work playful little details into the site’s own parts as small drawn shapes: buttons or chips shaped like a paw or a bone, paw prints as bullets or dividers. Give my pet gentle movements and playful reactions. Give the whole website a new look made for my pet, with a picture behind the page. Keep it charming without covering important website content.', world);
ok('pet: what they are like, from the three offered', /Mochi is sleepy and cuddly and curious and cheeky\. About Mochi: naps\./.test(guidePrompt('pet', with_({ picture: {}, petName: 'Mochi', petTraits: ['cheeky', 'sleepy'], more: 'naps' }), null)) && /My pet is playful and bouncy\./.test(guidePrompt('pet', with_({ picture: {}, petTraits: ['playful'] }), null)) && PET_TRAITS.length === 3);
ok('pet: a picture is needed', createNeeds('pet', emptyAnswers()) !== null && createNeeds('pet', with_({ picture: {} })) === null);

// ---- for all of them
const long = 'word '.repeat(400);
const longest = [
  guidePrompt('aesthetic', with_({ styles: AESTHETICS.map((c) => c.id), ownStyle: long, colors: COLORS.map((c) => c.id), ownColor: '#123456', details: DETAILS.map((c) => c.id), buttons: BUTTON_TOUCHES.map((c) => c.id), ownButtons: long, more: long }), 'a.com'),
  guidePrompt('photo', with_({ picture: {}, loves: PHOTO_LOVES.map((c) => c.id), photoStyle: 'vintage', more: long }), 'a.com'),
  guidePrompt('improve', with_({ goals: GOALS.map((c) => c.id), look: 'cleaner', more: long }), 'a-very-long-subdomain.of-some-website.example.com'),
  guidePrompt('pet', with_({ picture: {}, petName: long, petParts: PET_PARTS.map((c) => c.id), petTraits: PET_TRAITS.map((c) => c.id), more: long }), 'a.com'),
];
ok('everything chosen and the longest typing still fits in one message (2000 characters)', longest.every((p) => p.length < 2000), longest.map((p) => p.length));
ok('what is typed is on one line (no line breaks carried into the request)', !/\n/.test(guidePrompt('aesthetic', with_({ more: 'one\n\ntwo' }), null)) && /one two\./.test(guidePrompt('aesthetic', with_({ more: 'one\n\ntwo' }), null)));
ok('a sentence that already ends is not given a second full stop', /butterflies!” Keep it charming/.test(guidePrompt('pet', with_({ picture: {}, more: 'She says “butterflies!”' }), null)), guidePrompt('pet', with_({ picture: {}, more: 'She says “butterflies!”' }), null));

// ---- when a theme still counts as new (the cards show): none of its versions has anything in it
const reply = (snapshot: object | undefined, extra: object = {}) => ({ id: String(Math.random()), role: 'assistant' as const, text: '', createdAt: 1, ...(snapshot ? { snapshot } : {}), ...extra });
const user = { id: 'u', role: 'user' as const, text: 'make it cozy', createdAt: 1 };
const empty = { css: '  ', ops: [], edits: [] };
ok('new: a chat with no version, and one whose only version is its empty start', nothingMade({ messages: [] }) && nothingMade({ messages: [reply(empty)] as never }));
ok('new: a request that ended with nothing changed (an empty first version) is not a theme made', nothingMade({ messages: [reply(empty), user, reply(empty)] as never }) && nothingMade({ messages: [user, reply(undefined)] as never }));
ok('made: a version with a stylesheet, a page change, a hand edit or a script', [{ css: 'a{}', ops: [] }, { css: '', ops: [{}] }, { css: '', ops: [], edits: [{}] }, { css: '', ops: [], script: { code: 'x', about: '' } }].every((snap) => !nothingMade({ messages: [reply(empty), user, reply(snap)] as never })));
ok('made: also when the person has since gone back to the empty start (the version is still there to go forward to)', !nothingMade({ messages: [reply(empty), user, reply({ css: 'a{}', ops: [] })] as never }));
ok('a version that was replaced after going back no longer counts', nothingMade({ messages: [reply(empty), user, reply({ css: 'a{}', ops: [] }, { discarded: true })] as never }));

if (fails) process.exit(1);
