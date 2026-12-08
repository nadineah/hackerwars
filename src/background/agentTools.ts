import { neutralize } from './anthropic';
import type { ToolDef } from './providers';
import { BEHAVIOR_TYPES } from '../shared/behaviors';

/**
 * What Claude can do on the page besides changing it, the same in the chat and in the Add or modify box
 * (docs/spec-claude-agent.md): look, try and paint. The page answers the lookups (in or out of Edit Mode), the image
 * model the painting. Each tool call also says, in a few words, what Claude is doing: the person sees them.
 */

/** Every tool says what Claude is doing, in a few words the person sees while it works. */
export const DOING = { type: 'string', description: 'A few words for the user about what you are doing, shown while you work ("Checking the chips", "Trying the hover look").' };

const SELECTOR_PROP = { type: 'string', description: '"&" (the selection), "& .chip", any selector on the page (".header .logo"), or leave it out for the selection.' };
const REF_PROP = { type: 'string', description: 'A ref instead of a selector: r3 (page outline), e12 (around).' };
/** What Claude can do besides changing the page: look, try, paint. Each is answered by the page (or the image model). */
export const LOOKUPS: ToolDef[] = [
  {
    name: 'outline',
    description: 'The tree of the selection or any part of the page: every child before any grandchild, alike siblings on one line (with which one the site marks selected).',
    input_schema: { type: 'object', properties: { selector: SELECTOR_PROP, ref: REF_PROP, doing: DOING } },
  },
  {
    name: 'inspect',
    description: 'A close look at what a selector finds (the first 6): attributes, styles now, ::before / ::after, Web Whimsy\'s edits on it, and the CSS rules for it from the site and from the Web Whimsy design (states and decorations first).',
    input_schema: { type: 'object', properties: { selector: SELECTOR_PROP, ref: REF_PROP, doing: DOING } },
  },
  {
    name: 'screenshot',
    description: 'A picture of the selection, any part (selector or ref), or "view" (the window as the user sees it).',
    input_schema: { type: 'object', properties: { selector: SELECTOR_PROP, ref: { type: 'string', description: 'A ref (r3, e12), or "view".' }, doing: DOING } },
  },
  {
    name: 'interact',
    description: 'Try the page like a person: point at something (hover), focus it, click something that opens or shows something (a menu, dropdown, tab or expandable part; nothing else is clicked), type into a plain text or search field (text: to see its suggestions; never sent), or scroll it into view; "leave" ends it. The user sees it happen. Then take a screenshot to see the look. Links, form submits and anything that cannot be taken back are never clicked, and private fields never typed in. Everything goes back when you are done.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['hover', 'focus', 'click', 'type', 'scroll', 'leave'] }, text: { type: 'string', description: 'For type: what to type (no Enter).' }, selector: SELECTOR_PROP, ref: REF_PROP, doing: DOING }, required: ['action'] },
  },
  {
    name: 'design',
    description: 'The Web Whimsy design on this page, as it is now: its layers (a chat\'s theme and the editor\'s element edits, yours included), and their CSS. Search it, or read it in parts.',
    input_schema: { type: 'object', properties: { search: { type: 'string', description: 'Only rules whose selector or declarations contain this.' }, part: { type: 'string', enum: ['layers', 'css', 'edits'] }, from: { type: 'number', description: 'Where to go on reading (characters).' }, doing: DOING } },
  },
  {
    name: 'around',
    description: 'What is around the selection: what it sits in (parents), next to it (siblings), the elements like it elsewhere (similar: target "similar" changes them all), the page. Each with a ref.',
    input_schema: { type: 'object', properties: { kinds: { type: 'array', items: { type: 'string', enum: ['parents', 'siblings', 'similar', 'page'] } }, doing: DOING }, required: ['kinds'] },
  },
];
/** A built-in behaviour and its settings (the Claude box names parts by ref; the chat by selector). */
export const BEHAVIOR_PROP = {
  type: 'object',
  description: 'Only when the user asks for something to happen. One of the built-in behaviours with its settings.',
  properties: {
    type: { type: 'string', enum: [...BEHAVIOR_TYPES] },
    url: { type: 'string', description: 'link: the full https address' },
    newTab: { type: 'boolean', description: 'link: open in a new tab (default true)' },
    to: { type: 'string', description: 'scroll_to: a ref from the page outline, or "top"' },
    text: { type: 'string', description: 'copy: the text to copy; note: what it starts with' },
    done: { type: 'string', description: 'copy: what it says once copied' },
    target: { type: 'string', description: 'toggle: the ref of the part it shows and hides' },
    startHidden: { type: 'boolean', description: 'toggle: that part starts hidden' },
    show: { type: 'string', description: 'toggle: its words while the part is hidden' },
    hide: { type: 'string', description: 'toggle: its words while the part shows' },
    remember: { type: 'boolean', description: 'dismiss: stays closed on this device' },
    at: { type: 'string', description: 'countdown: the moment, ISO 8601 with the offset, e.g. 2027-05-03T09:00:00+02:00' },
    ended: { type: 'string', description: 'countdown, timer: its words once the time is up' },
    minutes: { type: 'number', description: 'timer: minutes it counts down from' },
    countUp: { type: 'boolean', description: 'timer: a stopwatch counting up instead' },
    timeZone: { type: 'string', description: 'clock: an IANA time zone like Asia/Tokyo; empty for the viewer\'s own' },
    format: { type: 'string', enum: ['time', 'date', 'both'], description: 'clock: what it shows' },
    morning: { type: 'string', description: 'greeting: words from 5:00' },
    afternoon: { type: 'string', description: 'greeting: words from 12:00' },
    evening: { type: 'string', description: 'greeting: words from 17:00' },
    night: { type: 'string', description: 'greeting: words from 22:00' },
    from: { type: 'string', description: 'progress: the start moment (ISO 8601 with the offset)' },
    until: { type: 'string', description: 'progress: the end moment (ISO 8601 with the offset)' },
    value: { type: 'number', description: 'progress: a fixed value 0–100, when there are no moments' },
    items: { type: 'array', items: { type: 'string' }, description: 'rotator: its short texts; checklist: its items (at most 20)' },
    every: { type: 'number', description: 'rotator: seconds between texts (at least 3); 0 for a new one each visit' },
    label: { type: 'string', description: 'counter: what it counts' },
    step: { type: 'number', description: 'counter: how much one click adds (default 1)' },
  },
  required: ['type'],
};

/** The same for the chat: the parts a behaviour names are selectors. */
export const CHAT_BEHAVIOR_PROP = {
  ...BEHAVIOR_PROP,
  properties: {
    ...BEHAVIOR_PROP.properties,
    to: { type: 'string', description: 'scroll_to: a selector of the part it scrolls to (one element), or "top"' },
    target: { type: 'string', description: 'toggle: a selector of the part it shows and hides (one element)' },
  },
};

/**
 * The chat's behaviours: one call per behaviour, checked and saved at once, answered with what was saved or exactly
 * why not (so the AI fixes it and calls again). {"list": true} gives every behaviour's settings and the ones on the page.
 */
export const BEHAVIOR_TOOL: ToolDef = {
  name: 'behavior',
  description: `Make something on the page DO something with Web Whimsy's built-in behaviours (no scripts run otherwise): ${BEHAVIOR_TYPES.join(', ')}. One call per behaviour: it is checked and saved at once (before your first submit_design, it is saved with that design) and you are told what was saved or exactly why not, so you can fix it and call again. {"list": true} gives every behaviour's settings and the ones already on the page. Live ones (a clock, a timer, a countdown, …) go on an element you add with "add". On the site's own links and buttons it takes over what their click does; not on fields people type in (add an element beside them). {"selector": …, "remove": true} takes one off.`,
  input_schema: {
    type: 'object',
    properties: {
      doing: DOING,
      list: { type: 'boolean', description: 'true: answer with every behaviour, its settings, and the ones on the page now (nothing else needed).' },
      selector: { type: 'string', description: 'The element: a selector that finds exactly it on the page, or an element edit\'s own ([data-ww-e~="e…"]) to change or remove its behaviour.' },
      add: {
        type: 'object',
        description: 'A new element there that does it.',
        properties: {
          kind: { type: 'string', enum: ['text', 'heading', 'button', 'box'] },
          position: { type: 'string', enum: ['before', 'after', 'inside'] },
          text: { type: 'string', description: 'Its words (a live one writes its own).' },
          css: { type: 'object', additionalProperties: { type: 'string' }, description: 'Its own styles, property: value.' },
        },
        required: ['kind'],
      },
      behavior: CHAT_BEHAVIOR_PROP,
      remove: { type: 'boolean', description: 'Take this element\'s behaviour off.' },
    },
  },
};

/** The chat's lookups: the same, worded for a page with nothing selected (no &; a screenshot is the view unless a part is named). */
const CHAT_SELECTOR = { type: 'string', description: 'Any selector on the page (".header .logo").' };
const CHAT_REF = { type: 'string', description: 'A ref from the page outline (r3).' };
export const CHAT_LOOKUPS: ToolDef[] = LOOKUPS.filter((t) => t.name !== 'around').map((t) => {
  const props = (t.input_schema as { properties: Record<string, unknown> }).properties;
  const own = { ...props, ...('selector' in props ? { selector: CHAT_SELECTOR } : {}), ...('ref' in props ? { ref: CHAT_REF } : {}) };
  if (t.name === 'screenshot') return { ...t, description: 'A picture of the page as the user sees it ("view", the default), or of one part close up (selector or ref).', input_schema: { ...t.input_schema, properties: { ...own, ref: { type: 'string', description: 'A ref (r3), or "view".' } } } };
  return { ...t, input_schema: { ...t.input_schema, properties: own } };
});
/** Working on the page as someone at a browser does (content/workbench.ts): nothing of it is saved or stays. */
export const WORKBENCH: ToolDef[] = [
  { name: 'tour', description: 'Goes through the whole page from top to bottom and shows you each screen (up to 6), then goes back to where the user was.', input_schema: { type: 'object', properties: { doing: DOING } } },
  { name: 'measure', description: 'The size, place and any computed CSS properties of everything a selector finds (up to 40): whether things line up, what really applies, what your rule did.', input_schema: { type: 'object', properties: { doing: DOING, selector: CHAT_SELECTOR, properties: { type: 'array', items: { type: 'string' }, description: 'CSS properties, such as "background-color", "z-index", "font-size".' } }, required: ['selector'] } },
  { name: 'try', description: 'Puts CSS on the page without saving it, over the design as it is, and shows you the window: to find out what works before it goes into the design. Each try replaces the one before; empty css takes it off. (For experiments: a whole design is submitted, not tried first.)', input_schema: { type: 'object', properties: { doing: DOING, css: { type: 'string' } }, required: ['css'] } },
  { name: 'film', description: 'Shows you something moving, as a few still pictures of moments you choose: an animation as the page loads, what happens when something is pointed at, or what is always moving. The only way to see motion: a screenshot catches one instant.', input_schema: { type: 'object', properties: { doing: DOING, moment: { type: 'string', enum: ['load', 'hover', 'always'] }, selector: { type: 'string', description: 'What to watch (and for hover, point at); the window if left out.' }, at: { type: 'array', items: { type: 'number' }, description: 'Which moments, in milliseconds (up to 6), such as [0, 120, 260, 600].' } }, required: ['moment'] } },
];
/** For artwork (docs/illustrator.md): measured on the page, so that it need not be guessed from a screenshot. */
export const ARTWORK_LOOKUPS: ToolDef[] = [
  { name: 'room', description: 'Measures the window as it is now for artwork: its empty spaces, the page-wide backgrounds that would hide a picture behind the page, its main parts and the things alike (cards, rows) with their sizes and whether they cut off what sticks out.', input_schema: { type: 'object', properties: { doing: DOING } } },
  { name: 'fit', description: 'Measures how the design\'s artwork sits in the window as it is now: how much of the background picture shows and what hides it, the elements you inserted that cover or block something, are cut off or do not show, words with no panel behind them, sideways scrolling. (Not ::before and ::after: look at those in a screenshot.) Scroll first (interact) to measure further down.', input_schema: { type: 'object', properties: { doing: DOING } } },
];
/** Only when painted pictures are allowed: Claude sees the painting before it uses it. */
export const PAINT_TOOL: ToolDef = {
  name: 'paint_picture',
  description: 'Have the image model paint a picture (the most expensive thing you can do: only when drawing would not do). You see it, then use it as the answer says.',
  input_schema: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'A short name: lowercase letters, digits, hyphens.' },
      prompt: { type: 'string', description: 'The picture, fully described: subject, style, colours (hex), background or transparent. No text in it.' },
      shape: { type: 'string', enum: ['square', 'wide', 'tall'] },
      transparent: { type: 'boolean' },
      quality: { type: 'string', enum: ['medium', 'high'], description: 'high for a large picture seen across a big area (a page background: with shape wide it is painted at 2560x1440 and stays sharp); medium (the default) for anything smaller.' },
      doing: DOING,
    },
    required: ['id', 'prompt'],
  },
};

/** What one step answers: each tool call's result (text, and a screenshot or picture), then the tokens used so far. */
export function toolResults(results: { id: string; text: string; image?: string; images?: string[]; error?: boolean }[], spentTokens: number): unknown[] {
  return [
    ...results.map((r) => ({
      type: 'tool_result',
      tool_use_id: r.id,
      content: [
        { type: 'text', text: `<lookup_result>\n${neutralize(String(r.text ?? '').slice(0, 40_000))}\n</lookup_result>` },
        ...[...(r.image ? [r.image] : []), ...(r.images ?? [])].map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
      ],
      ...(r.error ? { is_error: true } : {}),
    })),
    ...(spentTokens ? [{ type: 'text', text: `(This request has used about ${Math.round(spentTokens / 100) / 10}k tokens so far.)` }] : []),
  ];
}
