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
    focus: { type: 'number', description: 'pomodoro: minutes of focus (default 25)' },
    rest: { type: 'number', description: 'pomodoro: minutes of a short rest (default 5)' },
    longRest: { type: 'number', description: 'pomodoro: minutes of the long rest after the last round (default 15)' },
    rounds: { type: 'number', description: 'pomodoro: focus sessions before the long rest (default 4)' },
    look: { type: 'string', enum: ['tomato', 'teacup', 'plant', 'moon', 'plain'], description: 'pomodoro: the little drawing in its ring (the plant grows as time passes)' },
    focusWords: { type: 'string', description: 'pomodoro: what focus is called ("Deep work", "Study")' },
    restWords: { type: 'string', description: 'pomodoro: what a rest is called ("Tea break")' },
    chime: { type: 'boolean', description: 'pomodoro: a soft chime when a part ends (default true)' },
    words: { type: 'string', description: 'time_today: the words before this site\'s minutes today (default "Here today")' },
    top: { type: 'number', description: 'time_today: how many of today\'s sites its list shows (1–10)' },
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
/** Only when painted pictures are allowed: Claude sees the painting before it uses it. */
export const PAINT_TOOL: ToolDef = {
  name: 'paint_picture',
  description: 'Have the image model paint a picture: about a cent or two and 15 seconds at medium quality (high, for a page-wide background, is many times that). You see it, then use it as the answer says. A cut-out of one subject (transparent: true) sits on any page; a painted rectangle covers what is behind it.',
  input_schema: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'A short name: lowercase letters, digits, hyphens.' },
      prompt: { type: 'string', description: 'The picture, fully described: subject, style, colours (hex), background or transparent. No text in it.' },
      shape: { type: 'string', enum: ['square', 'wide', 'tall'] },
      transparent: { type: 'boolean' },
      quality: { type: 'string', enum: ['medium', 'high'], description: 'medium (the default) is painted at 1536 on its long side. high (painted at 2560x1440 when wide, many times the cost) only for a detailed or photographic picture seen across the whole window; soft, flat, watercolour or painterly styles look the same at medium.' },
      size: { type: 'string', enum: ['small', 'medium', 'large'], description: 'How large it shows on the page, so it is kept no larger than needed: small for an icon or accent (up to about 300px), medium for a picture in a card or corner (up to about 800px), large for a background, banner or scene (the default: kept as painted).' },
      replaces: { type: 'string', description: 'When this painting is to take the place of a painted picture the design already has: that picture\'s token. Only after the user has agreed to have it painted again (you asked in your last reply, and they said yes): otherwise it is refused.' },
      doing: DOING,
    },
    required: ['id', 'prompt'],
  },
};

/**
 * The picture tool (docs/spec-picture-tool.md): the extension keeps each SVG picture with its parts named, and a
 * picture is changed with short commands on those parts instead of being drawn again. Every change is a new picture (a
 * new token), so the design's history keeps the old one.
 *
 * PICTURE_PROPS is every setting the tool's code understands (index.ts). The chat's AI is shown only those for looking
 * at and changing a picture: it gets a new one by naming it in a <picture> line (owner, 2026-12-24). Edit Mode's AI is
 * also shown describe (elementAi.ts), and a named picture is itself made through describe.
 */
export const PICTURE_PROPS = {
  describe: { type: 'string', description: 'A new picture drawn by the illustrator: what it shows, in a sentence or two, and the colours to use (hex). No text in it.' },
  w: { type: 'number', description: 'With describe: its width on the page in px.' },
  h: { type: 'number', description: 'With describe: its height on the page in px.' },
  draw: { type: 'string', description: 'A new picture you write yourself: a complete SVG with a viewBox and named parts (the ww- tags may be used in it).' },
  generate: { type: 'string', description: 'A new picture made by a script: a function body that gets kit and returns the SVG string.' },
  about: { type: 'string', description: 'With describe, draw or generate: what the picture shows, in a few words.' },
  of: { type: 'string', description: 'The picture to look at or change, by its token: one you drew, any url("ww-asset-art:…") picture that is an SVG, or a picture written into the current design\'s CSS (its ww-asset-… token there, when it is an SVG). To change an existing picture, always change THIS one (look at its parts, then edits): never draw it again from memory.' },
  look: { description: 'With of: true for its parts map, or a part\'s name for that part\'s own SVG.' },
  edits: { type: 'array', items: { type: 'object' }, description: 'With of: the commands, done in order.' },
  doing: DOING,
};

export const PICTURE_TOOL: ToolDef = {
  name: 'picture',
  description: "Inspect or edit an existing SVG picture. Do not call this tool to create a new picture: declare new pictures in a <picture> line before the CSS (see the submission format). This tool does not work on painted pictures.\n\nInspecting:\n- Pass the picture's exact token in of. Use look: true to get its parts map (each part, its position and its colours), or look: \"roof\" to get one part's own SVG.\n\nEditing:\n- Pass the token in of, with a list of edits. Change only the affected parts; never recreate the picture. Commands run in the order given. The tool returns a new token, and replaces the old token automatically if it is in the saved design.\n\nEdit commands:\n- {\"do\":\"replace\",\"part\":\"roof\",\"svg\":\"<path …/>\"} (redraw just that part)\n- {\"do\":\"add\",\"svg\":\"…\",\"into\":\"house\"} (into and before optional)\n- {\"do\":\"remove\",\"part\":\"…\"}\n- {\"do\":\"recolor\",\"from\":\"#hex\",\"to\":\"#hex\",\"part\":\"…\"} (part optional; to may be a CSS linear-gradient(…) or radial-gradient(…))\n- {\"do\":\"move\",\"part\":\"…\",\"x\":10,\"y\":-5} (by how much)\n- {\"do\":\"scale\",\"part\":\"…\",\"by\":1.2}\n- {\"do\":\"flip\",\"part\":\"…\",\"axis\":\"x\"}\n- {\"do\":\"order\",\"part\":\"…\",\"to\":\"front\"} (front, back, forward, backward)",
  input_schema: {
    type: 'object',
    properties: {
      of: { type: 'string', description: 'The exact token of the SVG picture to inspect or change: any url("ww-asset-art:…") picture that is an SVG, or a ww-asset-… token in the current design\'s CSS when it is an SVG.' },
      look: { description: 'true for the parts map, or a part\'s name for that part\'s own SVG.' },
      edits: { type: 'array', items: { type: 'object' }, description: 'The edit commands, run in order.' },
      doing: DOING,
    },
  },
};

/**
 * The page's own checks (docs/spec-picture-tool.md): what the readability fixes, the pop-up theming and the picture and
 * overflow checks found, worked out on the page with no AI. They are reported after every save anyway; the tool asks
 * again (after scrolling to new content, before finishing), for numbers instead of a screenshot.
 */
export const CHECK_TOOL: ToolDef = {
  name: 'check',
  description: 'The page\'s own checks, as numbers and short lines (cheap: no screenshot): text and icons still too faint after the automatic readability fixes (with their colours), whether the site\'s pop-ups take your colours, how much of a background picture shows, and anything wider than the window. They come after every save anyway; ask again after scrolling to new content.',
  input_schema: { type: 'object', properties: { doing: DOING } },
};

/**
 * Remake (docs/spec-remake.md): pictures made before, which a person checked, as starting points. Only with a Web
 * Whimsy account (the collection is ours, on our server).
 */
export const REMAKE_TOOL: ToolDef = {
  name: 'remake',
  description: 'Before you draw or paint a picture from nothing, look in Web Whimsy\'s collection of pictures made before (each checked by a person) for a starting point: it is free and quick. search: a few words of what you need ("sleepy panda", "paper lantern"). Drawn ones come with their SVG: build on it (its colours, shapes, pose, details) to fit this design, as your own drawing. use: an id from a search, to keep that picture as it is (not one marked needs_change); you get a url(...) to use like a painted picture. Nothing that fits: draw or paint as usual.',
  input_schema: {
    type: 'object',
    properties: {
      search: { type: 'string', description: 'What the picture shows, in a few plain words ("sleepy panda"). Never names, text or details from the page: only letters are sent.' },
      use: { type: 'string', description: 'An id from a search, to use that picture as it is.' },
      doing: DOING,
    },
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
