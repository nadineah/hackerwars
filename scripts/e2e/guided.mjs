// Guided creation in the real panel (docs/spec-guided-creation.md): the four cards that stand where the suggested
// prompts were, every screen of every card, what the toolbar and the message box show for a new theme, and that the
// two permission boxes are gone from Simplified. No AI is used unless asked for:
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online && node scripts/e2e/guided.mjs
// With --live and a list of cards, those cards are really sent (this spends credits), each on its own website, with a
// picture from --photo / --pet for the two cards that need one:
//   node scripts/e2e/guided.mjs --live aesthetic,photo,improve,pet --photo room.jpg --pet cat.jpg
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const arg = (name, usual) => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const live = arg('live', '').split(',').filter(Boolean);
const PHOTO = path.resolve(arg('photo', 'scripts/e2e/fixtures/guided-photo.jpg'));
const PET = path.resolve(arg('pet', 'scripts/e2e/fixtures/guided-pet.jpg'));
const SITE = arg('site', 'https://en.wikipedia.org/wiki/Tea');
/** --refine "words": after the first live card's theme is made, this change is asked for in the box (a second version). */
const REFINE = arg('refine', '');
/** --advanced card,card: those live cards are sent from Advanced mode (the others from Simplified). */
const ADVANCED = arg('advanced', '').split(',').filter(Boolean);
/** --stopped <address>: on that page a guided request is sent and stopped at once. */
const STOPPED = arg('stopped', '');
/** --pet-style "Simple drawing", --photo-style "Simple drawing": the style ticked on that card (Watercolor unless said). */
const PET_STYLE = arg('pet-style', 'Watercolor');
const PHOTO_STYLE = arg('photo-style', 'Watercolor');
/** --artwork-off card,card: those live cards start in Advanced mode with Allow Artwork off, and switch it on from the card's own button. */
const ARTWORK_OFF = arg('artwork-off', '').split(',').filter(Boolean);
/** --only-live: the walk without AI is left out (it was run before). */
const ONLY_LIVE = argv.includes('--only-live');
/** Where each card is really sent (--live): a page that shows something without signing in. */
const LIVE_SITES = {
  aesthetic: arg('aesthetic-site', 'https://en.wikipedia.org/wiki/Tea'),
  photo: arg('photo-site', 'https://news.ycombinator.com/'),
  improve: arg('improve-site', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'),
  pet: arg('pet-site', 'https://www.gutenberg.org/'),
};

let fails = 0;
const ok = (n, c, x) => {
  if (!c) fails++;
  console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)?.slice(0, 600));
};

// (--designer model: what Advanced mode designs with in a live run; Simplified always uses the usual models)
const f = await start({ label: live.length ? 'guided-live' : 'guided', ...(arg('designer', '') ? { designer: arg('designer', '') } : {}) });
const { panel } = f;
const size = (width, height = 900) => panel.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const js = (expr) => panel.run(`JSON.stringify(${expr})`).then(JSON.parse);
/** The whole panel, however tall its content is (a screen of a card can be longer than the window). */
const shot = async (name) => {
  const h = await panel.run('Math.ceil(document.documentElement.scrollHeight)');
  const w = await panel.run('window.innerWidth');
  await size(w, Math.max(900, Math.min(h, 2400)));
  await sleep(250);
  await f.shot(panel, name);
  await size(w);
};
const look = () =>
  js(`(() => {
    const cards = [...document.querySelectorAll('.guide-card')];
    const box = document.querySelector('.composer textarea');
    return {
      heading: document.querySelector('.intro > p')?.textContent.trim() ?? null,
      cards: cards.map((c) => c.querySelector('.guide-card-title')?.textContent + ' / ' + c.querySelector('.guide-card-about')?.textContent),
      icons: cards.every((c) => !!c.querySelector('.guide-card-icon svg')),
      columns: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size,
      heights: [...new Set(cards.map((c) => Math.round(c.getBoundingClientRect().height)))],
      ideas: document.querySelectorAll('.ideas, button.chip').length,
      placeholder: box?.placeholder ?? null,
      boxes: [...document.querySelectorAll('.composer .art-check')].map((l) => l.textContent.trim()),
      perms: !!document.querySelector('.perms-btn'),
      level: !!document.querySelector('.composer .level-seg'),
      toolbar: [...document.querySelectorAll('.toolbar button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()),
      guide: document.querySelector('.guide')?.getAttribute('data-guide') ?? null,
      wide: document.documentElement.scrollWidth > window.innerWidth + 1,
      bubbles: document.querySelectorAll('.thread .bubble').length,
    };
  })()`);
const screen = () =>
  js(`(() => {
    const g = document.querySelector('.guide');
    if (!g) return null;
    const on = (sel) => [...g.querySelectorAll(sel)].filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true').map((b) => b.getAttribute('aria-label') || b.querySelector('strong, .guide-style-name')?.textContent || b.textContent.trim());
    return {
      kind: g.getAttribute('data-guide'), step: g.getAttribute('data-step'), title: g.querySelector('.guide-title')?.textContent, at: g.querySelector('.guide-step')?.textContent,
      heading: g.querySelector('.guide-intro h3')?.textContent, sub: g.querySelector('.guide-intro p')?.textContent ?? '',
      chips: [...g.querySelectorAll('.guide-chip')].map((b) => b.textContent.trim()), chipsOn: on('.guide-chip'),
      rows: [...g.querySelectorAll('.guide-row strong')].map((b) => b.textContent.trim()), rowsOn: on('.guide-row'),
      swatches: [...g.querySelectorAll('.guide-swatch')].map((b) => b.getAttribute('aria-label')), swatchesOn: on('.guide-swatch'),
      styles: [...g.querySelectorAll('.guide-style')].map((b) => b.querySelector('.guide-style-name')?.textContent), stylesOn: on('.guide-style'),
      stylePics: [...g.querySelectorAll('.guide-style img')].map((i) => (i.complete && i.naturalWidth > 0 ? (i.src.startsWith('data:') ? 'own' : i.src.split('/').pop()) : 'MISSING ' + i.src.split('/').pop())),
      styleColumns: new Set([...g.querySelectorAll('.guide-style')].map((c) => Math.round(c.getBoundingClientRect().left))).size,
      ticks: g.querySelectorAll('.guide-style-tick').length,
      labels: [...g.querySelectorAll('.guide-label')].map((l) => l.textContent.trim()),
      inputs: [...g.querySelectorAll('input[type=text], textarea')].map((i) => ({ placeholder: i.placeholder, value: i.value })),
      drop: g.querySelector('.guide-drop')?.textContent.trim() ?? null, picture: !!g.querySelector('.guide-shown img'), pictureButtons: [...g.querySelectorAll('.guide-shown-actions button')].map((b) => b.textContent.trim()),
      foot: [...g.querySelectorAll('.guide-foot button')].map((b) => b.textContent.trim() + (b.disabled ? ' (off)' : '')), note: g.querySelector('.guide-note')?.textContent ?? null,
      close: !!g.querySelector('.guide-close'), composer: !!document.querySelector('.composer'), wide: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  })()`);
/** Presses something inside the open screen, found by its words (a chip, a row, a style, a button). */
const pick = async (words, within = '.guide') => {
  const hit = await panel.run(`(() => { const re = ${words}; const el = [...document.querySelectorAll('${within} button')].find((b) => !b.disabled && re.test(((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')).trim())); if (!el) return null; el.click(); return (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 60); })()`);
  await sleep(220);
  return hit;
};
const open = async (kind) => {
  await panel.run(`document.querySelector('.guide-card[data-guide="${kind}"]').click()`);
  await sleep(500);
};
/** Types into a field of the open screen, as a person would (React hears the input). */
const write = async (selector, text) => {
  await panel.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(text)}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
};
/** Gives the screen's picture box a file, as choosing it in the file window would. */
const choosePicture = async (file) => {
  const doc = (await panel.cmd('DOM.getDocument', { depth: 0 })).result.root.nodeId;
  const node = (await panel.cmd('DOM.querySelector', { nodeId: doc, selector: '.guide-picture input[type=file]' })).result.nodeId;
  await panel.cmd('DOM.setFileInputFiles', { nodeId: node, files: [file] });
  for (let i = 0; i < 20; i++) {
    await sleep(300);
    if (await panel.run(`!!document.querySelector('.guide-shown img')`)) return true;
  }
  return false;
};
const closeGuide = async () => {
  await panel.run(`document.querySelector('.guide-close')?.click()`);
  await sleep(400);
};

/** One card's screens, answered as the report shows them; ends on its last screen, ready to be sent. */
const ANSWER = {
  aesthetic: async () => {
    for (const s of ['/^Cozy$/', '/^Romantic$/']) await pick(s);
    await write('.guide input[type=text]', 'cottage garden');
    await shot('aesthetic-1');
    await pick('/^Continue$/');
    for (const s of ['/^Pink$/', '/^Cream$/', '/^Green$/', '/^Flowers & greenery$/', '/^Ribbons & lace$/', '/^Tiny bows$/']) await pick(s);
    await shot('aesthetic-2');
  },
  photo: async () => {
    await shot('photo-1-empty');
    await choosePicture(PHOTO);
    await shot('photo-1');
    await pick('/^Continue$/');
    for (const s of ['/^Colors$/', '/^Mood & atmosphere$/', `/^${PHOTO_STYLE}$/`]) await pick(s);
    await write('.guide textarea', 'Capture the warm wood and the floral bedding');
    await shot('photo-2');
  },
  improve: async () => {
    await pick('/^See things side by side/');
    await shot('improve-1');
    await pick('/^Continue$/');
    await write('.guide textarea', 'I want to read the comments while watching a video, without scrolling away from it');
    await shot('improve-2');
  },
  pet: async () => {
    await choosePicture(PET);
    await write('.guide input[type=text]', 'Mochi');
    await shot('pet-1');
    await pick('/^Continue$/');
    for (const s of [`/^${PET_STYLE}$/`, '/^Playful decorations/', '/^Sleepy & cuddly$/']) await pick(s);
    await write('.guide textarea', 'She loves sunny spots and chasing butterflies');
    await shot('pet-2');
  },
};

try {
  await f.go(SITE, 5000);
  await f.reopenPanel();
  await sleep(1500);
  const host = new URL(SITE).hostname;

  if (!ONLY_LIVE) {
  // ---- the start of a new theme, Simplified
  const fresh = await look();
  ok('the heading reads "Make [website] yours", with the site in it', fresh.heading === `Make ${host} yours`, fresh);
  ok('four cards in the owner\'s words and order, each with its icon; the suggested prompts are gone', fresh.cards.join(' | ') === 'Match my aesthetic / Colors and styles you love | Inspired by a photo / Bring your inspiration online | Improve my experience / Make this site work for you | Add my pet / Browse with your little companion' && fresh.icons && fresh.ideas === 0, fresh);
  ok('the cards are two by two and the same height', fresh.columns === 2 && fresh.heights.length === 1, fresh);
  ok('the box says "Or describe your own idea..."', fresh.placeholder === 'Or describe your own idea...', fresh);
  ok('Simplified shows neither Allow Artwork nor Interactive Effects, and no Permissions menu; Intensity stays', fresh.boxes.length === 0 && !fresh.perms && fresh.level, fresh);
  ok('nothing made yet: no Turn off, no Undo, no Redo; Screenshot, Snip and Attach image stay', fresh.toolbar.join('|') === 'Screenshot|Snip|Attach image', fresh);
  await shot('start-simple-420');

  // ---- Advanced: the same cards, and its Permissions menu
  await panel.run(`document.querySelector('.mode-switch').click()`);
  await sleep(600);
  const adv = await look();
  ok('Advanced shows the same four cards, and keeps its Permissions menu, Apply to and the model menus', adv.cards.length === 4 && adv.perms && adv.boxes.length === 0 && (await panel.run(`!!document.querySelector('.composer .scope') && !!document.querySelector('.composer .model-row')`)), adv);
  await panel.run(`document.querySelector('.perms-btn').click()`);
  await sleep(300);
  ok('...with Allow Artwork and Interactive Effects in it, both on for a new user', (await js(`[...document.querySelectorAll('.perms-menu .art-check')].map((l) => l.textContent.trim() + ':' + l.querySelector('input').checked)`)).slice(0, 2).join('|') === 'Allow Artwork:true|Interactive Effects:true');
  await panel.run(`document.querySelector('.perms-btn').click()`);
  await shot('start-advanced-420');
  for (const w of [340, 560]) {
    await size(w);
    await sleep(400);
    const at = await look();
    ok(`Advanced at ${w}px wide: the cards are two by two, nothing runs off the side`, at.columns === 2 && !at.wide, at);
    await shot(`start-advanced-${w}`);
  }
  await panel.run(`document.querySelector('.mode-switch').click()`);
  await sleep(500);
  for (const w of [340, 560]) {
    await size(w);
    await sleep(400);
    const at = await look();
    ok(`Simplified at ${w}px wide: the cards are two by two, nothing runs off the side`, at.columns === 2 && !at.wide && at.heights.length === 1, at);
    await shot(`start-simple-${w}`);
  }
  await size(420);
  await sleep(300);

  // ---- what is in the box stays while a card is open, and when it is closed
  await write('.composer textarea', 'my own idea, half typed');

  // ---- Match my aesthetic
  await open('aesthetic');
  let s = await screen();
  ok('a card opens in the chat\'s place: its title, "1 of 2", a close button, no message box', s?.kind === 'aesthetic' && s.title === 'Match my aesthetic' && s.at === '1 of 2 · Find your style' && s.close && !s.composer, s);
  ok('aesthetic 1: the heading, the twelve styles, the "Another style?" box, Continue', s.heading === 'What’s your aesthetic?' && s.sub === 'Choose the styles that feel like you.' && s.chips.join('|') === 'Cozy|Minimalist|Romantic|Vintage|Kawaii|Nature-inspired|Fantasy|Dark academia|Elegant|Retro|Futuristic|Colorful & playful' && s.inputs[0]?.placeholder === 'e.g. coastal cottage, celestial, balletcore' && s.foot.join('|') === 'Continue', s);
  await pick('/^Continue$/');
  s = await screen();
  ok('aesthetic 2: colours, details, "Anything else?", Back and Create my theme, the note about credits', s.at === '2 of 2 · Make it personal' && s.heading === 'Add a little personality' && s.swatches.slice(0, 13).join('|') === 'Pink|Red|Orange|Yellow|Green|Teal|Blue|Purple|Cream|Brown|White|Black|Gray' && s.swatches[13] === 'Pick your own color' && s.chips.join('|') === 'Choose colors for me|Flowers & greenery|Stars & moons|Animals|Ribbons & lace|Books & stationery|Nature & landscapes|Geometric patterns|Soft textures|Tiny bows|Little flowers|Tiny stars' && s.inputs.map((i) => i.placeholder).join('|') === 'or type your own, e.g. little acorns|What would make this feel like you?', s);
  ok('aesthetic 2: "Buttons should include…" offers three touches and a box for one\'s own, before a short "Anything else?"', s.labels.join('|') === 'Colors you love|Details you love (optional)|Buttons should include… (optional)|Anything else? (optional)', s.labels);
  await pick('/^Animals$/');
  ok('...and the touches offered follow the details chosen (Animals: paw prints first)', (await screen()).chips.slice(-3).join('|') === 'Paw prints|Tiny bows|Little flowers');
  await pick('/^Animals$/');
  ok('nothing answered: Create my theme waits and says what is missing', s.foot.join('|') === 'Back|Create my theme ✦ (off)' && /Pick a style/.test(s.note), s);
  await pick('/^Pink$/');
  await pick('/^Choose colors for me$/');
  s = await screen();
  ok('"Choose colors for me" takes the chosen colours away; Create my theme is ready, with the note about credits', s.swatchesOn.length === 0 && s.chipsOn.join('|') === 'Choose colors for me' && s.foot.join('|') === 'Back|Create my theme ✦' && s.note === 'Creating your theme uses AI credits.', s);
  await pick('/^Green$/');
  ok('choosing a colour turns "Choose colors for me" off again', JSON.stringify((await screen()).swatchesOn) === '["Green"]' && (await screen()).chipsOn.length === 0);
  await pick('/^Back$/');
  await pick('/^Kawaii$/');
  await pick('/^Continue$/');
  await pick('/^Back$/');
  s = await screen();
  ok('going back and forth keeps the answers', s.step === '1' && s.chipsOn.join('|') === 'Kawaii', s);
  await closeGuide();
  let after = await look();
  ok('closing it brings the chat back as it was: the cards, and what was typed in the box', after.guide === null && after.cards.length === 4 && (await panel.run(`document.querySelector('.composer textarea').value`)) === 'my own idea, half typed' && after.bubbles === 0, after);
  await open('aesthetic');
  s = await screen();
  ok('opened again, the card still has its answers, from its first screen', s.step === '1' && s.chipsOn.join('|') === 'Kawaii', s);
  await pick('/^Kawaii$/');
  await ANSWER.aesthetic();
  await closeGuide();

  // ---- Inspired by a photo
  await open('photo');
  s = await screen();
  ok('photo 1: the heading, the place for a picture, and Continue waits for one', s.at === '1 of 2 · Find your inspiration' && s.heading === 'Bring your inspiration online' && /^Add an inspiration image/.test(s.drop) && /A photo of your room, artwork, mood board, or anything you love\./.test(s.drop) && s.foot.join('|') === 'Continue (off)', s);
  await ANSWER.photo();
  s = await screen();
  ok('photo 2: what is loved, nine styles as pictures in two columns (the last a drawing), the first the person\'s own picture', s.at === '2 of 2 · Make it your own' && s.heading === 'How should we bring it to life?' && s.chips.join('|') === 'Colors|Mood & atmosphere|Patterns & textures|Objects & details|Overall aesthetic' && s.styles.join('|') === 'Match the original|Watercolor|Painterly|Storybook|Minimalist|Neon glow|Vintage illustration|Pixel art|Simple drawing' && s.styleColumns === 2 && s.stylePics[0] === 'own' && s.stylePics.slice(1).every((p) => !/^MISSING|^own$/.test(p)), s);
  ok('...every style has its example picture, and the chosen one has the tick', s.stylePics.every((p) => !/^MISSING/.test(p)) && s.stylesOn.join('|') === 'Watercolor' && s.ticks === 1, s);
  await pick('/^Back$/');
  s = await screen();
  ok('back on the first screen the picture is still there, with Replace and Remove', s.picture && s.pictureButtons.join('|') === 'Replace|Remove' && s.foot.join('|') === 'Continue', s);
  await pick('/^Remove$/');
  ok('Remove takes it away, and Continue waits again', (await screen()).foot.join('|') === 'Continue (off)');
  await closeGuide();

  // ---- Improve my experience
  await open('improve');
  s = await screen();
  ok('improve 1: six goals as rows, each with its line', s.at === '1 of 2 · Make it work for you' && s.heading === 'What would make this site better?' && s.rows.join('|') === 'See more at once|Make things easier to read|Remove distractions|See things side by side|Rearrange the page|Add something useful', s);
  await pick('/^Add something useful/');
  await pick('/^Continue$/');
  s = await screen();
  ok('improve 2: the example follows the goal; "Keep the current look" is chosen; a goal that needs words makes Create wait', s.at === '2 of 2 · Tell us what matters' && s.heading === 'What would your ideal page look like?' && s.inputs[0]?.placeholder === 'e.g. Add a word count goal that celebrates my progress.' && s.chips.join('|') === 'Keep the current look|Make it cleaner and simpler|Give it a fresh look' && s.chipsOn.join('|') === 'Keep the current look' && s.foot.join('|') === 'Back|Create my theme ✦ (off)' && /Tell us what you have in mind/.test(s.note), s);
  await write('.guide textarea', 'A reading timer in the corner');
  ok('...and with words it is ready', (await screen()).foot.join('|') === 'Back|Create my theme ✦');
  await write('.guide textarea', '');
  await pick('/^Back$/');
  await pick('/^Add something useful/');
  await ANSWER.improve();
  await closeGuide();

  // ---- Add my pet
  await open('pet');
  s = await screen();
  ok('pet 1: the heading, the place for a photo, the name, and Continue waits for the photo', s.at === '1 of 2 · Meet your companion' && s.heading === 'Who’s joining you online?' && /^Add a photo of your pet/.test(s.drop) && s.inputs[0]?.placeholder === 'e.g. Mochi' && s.foot.join('|') === 'Continue (off)', s);
  await ANSWER.pet();
  s = await screen();
  ok('pet 2: seven styles as pictures, Cute cartoon first and Simple drawing last; four ways to appear', s.at === '2 of 2 · Give them a little magic' && s.heading === 'How should your pet appear?' && s.styles.join('|') === 'Cute cartoon|Watercolor|Storybook|Realistic|Pixel art|Kawaii|Simple drawing' && s.stylePics.every((p) => !/^MISSING|^own$/.test(p)) && s.rows.join('|') === 'Little companion|Playful decorations|Animated moments|A whole pet-inspired world', s);
  ok('...Little companion was on from the start; the choices made are on', s.stylesOn.join('|') === 'Watercolor' && s.rowsOn.join('|') === 'Little companion|Playful decorations' && s.foot.join('|') === 'Back|Create my theme ✦', s);
  ok('pet 2: "What are they like?" offers three natures to tick, before "Anything special about them?"', s.chips.join('|') === 'Sleepy & cuddly|Playful & bouncy|Curious & cheeky' && s.chipsOn.join('|') === 'Sleepy & cuddly' && s.labels.slice(-2).join('|') === 'What are they like? (optional)|Anything special about them? (optional)', s);
  for (const w of [340, 560]) {
    await size(w);
    await sleep(400);
    const at = await screen();
    ok(`a card's screen at ${w}px wide: the styles stay in two columns, nothing runs off the side`, at.styleColumns === 2 && !at.wide, at);
    await shot(`pet-2-${w}`);
  }
  await size(420);
  await sleep(300);

  // ---- a card that paints waits for Allow Artwork (owner, 2026-12-31): off in Advanced's Permissions, the card says so
  // and offers to switch it on; in Simplified a new theme may always paint, so nothing is said there
  {
    const art = () => panel.run(`JSON.stringify({ note: document.querySelector('.guide-art-off')?.innerText.replace(/\\s+/g, ' ').trim() ?? null, button: document.querySelector('.guide-art-off button')?.textContent.trim() ?? null, create: document.querySelector('.guide-create')?.disabled ?? null, foot: document.querySelector('.guide-note')?.textContent.trim() ?? null })`).then(JSON.parse);
    const next = () => panel.run(`[...document.querySelectorAll('.guide button')].find((x) => x.textContent.trim() === 'Continue')?.click()`);
    const simplified = await art();
    ok('Simplified: the pet card says nothing of Allow Artwork, and can be sent', simplified.note === null && simplified.create === false, simplified);
    await panel.run(`document.querySelector('.guide-close').click()`);
    await sleep(300);
    await panel.run(`document.querySelector('.mode-switch').click()`);
    await sleep(500);
    await panel.run(`document.querySelector('.perms-btn').click()`);
    await sleep(300);
    const box = `[...document.querySelectorAll('.perms-menu .art-check')].find((l) => /^Allow Artwork/.test(l.textContent.trim())).querySelector('input')`;
    if (await panel.run(`${box}.checked`)) await panel.run(`${box}.click()`);
    await sleep(300);
    await panel.run(`document.querySelector('.perms-btn').click()`);
    await sleep(200);
    await panel.run(`document.querySelector('.guide-card[data-guide="pet"]').click()`);
    await sleep(500);
    await next();
    await sleep(500);
    const off = await art();
    ok('Advanced with Allow Artwork off: the pet card says it needs it, offers to turn it on, and waits', /Allow Artwork is off\./.test(off.note ?? '') && off.button === 'Turn on Allow Artwork' && off.create === true && off.foot === 'Turn on Allow Artwork to create this theme.', off);
    await shot('pet-2-artwork-off');
    await panel.run(`document.querySelector('.guide-art-off button').click()`);
    await sleep(400);
    const on = await art();
    ok('...pressed, Allow Artwork is on: the note is gone and the card can be sent, its answers kept', on.note === null && on.create === false && (await panel.run(`localStorage.getItem('ww.paint')`)) === '1' && (await screen()).stylesOn.join('|') === 'Watercolor', on);
    await panel.run(`document.querySelector('.guide-close').click()`);
    await sleep(300);
    await panel.run(`document.querySelector('.guide-card[data-guide="aesthetic"]').click()`);
    await sleep(400);
    // (a card that does not paint by itself never waits for it)
    await panel.run(`document.querySelector('.perms-btn')?.click()`);
    const plain = await art();
    ok('the aesthetic card says nothing of Allow Artwork', plain.note === null, plain);
    await panel.run(`document.querySelector('.guide-close')?.click()`);
    await sleep(300);
    await panel.run(`document.querySelector('.mode-switch').click()`);
    await sleep(500);
  }
  await closeGuide();

  // ---- a new theme nothing was made of: still the start
  await f.pressSoon('/^New theme/');
  await sleep(1800);
  const blank = await look();
  ok('New theme (an empty theme with its own chat): the cards again, no Turn off, no Undo or Redo', blank.cards.length === 4 && blank.heading === `Make ${host} yours` && blank.toolbar.join('|') === 'Screenshot|Snip|Attach image' && blank.placeholder === 'Or describe your own idea...', blank);
  await shot('new-theme');

  }

  // ---- really sent (--live): the answers become the request, the theme is made, and the start is gone
  const made = [];
  for (const kind of live) {
    await f.go(LIVE_SITES[kind], 7000);
    await f.reopenPanel();
    await sleep(2000);
    await size(420);
    const advanced = ADVANCED.includes(kind) || ARTWORK_OFF.includes(kind);
    if ((await panel.run(`document.querySelector('.mode-switch').getAttribute('aria-checked')`)) !== String(advanced)) {
      await panel.run(`document.querySelector('.mode-switch').click()`);
      await sleep(600);
    }
    const before = await look();
    if (before.cards.length !== 4) {
      ok(`${kind}: the cards show on ${LIVE_SITES[kind]}`, false, before);
      continue;
    }
    await f.shot(f.page, `${kind}-0-page-before`);
    await shot(`${kind}-0-start`);
    if (ARTWORK_OFF.includes(kind)) {
      await panel.run(`document.querySelector('.perms-btn').click()`);
      await sleep(300);
      const box = `[...document.querySelectorAll('.perms-menu .art-check')].find((l) => /^Allow Artwork/.test(l.textContent.trim())).querySelector('input')`;
      if (await panel.run(`${box}.checked`)) await panel.run(`${box}.click()`);
      await sleep(300);
      await panel.run(`document.querySelector('.perms-btn').click()`);
      await sleep(200);
    }
    await open(kind);
    await ANSWER[kind]();
    if (ARTWORK_OFF.includes(kind)) {
      const waits = await js("({ note: !!document.querySelector('.guide-art-off'), create: document.querySelector('.guide-create')?.disabled })");
      ok(`${kind}: with Allow Artwork off the card waits and offers to turn it on`, waits.note && waits.create === true, waits);
      await shot(`${kind}-2-artwork-off`);
      await panel.run(`document.querySelector('.guide-art-off button').click()`);
      await sleep(400);
      const goes = await js("({ note: !!document.querySelector('.guide-art-off'), create: document.querySelector('.guide-create')?.disabled, paint: localStorage.getItem('ww.paint') })");
      ok(`${kind}: turned on from the card, it can be sent`, !goes.note && goes.create === false && goes.paint === '1', goes);
    }
    const used0 = (await f.transcript()).length;
    await pick('/^Create my theme/');
    await sleep(1200);
    const sent = await f.chat();
    // (read whole from the panel: f.chat() keeps the first 500 characters of a bubble, and a guided request can be longer)
    const asked0 = await js("({ text: document.querySelector('.bubble.user > div')?.textContent.trim() ?? '', picture: document.querySelector('.bubble.user .attach-note')?.textContent.trim() ?? '' })");
    await shot(`${kind}-3-sent`);
    const waited = await f.waitDone(600_000);
    await sleep(3500);
    // a script the AI wrote is asked about when the turn has ended: shown as the person sees it, then agreed to
    const asked = await panel.run(`(() => { const d = document.querySelector('.js-dialog'); return d ? d.innerText.replace(/\\s+/g, ' ').slice(0, 600) : ''; })()`).catch(() => '');
    if (asked) {
      await shot(`${kind}-4-script-asked`);
      await panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => /Save and Enable/.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
      await sleep(3500);
    }
    const setup = await panel.run(`document.querySelector('.js-card')?.innerText.replace(/\\s+/g, ' ').slice(0, 300) ?? ''`).catch(() => '');
    const done = await f.chat();
    const end = await look();
    await shot(`${kind}-4-done`);
    await f.shot(f.page, `${kind}-5-page-after`);
    const design = await f.stored(`(all) => Object.entries(all).filter(([k]) => k.startsWith('site:')).flatMap(([, v]) => (Array.isArray(v) ? v : [])).filter((d) => d.host === ${JSON.stringify(new URL(LIVE_SITES[kind]).hostname)}).map((d) => ({ name: d.name, css: (d.css || '').length, ops: (d.ops || []).length, script: !!d.script?.code, on: d.enabled, level: d.level }))`).catch(() => []);
    ok(`${kind}: the request was shown as the person's message${kind === 'photo' || kind === 'pet' ? ', with its picture' : ''}`, /^USER: /.test(sent.bubbles[0] ?? '') && (kind === 'photo' || kind === 'pet' ? /1 image/.test(asked0.picture) : !asked0.picture), { sent, asked0 });
    ok(`${kind}: the theme was made (no error)`, !done.error && done.bubbles.some((b) => /^AI: /.test(b)) && design.some((d) => d.css > 0 || d.ops > 0), { done, design });
    // (a first version has nothing before it to go back to: Undo and Redo come with the second)
    ok(`${kind}: with the theme made the cards are gone, the box asks what to change, Turn off is there, Undo and Redo not yet`, end.cards.length === 0 && end.placeholder === 'What would you like to change about your theme?' && end.toolbar.join('|') === 'Turn off|Screenshot|Snip|Attach image', end);
    const calls = (await f.transcript()).slice(used0);
    const cost = costOf(calls);
    const pictures = calls.filter((c) => /image|picture|paint/i.test(c.url)).length;
    const lastReply = await js("[...document.querySelectorAll('.bubble.assistant')].at(-1)?.textContent.trim() ?? ''");
    const credits = /([0-9]+(?:[.][0-9]+)?) credits?/.exec(lastReply)?.[1] ?? null;
    made.push({ kind, mode: advanced ? 'Advanced' : 'Simple', site: LIVE_SITES[kind], request: asked0.text, seconds: Math.round(waited.seconds), stages: waited.stages, reply: lastReply, design, calls: calls.length, usd: Math.round(cost.usd * 10000) / 10000, models: [...new Set(cost.rows.map((r) => r.model))], pictures, credits, scriptAsked: asked, scriptSetup: setup });
    console.log(`     ${kind}: ${Math.round(waited.seconds)} s, ${calls.length} AI requests, about $${cost.usd.toFixed(3)} without pictures, ${pictures} picture request(s), ${credits ?? '?'} credits shown, ${JSON.stringify(design)}`);
    if (asked) console.log(`     script asked: ${asked.slice(0, 200)}`);
    if (setup) console.log(`     setup card: ${setup.slice(0, 200)}`);
    console.log(`     request: ${made.at(-1).request}`);
    console.log(`     reply: ${made.at(-1).reply.slice(0, 300)}`);
    // a change asked for in the box, as before: a second version, and with it Undo and Redo
    if (REFINE && kind === live[0]) {
      await f.type(REFINE);
      const again = await f.waitDone(600_000);
      await sleep(3500);
      const two = await look();
      const arrows = await js(`[...document.querySelectorAll('.toolbar button')].filter((b) => /Undo|Redo/.test(b.getAttribute('aria-label') || '')).map((b) => b.getAttribute('aria-label') + (b.disabled ? ' (off)' : ''))`);
      await shot(`${kind}-6-refined`);
      await f.shot(f.page, `${kind}-7-page-refined`);
      ok(`${kind}: a change asked for in the box makes a second version: Undo and Redo show, Undo ready, Redo greyed`, arrows.join('|') === 'Undo|Redo (off)' && two.cards.length === 0, { arrows, two });
      await panel.run(`document.querySelector('.toolbar button[aria-label="Undo"]').click()`);
      await sleep(2500);
      const back = await js(`[...document.querySelectorAll('.toolbar button')].filter((b) => /Undo|Redo/.test(b.getAttribute('aria-label') || '')).map((b) => b.getAttribute('aria-label') + (b.disabled ? ' (off)' : ''))`);
      ok(`${kind}: after Undo both arrows stay in place: Undo greyed, Redo ready`, back.join('|') === 'Undo (off)|Redo', back);
      await shot(`${kind}-8-undone`);
      await panel.run(`document.querySelector('.toolbar button[aria-label="Redo"]').click()`);
      await sleep(2500);
      made.at(-1).refine = { request: REFINE, seconds: Math.round(again.seconds), reply: ((await f.chat()).bubbles.filter((b) => /^AI: /.test(b)).at(-1) ?? '').replace(/^AI: /, '') };
    }
  }
  // ---- a request that is stopped (--stopped site): nothing was made, so the start is still the start, and the card
  // still has its answers (this sends one request and stops it at once: little or nothing is spent)
  if (STOPPED) {
    await f.go(STOPPED, 6000);
    await f.reopenPanel();
    await sleep(2000);
    await size(420);
    await open('aesthetic');
    for (const c of ['/^Vintage$/', '/^Continue$/', '/^Brown$/', '/^Books & stationery$/']) await pick(c);
    await pick('/^Create my theme/');
    await sleep(1500);
    const running = await js("({ stop: !!document.querySelector('button.primary.stop'), bubble: document.querySelector('.bubble.user')?.textContent.trim().slice(0, 90) ?? null, guide: !!document.querySelector('.guide') })");
    await shot('stopped-1-running');
    await panel.run("document.querySelector('button.primary.stop')?.click()");
    await sleep(4000);
    const after = await look();
    ok('a guided request under way shows as the message of the person, with Stop; the screens are gone', running.stop && /^Personalize this website with a vintage aesthetic using brown/.test(running.bubble ?? '') && !running.guide, running);
    ok('stopped before anything was made: the cards are back, the box still invites an idea, nothing to turn off or undo', after.cards.length === 4 && after.placeholder === 'Or describe your own idea...' && after.toolbar.join('|') === 'Screenshot|Snip|Attach image', after);
    await shot('stopped-2-cards-back');
    await open('aesthetic');
    const kept = await screen();
    ok('...and the card still has its answers, to change and send again', kept?.step === '1' && kept.chipsOn.join('|') === 'Vintage', kept);
    await pick('/^Continue$/');
    ok('...on both screens', (await screen()).swatchesOn.join('|') === 'Brown' && (await screen()).chipsOn.join('|') === 'Books & stationery');
    await closeGuide();
  }
  if (live.length) fs.writeFileSync(path.join(f.out, 'made.json'), JSON.stringify(made, null, 1));
} catch (e) {
  fails++;
  console.log('FAIL (stopped)', e?.stack ?? e);
  await f.shot(panel, 'stopped').catch(() => undefined);
} finally {
  console.log(`\npictures: ${f.out}`);
  await f.close();
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
