/**
 * Guided creation (docs/spec-guided-creation.md): the four ways to start a theme that stand where the suggested
 * prompts were, and the request each one writes. A flow asks a few questions on at most two screens; its answers
 * become one request in plain sentences, written here (no AI is asked to write it), and that request is sent
 * through the chat as if it had been typed.
 *
 * The answers say what the person wants, never how to build it: nothing here sets the intensity, the models, where
 * the theme applies or what the AI may use.
 */

export type GuideKind = 'aesthetic' | 'photo' | 'improve' | 'pet';

export interface Choice {
  id: string;
  label: string;
  /** How it reads inside a sentence (the label in lower case when left out). */
  say?: string;
  /** A second line, for the choices shown as rows. */
  about?: string;
}

export interface GuideCard {
  kind: GuideKind;
  title: string;
  about: string;
  /** What each of its two screens is called, beside "1 of 2". */
  steps: [string, string];
}

export const GUIDE_CARDS: readonly GuideCard[] = [
  { kind: 'aesthetic', title: 'Match my aesthetic', about: 'Colors and styles you love', steps: ['Find your style', 'Make it personal'] },
  { kind: 'photo', title: 'Inspired by a photo', about: 'Bring your inspiration online', steps: ['Find your inspiration', 'Make it your own'] },
  { kind: 'improve', title: 'Improve my experience', about: 'Make this site work for you', steps: ['Make it work for you', 'Tell us what matters'] },
  { kind: 'pet', title: 'Add my pet', about: 'Browse with your little companion', steps: ['Meet your companion', 'Give them a little magic'] },
];

export const cardOf = (kind: GuideKind): GuideCard => GUIDE_CARDS.find((c) => c.kind === kind)!;

// ---- Match my aesthetic
export const AESTHETICS: readonly Choice[] = [
  { id: 'cozy', label: 'Cozy' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'romantic', label: 'Romantic' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'kawaii', label: 'Kawaii' },
  { id: 'nature', label: 'Nature-inspired' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'academia', label: 'Dark academia' },
  { id: 'elegant', label: 'Elegant' },
  { id: 'retro', label: 'Retro' },
  { id: 'futuristic', label: 'Futuristic' },
  { id: 'playful', label: 'Colorful & playful', say: 'colorful and playful' },
];

/** The swatches: `hex` is only what the swatch shows; the request names the colour. */
export const COLORS: readonly (Choice & { hex: string })[] = [
  { id: 'pink', label: 'Pink', hex: '#f4a6c0' },
  { id: 'red', label: 'Red', hex: '#d9483b' },
  { id: 'orange', label: 'Orange', hex: '#f0913a' },
  { id: 'yellow', label: 'Yellow', hex: '#f3cf4a' },
  { id: 'green', label: 'Green', hex: '#6fae6b' },
  { id: 'teal', label: 'Teal', hex: '#3aa6a0' },
  { id: 'blue', label: 'Blue', hex: '#4f86d9' },
  { id: 'purple', label: 'Purple', hex: '#8d6bd1' },
  { id: 'cream', label: 'Cream', hex: '#f6ecd9' },
  { id: 'brown', label: 'Brown', hex: '#8a5a3c' },
  { id: 'white', label: 'White', hex: '#ffffff' },
  { id: 'black', label: 'Black', hex: '#1b1b1f' },
  { id: 'gray', label: 'Gray', hex: '#9a9aa3' },
];

export const DETAILS: readonly Choice[] = [
  { id: 'flowers', label: 'Flowers & greenery', say: 'flowers and greenery' },
  { id: 'stars', label: 'Stars & moons', say: 'stars and moons' },
  { id: 'animals', label: 'Animals' },
  { id: 'ribbons', label: 'Ribbons & lace', say: 'ribbons and lace' },
  { id: 'books', label: 'Books & stationery', say: 'books and stationery' },
  { id: 'nature', label: 'Nature & landscapes', say: 'nature and landscapes' },
  { id: 'geometric', label: 'Geometric patterns' },
  { id: 'textures', label: 'Soft textures' },
];

/**
 * "Buttons should include…": little touches for the site's buttons, offered so nobody has to think of them (owner,
 * 2026-12-30). `from`: the detail it goes with; three are offered, those of the chosen details first.
 */
export const BUTTON_TOUCHES: readonly (Choice & { from?: string })[] = [
  { id: 'bows', label: 'Tiny bows', from: 'ribbons' },
  { id: 'flowers', label: 'Little flowers', from: 'flowers' },
  { id: 'stars', label: 'Tiny stars', from: 'stars' },
  { id: 'paws', label: 'Paw prints', from: 'animals' },
  { id: 'leaves', label: 'Small leaves', from: 'nature' },
  { id: 'bookmarks', label: 'Little bookmarks', from: 'books' },
  { id: 'shapes', label: 'Simple shapes', from: 'geometric' },
  { id: 'hearts', label: 'Tiny hearts' },
];

/** The three touches offered for these answers (those of the chosen details first), and any other that is chosen. */
export function buttonChoices(a: Pick<GuideAnswers, 'details' | 'buttons'>): Choice[] {
  const fitting = BUTTON_TOUCHES.filter((t) => t.from && a.details.includes(t.from));
  const offered = [...fitting, ...BUTTON_TOUCHES.filter((t) => !fitting.includes(t))].slice(0, 3);
  return [...offered, ...BUTTON_TOUCHES.filter((t) => a.buttons.includes(t.id) && !offered.includes(t))];
}

// ---- Inspired by a photo
export const PHOTO_LOVES: readonly Choice[] = [
  { id: 'colors', label: 'Colors' },
  { id: 'mood', label: 'Mood & atmosphere', say: 'mood and atmosphere' },
  { id: 'patterns', label: 'Patterns & textures', say: 'patterns and textures' },
  { id: 'objects', label: 'Objects & details', say: 'objects and details' },
  { id: 'overall', label: 'Overall aesthetic' },
];

/** `original`: the person's own picture stands for it (there is no example picture of it). */
export const PHOTO_STYLES: readonly Choice[] = [
  { id: 'original', label: 'Match the original' },
  { id: 'watercolor', label: 'Watercolor', say: 'soft watercolor' },
  { id: 'painterly', label: 'Painterly' },
  { id: 'storybook', label: 'Storybook', say: 'storybook illustration' },
  { id: 'minimalist', label: 'Minimalist', say: 'clean, minimal' },
  { id: 'neon', label: 'Neon glow' },
  { id: 'vintage', label: 'Vintage illustration' },
  { id: 'pixel', label: 'Pixel art' },
  // (drawn by the illustrator as an SVG, not painted: owner, 2026-12-31)
  { id: 'drawn', label: 'Simple drawing' },
];

// ---- Improve my experience
export const GOALS: readonly (Choice & { example: string; /** It cannot be acted on without being told more. */ needsWords?: boolean })[] = [
  { id: 'more', label: 'See more at once', about: 'Fit more useful content on my screen.', say: 'fit more useful content on my screen', example: 'Show more videos in each row.' },
  { id: 'read', label: 'Make things easier to read', about: 'Improve text, contrast, and spacing.', say: 'make the text easier to read', example: 'Make article text larger and easier on my eyes.' },
  { id: 'calm', label: 'Remove distractions', about: 'Hide things I don’t need.', say: 'remove distractions I don’t need', example: 'Hide recommended videos and unnecessary sidebars.' },
  { id: 'side', label: 'See things side by side', about: 'Keep multiple parts of the page visible.', say: 'keep several parts of the page in view side by side', example: 'Keep the comments visible beside the video.', needsWords: true },
  { id: 'arrange', label: 'Rearrange the page', about: 'Move or resize things to suit me.', say: 'rearrange the page to suit me', example: 'Move the navigation to the left.', needsWords: true },
  { id: 'add', label: 'Add something useful', about: 'Introduce a helpful feature or interaction.', say: 'add something useful to it', example: 'Add a word count goal that celebrates my progress.', needsWords: true },
];

export const IMPROVE_EXAMPLE = 'I want to read YouTube comments while watching a video, without scrolling away from it.';

export const LOOKS: readonly Choice[] = [
  { id: 'keep', label: 'Keep the current look' },
  { id: 'cleaner', label: 'Make it cleaner and simpler' },
  { id: 'fresh', label: 'Give it a fresh look' },
];

// ---- Add my pet
export const PET_STYLES: readonly Choice[] = [
  { id: 'cartoon', label: 'Cute cartoon' },
  { id: 'watercolor', label: 'Watercolor', say: 'soft watercolor' },
  { id: 'storybook', label: 'Storybook', say: 'storybook illustration' },
  { id: 'realistic', label: 'Realistic' },
  { id: 'pixel', label: 'Pixel art' },
  { id: 'kawaii', label: 'Kawaii' },
  { id: 'drawn', label: 'Simple drawing' },
];

export const PET_PARTS: readonly Choice[] = [
  { id: 'companion', label: 'Little companion', about: 'A friendly character that keeps me company.' },
  { id: 'decor', label: 'Playful decorations', about: 'Paw prints, little illustrations, and cute details.' },
  { id: 'motion', label: 'Animated moments', about: 'Gentle movements and playful reactions.' },
  { id: 'world', label: 'A whole pet-inspired world', about: 'Build the theme around my pet.' },
];

/** "What are they like?": a pet's nature, offered so nobody has to think of the words. */
export const PET_TRAITS: readonly Choice[] = [
  { id: 'sleepy', label: 'Sleepy & cuddly', say: 'sleepy and cuddly' },
  { id: 'playful', label: 'Playful & bouncy', say: 'playful and bouncy' },
  { id: 'cheeky', label: 'Curious & cheeky', say: 'curious and cheeky' },
];

/** What the screens hold. `P` is the picture as the panel keeps it (an attachment); the request never reads it. */
export interface GuideAnswers<P = unknown> {
  // Match my aesthetic
  styles: string[];
  ownStyle: string;
  colors: string[];
  /** A colour picked by hand ("#rrggbb"), beside the swatches. */
  ownColor: string;
  /** "Choose colors for me": the swatches are then left alone. */
  anyColors: boolean;
  details: string[];
  /** "Buttons should include…": the touches chosen, and one typed. */
  buttons: string[];
  ownButtons: string;
  // Inspired by a photo / Add my pet
  picture: P | null;
  loves: string[];
  photoStyle: string;
  petName: string;
  petStyle: string;
  petParts: string[];
  petTraits: string[];
  // Improve my experience
  goals: string[];
  look: string;
  /** "Anything else?" (and, for Improve my experience, what the ideal page looks like). */
  more: string;
}

export const emptyAnswers = <P,>(): GuideAnswers<P> => ({
  styles: [],
  ownStyle: '',
  colors: [],
  ownColor: '',
  anyColors: false,
  details: [],
  buttons: [],
  ownButtons: '',
  picture: null,
  loves: [],
  photoStyle: 'original',
  petName: '',
  petStyle: 'cartoon',
  petParts: ['companion'],
  petTraits: [],
  goals: [],
  look: 'keep',
  more: '',
});

// ---- limits on what is typed (the whole request must fit in what one message may hold)
export const MAX_OWN_STYLE = 80;
export const MAX_PET_NAME = 30;
export const MAX_MORE = 500;

/** One line of what was typed: no line breaks or runs of spaces, cut to its limit. */
const typed = (s: string, max: number): string => s.replace(/\s+/g, ' ').trim().slice(0, max).trim();
/** A sentence of the person's own: as written, closed with a full stop when it has no ending of its own. */
const sentence = (s: string): string => (/[.!?…]["'”’)]*$/.test(s) ? s : `${s}.`);
const said = (c: Choice): string => c.say ?? c.label.toLowerCase();
/** "a cozy", "an elegant". */
const an = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
/** "a", "a and b", "a, b, and c". */
export function listed(items: readonly string[]): string {
  if (items.length < 3) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}
/** The chosen ones, in the order the screen shows them (not the order they were clicked in). */
const chosen = <C extends Choice>(all: readonly C[], ids: readonly string[]): C[] => all.filter((c) => ids.includes(c.id));

/** Why the first screen cannot be left yet (a picture is needed), or null. */
export function firstScreenNeeds(kind: GuideKind, a: GuideAnswers): string | null {
  if ((kind === 'photo' || kind === 'pet') && !a.picture) return kind === 'pet' ? 'Add a photo of your pet first.' : 'Add an inspiration image first.';
  return null;
}

/** The goals that say too little by themselves: with one of them chosen, the person must say what they have in mind. */
export const needsWords = (a: GuideAnswers): boolean => chosen(GOALS, a.goals).some((g) => g.needsWords);

/** Why the theme cannot be asked for yet, or null when the answers are enough. */
export function createNeeds(kind: GuideKind, a: GuideAnswers): string | null {
  const first = firstScreenNeeds(kind, a);
  if (first) return first;
  const more = typed(a.more, MAX_MORE);
  if (kind === 'aesthetic') {
    const any = a.styles.length || typed(a.ownStyle, MAX_OWN_STYLE) || a.colors.length || a.ownColor || a.anyColors || a.details.length || a.buttons.length || typed(a.ownButtons, MAX_OWN_STYLE) || more;
    return any ? null : 'Pick a style, a color or a detail first.';
  }
  if (kind === 'improve') {
    if (!more && needsWords(a)) return 'Tell us what you have in mind first.';
    if (!more && !a.goals.length) return 'Choose a goal or describe your ideal page first.';
  }
  return null;
}

/** The example in the "ideal page" box: the first chosen goal's, else the general one. */
export const improveExample = (a: GuideAnswers): string => chosen(GOALS, a.goals)[0]?.example ?? IMPROVE_EXAMPLE;

/** The request a finished flow sends, in plain sentences. Only what was chosen or typed is in it. */
export function guidePrompt(kind: GuideKind, a: GuideAnswers, host: string | null): string {
  const more = typed(a.more, MAX_MORE);
  const out: string[] = [];
  if (kind === 'aesthetic') {
    const styles = [...chosen(AESTHETICS, a.styles).map(said), ...typed(a.ownStyle, MAX_OWN_STYLE).split(',').map((s) => s.trim()).filter(Boolean)];
    const colors = a.anyColors ? [] : [...chosen(COLORS, a.colors).map(said), ...(/^#[0-9a-f]{6}$/i.test(a.ownColor) ? [a.ownColor.toLowerCase()] : [])];
    // (a look for the whole site: said as one, so that it is given its setting, a picture behind the page)
    const look = styles.length ? `Give this website ${an(listed(styles))} look` : 'Give this website a new look that suits my taste';
    out.push(`${look}${colors.length ? ` in ${listed(colors)}` : ''}.`);
    if (a.anyColors) out.push('Choose the colors for me.');
    // (what is named is to be seen, as pictures of its own and worked into the site's parts: in the first live run
    // flowers and ribbons were only in a backdrop the page covered. Owner, 2026-12-30.)
    const details = chosen(DETAILS, a.details).map(said);
    if (details.length) out.push(`I want to see ${listed(details)} on the page itself, where they show, worked into the site’s own parts (dividers, frames, headings, bullets).`);
    const buttons = [...chosen(BUTTON_TOUCHES, a.buttons).map(said), ...typed(a.ownButtons, MAX_OWN_STYLE).split(',').map((s) => s.trim()).filter(Boolean)];
    if (buttons.length) out.push(`Buttons should include ${listed(buttons)}.`);
    if (more) out.push(sentence(more));
    // (a minimalist look with nothing asked for by name is not to be decorated)
    out.push(a.styles.includes('minimalist') && !details.length && !buttons.length ? 'Keep decoration to a minimum, and keep everything easy to read and use.' : 'Keep everything easy to read and use.');
  } else if (kind === 'photo') {
    out.push('Use my attached photo as inspiration for this website’s theme.');
    const loves = chosen(PHOTO_LOVES, a.loves).map(said);
    if (loves.length) out.push(`Capture its ${listed(loves)}.`);
    const style = PHOTO_STYLES.find((s) => s.id === a.photoStyle);
    out.push(!style || style.id === 'original' ? 'Stay close to the photo’s own style.' : style.id === 'drawn' ? 'Interpret it as simple flat drawings: drawn pictures, not painted ones.' : `Interpret it in ${an(said(style))} style.`);
    if (more) out.push(sentence(more));
    out.push('Create a cohesive design while keeping the website comfortable to use.');
  } else if (kind === 'improve') {
    // (the site as people say it: youtube.com, not www.youtube.com)
    out.push(`Improve my experience on ${host?.replace(/^www[.]/, '') || 'this website'}.`);
    const goals = chosen(GOALS, a.goals).map(said);
    if (goals.length) out.push(`I want to ${listed(goals)}.`);
    if (more) out.push(`What I have in mind: ${sentence(more)}`);
    // (a job on the page, not a theme: none of the three asks for pictures. "A fresh look" alone was given a painted background.)
    out.push(a.look === 'cleaner' ? 'Make the look cleaner and simpler while you are at it, without pictures.' : a.look === 'fresh' ? 'Freshen up its colors and type as well, without pictures.' : 'Keep the current look: no new colors and no pictures.');
    out.push('Keep the website working as it normally does.');
  } else {
    const name = typed(a.petName, MAX_PET_NAME);
    const pet = name || 'my pet';
    const world = a.petParts.includes('world');
    out.push(`${world ? 'Build this website’s theme around' : 'Add'} my pet${name ? ` ${name}` : ''}${world ? '' : ' to this website'}, using the attached reference photo.`);
    const style = PET_STYLES.find((s) => s.id === a.petStyle) ?? PET_STYLES[0];
    out.push(style.id === 'drawn' ? `Create a simple flat drawing of ${name || 'them'} (a drawn picture, not a painted one) that keeps their recognizable markings and appearance.` : `Create ${an(said(style))} version of ${name || 'them'} that keeps their recognizable markings and appearance.`);
    const parts = new Set(a.petParts);
    if (parts.has('companion')) out.push(`Include ${pet} as a little companion that keeps me company while I browse.`);
    // (decorations are worked into the site's own parts, not scattered over it: owner, 2026-12-30, "buttons changed to
    // the animal… small things but incorporated into the page")
    if (parts.has('decor')) out.push('Work playful little details into the site’s own parts as small drawn shapes: buttons or chips shaped like a paw or a bone, paw prints as bullets or dividers.');
    if (parts.has('motion')) out.push(`Give ${pet} gentle movements and playful reactions.`);
    // (only "a whole pet-inspired world" asks for a new look: anything less is added to the page as it is. Said in
    // full: "leave the rest of the look as it is" alone still got a wash painted behind the whole page.)
    out.push(world ? `Give the whole website a new look made for ${pet}, with a picture behind the page.` : 'Do not give the website a new look: no picture behind the page, and its own colors and backgrounds stay.');
    const traits = chosen(PET_TRAITS, a.petTraits).map(said);
    if (traits.length) out.push(`${name || 'My pet'} is ${listed(traits)}.`);
    if (more) out.push(`About ${pet}: ${sentence(more)}`);
    out.push('Keep it charming without covering important website content.');
  }
  return out.join(' ');
}
