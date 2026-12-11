/**
 * What a request may change (spec §5). Decided here, in trusted code, from the person's own words and settings; the
 * page's text, tool results and what a model or reviewer says never widen it. How bold a design looks (Intensity) is
 * a separate thing from how much of the site's structure it may touch: a Bold theme still moves nothing unless the
 * request calls for that.
 *
 * Styling and decoration come first and are the default. Layout and hiding are there when the request calls for them:
 * when it says so in as many words ("move the sidebar", "hide Shorts"), and when what it asks for cannot be had
 * without them ("a minimalist reading layout", "redesign this as a magazine"), whether or not it names the exact
 * part. What the request names is passed on as a guide, not as a fence. Something the person said NOT to do allows
 * nothing, and what they said to leave alone is left alone.
 *
 * Structure is only ever changed with the layout tools (layout.ts): layout and hiding written as free-form CSS are
 * refused everywhere, whatever the request.
 */
import type { Capabilities, Structure } from './types';

/** Words that ask for the site's own parts to move, be sized or be reflowed. */
const LAYOUT = /\b(move|moving|reposition|rearrange|re-arrange|reorder|re-order|relocate|swap (?:the )?(?:\w+ )?(?:and|with)|layout|re-?layout|restructure|reflow|resize|wider|narrower|taller|shorter|full[- ]width|centre the|center the|align (?:the )?\w+ (?:to|on) the|columns?|grid|side by side|stack(?:ed)?|compact|spacious|dense|sticky|float|dock|collapse|expand the|shrink|enlarge|bigger|smaller|larger|put (?:the |it )?[\w ]{0,30}(?:on|to|at) the (?:left|right|top|bottom)|to the (?:left|right|top|bottom))\b/i;
/** Words that ask for something of the site's to go away. */
const HIDE = /\b(hide|hiding|remove|get rid of|take (?:away|out|off)|delete|without (?:the )?\w+|no more|declutter|clean(?:er)? up|strip)\b/i;
/**
 * Looks that cannot be had by restyling alone: asking for one is asking for the page's structure to change, though no
 * part is named.
 */
const RESHAPE = /\b(re-?design|overhaul|re-?imagine|revamp|rebuild|re-?organi[sz]e|rework|re-?think|from scratch|completely (?:different|new)|totally (?:different|new)|magazine|newspaper|focus(?:ed)? mode|reading mode|reader mode|distraction[- ]free|zen mode|dashboard|masonry|kanban|single[- ]column|one[- ]column|two[- ]column|three[- ]column|split (?:view|screen)|card (?:layout|view)|list (?:layout|view)|gallery (?:layout|view))\b/i;
/** Looks that ask for less on the page, though nothing is named. */
const DECLUTTER = /\b(declutter|less clutter|uncluttered|focus(?:ed)? mode|reading mode|reader mode|distraction[- ]free|fewer distractions|zen mode|simplif(?:y|ied)|strip (?:it|away|down|back)|bare[- ]bones|essentials only|only the (?:content|essentials|video|article|text))\b/i;
/**
 * Layout words that leave no doubt, and layout words that are just as often about a look ("a grid pattern", "bigger
 * shadows", "compact font"): the second kind asks for layout only in a clause that is not about a look.
 */
const LAYOUT_SURE = /\b(move|moving|reposition|rearrange|re-arrange|reorder|re-order|relocate|swap (?:the )?(?:\w+ )?(?:and|with)|layout|re-?layout|restructure|reflow|resize|full[- ]width|centre the|center the|align (?:the )?\w+ (?:to|on) the|side by side|sticky|dock|put (?:the |it )?[\w ]{0,30}(?:on|to|at) the (?:left|right|top|bottom)|to the (?:left|right|top|bottom))\b/i;
/** What a look is made of: a clause about one of these is about styling, also when it says "remove", "bigger" or "grid". */
const LOOK_NOUN = /\b(patterns?|textures?|shadows?|borders?|outlines?|underlines?|fonts?|typeface|typography|letters?|lettering|corners?|radius|glows?|gradients?|colou?rs?|tints?|strokes?|lines|motifs?|prints?|paper|backgrounds?|wallpaper|ornaments?|decorations?|stickers?|illustrations?|artwork|animations?|effects?|bold|italics?|opacity|transparency|blur|text size|font size)\b/i;
/** Words for the writing on a page: "bigger text" is a font size, "compact headings" a type style (only "hide the text" is structure). */
const TEXT_NOUN = /\b(text|words|writing|type|headings?|headlines?|titles?|labels?|captions?)\b/i;
/**
 * Does the request ask for this? Looked at piece by piece (clauses, and the halves of an "and"): a piece about a look
 * asks for no structure unless its words leave no doubt.
 */
function asksFor(text: string, words: RegExp, sure: RegExp | null): boolean {
  return text.split(PIECES).some((piece) => words.test(piece) && ((sure?.test(piece) ?? false) || !(LOOK_NOUN.test(piece) || (sure !== null && TEXT_NOUN.test(piece)))));
}
const PIECES = /[.,;!?\n]+|\b(?:and then|then|but|and|with)\b/i;

/** Words that ask for something new on the page. */
const ADD = /\b(add|insert|put (?:a|an|some)|place (?:a|an|some)|banner|badge|mascot|sticker|illustration|illustrated|picture of|drawing of|new (?:heading|title|text|button|section))\b/i;
/** Words that ask for artwork. */
const DECORATE = /\b(decorat|ornament|illustrat|picture|art|artwork|scene|motif|pattern|texture)\w*/i;
/** Words that say "only colours": no pictures, nothing new. */
const ONLY_COLOUR = /\b(only|just)\b[^.]{0,40}\b(colou?rs?|palette|font|fonts|typography)\b/i;
/** What follows one of these (to the end of its clause) was said NOT to be done: it grants nothing. */
const NEGATED = /\b(?:don['’]?t|do not|never|no need to|avoid|please no|not? (?:to )?(?=(?:hide|hiding|remove|removing|move|moving|delete|touch|change|resize|rearrange)\b)|without (?:hiding|removing|moving|changing|touching|deleting|rearranging|resizing)|leave|keep(?:ing)?(?= (?:the |its |all |every)?(?:same |current |existing |original )?[\w ]{0,30}(?:as (?:it is|they are|is)|where (?:it is|they are)|alone|untouched|unchanged|in place|layout|structure|positions?)\b)|(?:same|current|existing|original) (?:layout|structure))\b[^.,;!?]*/gi;
/** Colour words: a request made only of these (and filler) is a recolour, whatever the intensity. */
const COLOUR_WORD = /^(pink|red|blue|green|purple|violet|orange|yellow|teal|cyan|magenta|black|white|gr[ae]y|brown|beige|cream|gold|golden|silver|navy|lavender|lilac|mint|peach|coral|turquoise|maroon|olive|dark|darker|light|lighter|pastel|neon|monochrome|sepia|rose|rosy|blush|pinkish|bluish|greenish|reddish)$/;
const FILLER = new Set('please make turn set change it this that everything all the a an to into in of on and with whole entire site page website theme mode colour colours color colors palette scheme more less very bit little much really so just only but keep look looks use using be is i want would like can you could tint tinted accent accents background backgrounds text'.split(' '));
/** Words of a structural request that are not the thing it is about (verbs, directions, sizes, small words). */
const NOT_A_TARGET = new Set(
  `${[...FILLER].join(' ')} hide hiding hidden remove removing removed get rid take away out off delete without no declutter clean cleaner up strip move moving moved reposition rearrange reorder relocate swap layout relayout restructure reflow resize wider narrower taller shorter full width centre center align columns column grid side by stack stacked compact spacious dense sticky float dock collapse expand shrink enlarge bigger smaller larger put place left right top bottom above below next under over from them those these any every each some for at its their my me as or if when then also too there here them thing things stuff section sections part parts area areas element elements bar them one ones two three leave keep keeping same current existing original alone untouched unchanged else anything nothing everything avoid never not dont redesign overhaul reimagine revamp rebuild reorganize reorganise rework rethink scratch completely totally different new magazine newspaper editorial minimal minimalist minimalistic minimalism focus focused reading reader distraction free zen simplify simplified streamline streamlined tidy tidier dashboard masonry kanban single split view screen card list gallery clutter uncluttered fewer distractions bare bones essentials content`.split(/\s+/),
);

/** "Make YouTube pink", "dark mode", "blue and gold": colour words, filler, and at most one other word (the site). */
export function isRecolour(prompt: string): boolean {
  const tokens = prompt.toLowerCase().match(/[a-z]+/g) ?? [];
  if (!tokens.length || tokens.length > 14) return false;
  const colours = tokens.filter((t) => COLOUR_WORD.test(t)).length;
  const other = tokens.filter((t) => !COLOUR_WORD.test(t) && !FILLER.has(t)).length;
  return colours > 0 && other <= 1;
}

export interface ScopeInput {
  /** What the person wrote for this turn. */
  prompt: string;
  /** Intensity 1–3 (it shapes how the design looks, never what it may move). */
  level: number;
  /** This turn refines an existing design. */
  refinement: boolean;
  /** The owner's setting (config.ts): asked (the default), open, or off. */
  structure?: Structure;
}

const CLAUSES = /[.,;!?\n]+|\b(?:and then|then|but)\b/i;

/** The things a structural request is about: the content words of the clauses that ask for it (none: nothing in particular). */
function targetsOf(text: string, asks: RegExp): string[] {
  const out = new Set<string>();
  for (const clause of text.split(CLAUSES)) {
    if (!asks.test(clause)) continue;
    for (const w of clause.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? []) if (!NOT_A_TARGET.has(w) && !COLOUR_WORD.test(w)) out.add(w);
  }
  return [...out].slice(0, 6);
}

/** What the person said to leave as it is: the content words of what follows a "don't", "keep", "leave". */
function keptOf(words: string): string[] {
  const out = new Set<string>();
  for (const m of words.matchAll(NEGATED)) for (const w of m[0].toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? []) if (!NOT_A_TARGET.has(w) && !COLOUR_WORD.test(w) && !/^(don|doesn|won|need|please|touch|hide|remove|move|change|changing|touching|deleting|rearranging|resizing|layout|structure|position|positions)$/.test(w)) out.add(w);
  return [...out].slice(0, 6);
}

/**
 * The capabilities for one turn. Style is always on. Decoration follows the words (a look asked for by name comes
 * with ornament). Structure follows what the request calls for: its own words for moving, sizing and hiding, or a
 * look that cannot be had without them. An unclear request gets style and decoration, never structure; intensity
 * grants none.
 */
export function capabilitiesFor(i: ScopeInput): Capabilities {
  const words = i.prompt.replace(/\s+/g, ' ').trim();
  const mode = i.structure ?? 'asked';
  // what was said not to be done asks for nothing
  const asked = words.replace(NEGATED, ' ');
  const onlyColour = ONLY_COLOUR.test(asked) || isRecolour(words);
  const asksAdd = ADD.test(asked);
  // a look asked for by name (a forest, cottagecore) comes with ornament; a refinement only when it asks for some
  const decorate = !onlyColour && (asksAdd || DECORATE.test(asked) || !i.refinement);
  // ("a grid pattern", "make the shadows smaller", "remove the red border" are about a look: they ask for no structure)
  const saysLayout = asksFor(asked, LAYOUT, LAYOUT_SURE) || RESHAPE.test(asked);
  const saysHide = asksFor(asked, HIDE, null) || DECLUTTER.test(asked);
  // "keep the layout", "don't move anything": the structure stays, also when the setting leaves it to the designer
  const forbids = [...words.matchAll(NEGATED)].some((m) => /\b(layout|structure|anything|everything|positions?|where (?:it is|they are))\b/i.test(m[0]) || (LAYOUT.test(m[0]) && !/\b(the|this|that|my) [a-z]/i.test(m[0])));
  const layout = mode === 'off' ? false : mode === 'open' ? saysLayout || (!onlyColour && !forbids) : saysLayout;
  const hide = mode === 'off' ? false : mode === 'open' ? saysHide || (!onlyColour && !forbids) : saysHide;
  const layoutTargets = layout ? targetsOf(asked, LAYOUT) : [];
  const hideTargets = hide ? targetsOf(asked, HIDE) : [];
  const keep = keptOf(words);
  return {
    style: true,
    decorate,
    // (a picture in the flow, with room of its own, is the designer's to choose wherever it may decorate: on a page
    // with no empty room it is the only place for artwork that covers nothing. Owner's decision, 2026-12-11. Not
    // against a "keep the layout", and not when the owner's setting leaves the structure alone.)
    addElements: !onlyColour && (asksAdd || (decorate && !forbids && mode !== 'off')),
    layout,
    hide,
    // the escape hatch, also for a recolour: a part the scene has no group for (an old table cell coloured by an
    // attribute) can be reached no other way. What it may hold is checked by itself (cssPolicy.ts)
    customCss: true,
    ...(layoutTargets.length ? { layoutTargets } : {}),
    ...(hideTargets.length ? { hideTargets } : {}),
    ...(keep.length ? { keep } : {}),
    // "keep the layout", "don't move anything": also the design's own earlier layout work stays as it is
    ...(forbids ? { keepStructure: true as const } : {}),
  };
}

/** The scope, said to the model in a few lines (it is enforced whether or not the model reads it). */
export function scopeLine(c: Capabilities): string {
  const yes = ['style'];
  if (c.decorate) yes.push('decorate (pictures that take no room)');
  if (c.addElements) yes.push('add elements (a picture in the flow, with room of its own: inline-before, inline-after)');
  if (c.layout) yes.push(`layout tools${c.layoutTargets?.length ? ` (the request names: ${c.layoutTargets.join(', ')})` : ''}`);
  if (c.hide) yes.push(`hide${c.hideTargets?.length ? ` (the request names: ${c.hideTargets.join(', ')})` : ''}`);
  if (c.customCss) yes.push('custom CSS (visual properties; only for a part no group covers, with a selector the scene or inspect showed you, never a guessed one)');
  const no = [!c.decorate && 'decorate', !c.addElements && 'add elements', !c.layout && 'layout tools', !c.hide && 'hide', !c.customCss && 'custom CSS'].filter(Boolean);
  const structural = c.layout || c.hide ? ' Use the layout tools only for what the request needs and styling cannot give; change as little of the structure as meets it.' : '';
  const keep = c.keep?.length ? ` Leave as it is: ${c.keep.join(', ')}.` : '';
  return `Allowed this turn: ${yes.join(', ')}.${no.length ? ` Not allowed (operations that need them are refused): ${no.join(', ')}.` : ''}${structural}${keep}`;
}

/** Other names a part goes by on real sites. */
const ALSO: Record<string, string[]> = {
  sidebar: ['aside', 'guide', 'drawer', 'rail', 'side', 'secondary', 'navigation'],
  navigation: ['nav', 'menu', 'guide', 'sidebar'],
  nav: ['navigation', 'menu', 'guide'],
  menu: ['nav', 'navigation'],
  header: ['masthead', 'topbar', 'banner', 'appbar', 'top-bar'],
  footer: ['contentinfo'],
  search: ['searchbox', 'query'],
  comments: ['comment', 'replies'],
  ads: ['ad-', 'advert', 'sponsor', 'promo', 'promoted'],
  ad: ['ads', 'advert', 'sponsor', 'promo'],
  adverts: ['ad-', 'ads', 'sponsor', 'promo'],
  shorts: ['reel', 'short'],
  recommendations: ['related', 'recommend', 'suggest', 'secondary', 'upnext', 'up-next'],
  suggestions: ['suggest', 'related', 'recommend'],
  related: ['recommend', 'suggest', 'secondary'],
  chips: ['chip', 'filter', 'tag', 'pill'],
  filters: ['filter', 'chip'],
  notifications: ['notif', 'bell'],
  thumbnails: ['thumb', 'media'],
  videos: ['video', 'card'],
  cards: ['card', 'item'],
  logo: ['brand'],
  stories: ['story'],
  trending: ['trend', 'explore'],
};

/** Does this text (a group's kind, tag, selector and label; or a CSS selector) name one of the things asked for? */
export function namesTarget(haystack: string, targets: readonly string[] | undefined): boolean {
  // nothing in particular was named: the capability is general
  if (!targets?.length) return true;
  const hay = haystack.toLowerCase();
  for (const t of targets) {
    const forms = new Set([t, t.replace(/(es|s)$/, ''), `${t}s`, ...(ALSO[t] ?? []), ...(ALSO[t.replace(/s$/, '')] ?? [])]);
    for (const f of forms) if (f.length >= 3 && hay.includes(f)) return true;
  }
  return false;
}

// ---- which CSS properties belong to which capability ------------------------------------------------------------

/** Properties that move, size or reflow an element: only with the layout capability. */
const LAYOUT_PROPS = /^(display|position|top|right|bottom|left|inset(-.+)?|float|clear|width|height|min-width|max-width|min-height|max-height|inline-size|block-size|(min|max)-(inline|block)-size|margin(-.+)?|flex(-.+)?|grid(-.+)?|order|gap|row-gap|column-gap|columns|column-count|column-width|align-(items|self|content)|justify-(items|self|content)|place-(items|self|content)|overflow(-.+)?|transform|translate|rotate|scale|zoom|writing-mode|direction|table-layout|vertical-align|box-sizing|aspect-ratio|contain|content-visibility|white-space|text-wrap|word-break|overflow-wrap|line-clamp|-webkit-line-clamp|resize|scroll-.+|overscroll-.+|position-.+|anchor-.+|text-indent|border-spacing|object-(fit|position)|offset(-.+)?|shape-.+|text-overflow|hyphens|tab-size|text-orientation|font-size-adjust)$/;
/** Properties that can take something away or change what a click reaches: only with hide (or never, below). */
const HIDE_PROPS = /^(visibility|opacity|clip|clip-path|(-webkit-)?mask(-.+)?|backface-visibility|empty-cells)$/;
/** Never set on the site's own parts by the engine. */
const NEVER_PROPS = /^(pointer-events|user-select|-webkit-user-select|touch-action|z-index|content|cursor|caret-color|all|appearance|-webkit-appearance|will-change|isolation|counter-.+|quotes|speak|unicode-bidi|font-size-adjust|(-webkit-|-moz-)?text-size-adjust|-webkit-text-security)$/;
/** padding changes size a little; it is allowed with style up to a small amount (checked by value). */
const PADDING = /^padding(-.+)?$/;

/** Every CSS colour name. */
const COLOUR_NAMES = new Set('transparent currentcolor aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' '));
/** Functions that cannot be held to a bound, or that read from elsewhere. */
const UNBOUND = /\b(?:var|calc|env|attr|min|max|clamp|anchor|sibling-index|round|mod|rem|sin|cos|tan|pow|sqrt|hypot|log|exp|abs|sign)\(/i;

/**
 * Is the WHOLE value a colour (or a gradient, which is a picture)? Not "does a colour word occur in it":
 * "var(--red, 0px)" has one and is a length.
 */
export function isColourValue(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (!v || v.length > 600 || /\b(?:var|calc|env|attr|url)\(/.test(v)) return false;
  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(v)) return true;
  if (/^[a-z]+$/.test(v)) return COLOUR_NAMES.has(v);
  if (/^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?:[-+0-9.%,\s/]|deg|grad|rad|turn|none)*\)$/.test(v)) return true;
  // a gradient or a mix: made only of colours, numbers, angles and its own keywords
  if (/^(?:(?:repeating-)?(?:linear|radial|conic)-gradient|color-mix|color)\(/.test(v) && v.endsWith(')')) return /^[-#a-z0-9.%,\s()/+]*$/.test(v) && !UNBOUND.test(v.replace(/^[a-z-]+\(/, ''));
  return false;
}

/** The alpha of a plain colour value, when it says one (1 when it says none; null: not a plain colour). */
function alphaIn(value: string): number | null {
  const v = value.trim().toLowerCase();
  if (v === 'transparent') return 0;
  const hex = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/.exec(v);
  if (hex) return parseInt(hex[1] ? hex[1] + hex[1] : hex[2], 16) / 255;
  const fn = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(([^)]*)\)$/.exec(v);
  if (!fn) return null;
  const a = /[/,]\s*([0-9.]+)(%?)\s*$/.exec(fn[1].split(',').length === 4 || fn[1].includes('/') ? fn[1] : '');
  return a ? parseFloat(a[1]) / (a[2] ? 100 : 1) : 1;
}

/** Every length in a value, in pixels as nearly as can be said (null: one of them cannot be held to a bound). */
function lengthsIn(value: string): number[] | null {
  if (UNBOUND.test(value)) return null;
  const out: number[] = [];
  for (const m of value.matchAll(/(-?\d*\.?\d+)(px|pt|pc|em|rem|ex|ch|%|vw|vh|vmin|vmax|cm|mm|in|q)\b|(-?\d*\.?\d+)(%)/gi)) {
    const n = Math.abs(parseFloat(m[1] ?? m[3]));
    const unit = (m[2] ?? m[4]).toLowerCase();
    // (a unit that depends on the page counts at the most it is likely to be worth)
    out.push(n * (unit === 'px' ? 1 : unit === 'pt' ? 1.34 : unit === 'em' || unit === 'rem' || unit === 'ch' || unit === 'ex' ? 32 : unit === 'pc' ? 16 : unit === 'in' ? 96 : unit === 'cm' ? 38 : unit === 'mm' || unit === 'q' ? 4 : 20));
  }
  return out;
}

/**
 * Does this value make content disappear? Text of next to no size, text or a part drawn see-through, lines of text
 * pressed into each other: those take content away, and are refused like the hiding they amount to. Nothing else
 * about a look is held back (owner's decision: no caps on how large, wide or far a look may go; a design that
 * covers a control is found by the page's own checks and taken back).
 */
function lookValue(p: string, value: string): PropClass {
  const v = value.trim().toLowerCase();
  if (p === 'color' || p === '-webkit-text-fill-color') {
    // text that cannot be seen is hidden text (ops.ts lets a gradient clipped to the text through)
    const a = alphaIn(v);
    return a !== null && a < 0.3 ? 'hide' : 'style';
  }
  if (p === 'font-size' || p === 'font') {
    if (p === 'font-size' ? /^0+(\.0+)?$/.test(v) : /(?:^|\s)0+(?:\.0+)?(?:\/|\s|$)/.test(v)) return 'hide';
    const m = p === 'font' ? /(?:^|\s)(\d*\.?\d+)(px|pt|em|rem|%)(?=\s|\/|$)/.exec(v) : /^(\d*\.?\d+)(px|pt|em|rem|%|vw|vh|vmin|vmax)$/.exec(v);
    if (!m) return 'style';
    const n = parseFloat(m[1]);
    const least = m[2] === 'px' ? 6 : m[2] === 'pt' ? 4.5 : m[2] === '%' ? 40 : m[2] === 'em' || m[2] === 'rem' ? 0.4 : 0.3;
    return n < least ? 'hide' : 'style';
  }
  if (p === 'line-height') {
    const m = /^(\d*\.?\d+)(px|em|rem|%)?$/.exec(v);
    if (!m) return 'style';
    const n = parseFloat(m[1]);
    return n < (m[2] === 'px' ? 6 : m[2] === '%' ? 40 : 0.4) ? 'hide' : 'style';
  }
  if (p === 'letter-spacing' || p === 'word-spacing') {
    // (letters pushed into one another: the words are gone)
    const m = /^(-\d*\.?\d+)(px|em|rem)$/.exec(v);
    return m && parseFloat(m[1]) < (m[2] === 'px' ? -8 : -0.5) ? 'hide' : 'style';
  }
  if (/^(filter|(-webkit-)?backdrop-filter)$/.test(p)) {
    for (const m of v.matchAll(/opacity\(\s*([0-9.]+)(%?)\s*\)/g)) if (parseFloat(m[1]) / (m[2] ? 100 : 1) < 0.3) return 'hide';
    return 'style';
  }
  return 'style';
}

export type PropClass = 'style' | 'layout' | 'hide' | 'never';

/**
 * Which capability a property on one of the SITE's elements needs. `known`: the site's own colour variables the scene
 * lists (when given, no other variable of the site's may be written).
 */
export function classOf(prop: string, value: string, known?: ReadonlySet<string>): PropClass {
  const p = prop.startsWith('--') ? prop : prop.toLowerCase();
  if (p.startsWith('--')) {
    if (/^--ww-popup-(bg|text|border)$/.test(p)) return isColourValue(value) ? 'style' : 'layout';
    // A site's own variable may feed its widths, its display or its stacking, and ANY value that is wrong there (also
    // a colour) changes that. So only a variable known to be a colour (the scene found the page's parts taking their
    // colour from it) is written, and only with a value that is a colour as a whole.
    if (known && !known.has(p)) return 'layout';
    if (isColourValue(value)) return 'style';
    return /^(none|hidden|collapse|0|0px|0%|0em|0rem)$/i.test(value.trim()) ? 'hide' : 'layout';
  }
  if (NEVER_PROPS.test(p)) return 'never';
  if (LAYOUT_PROPS.test(p)) return 'layout';
  if (p === 'opacity') {
    // dimming is a look; near-invisible is hiding
    const n = /^\s*[0-9.]+\s*$/.test(value) ? parseFloat(value) : /^\s*[0-9.]+%\s*$/.test(value) ? parseFloat(value) / 100 : NaN;
    return Number.isFinite(n) && n >= 0.3 ? 'style' : 'hide';
  }
  if (HIDE_PROPS.test(p)) return 'hide';
  if (PADDING.test(p)) {
    const l = lengthsIn(value);
    return l && !/-\d/.test(value) && l.every((n) => n <= 32) ? 'style' : 'layout';
  }
  // (owner's decision: no list of permitted looks. A property that is not known to move, size, hide or change what a
  // click reaches is a look; only values that amount to hiding or covering are held back, below)
  return lookValue(p, value);
}

/**
 * May this property be written on a site element as a plain style (a style operation, or custom CSS)? Only looks may.
 * Whatever moves, sizes, reflows or hides is never written free-form, whatever the request allows: that is what the
 * layout tools are for (layout.ts), which build their own declarations from checked settings.
 */
export function mayStyle(prop: string, value: string, known?: ReadonlySet<string>): boolean {
  return classOf(prop, value, known) === 'style';
}
