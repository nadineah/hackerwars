import { neutralize } from './anthropic';
import type { ToolDef } from './providers';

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
    description: 'A close look at what a selector finds (the first 6): attributes, styles now, ::before / ::after, Whimsy Web\'s edits on it, and the CSS rules for it from the site and from the Whimsy Web design (states and decorations first).',
    input_schema: { type: 'object', properties: { selector: SELECTOR_PROP, ref: REF_PROP, doing: DOING } },
  },
  {
    name: 'screenshot',
    description: 'A picture of the selection, any part (selector or ref), or "view" (the window as the user sees it).',
    input_schema: { type: 'object', properties: { selector: SELECTOR_PROP, ref: { type: 'string', description: 'A ref (r3, e12), or "view".' }, doing: DOING } },
  },
  {
    name: 'interact',
    description: 'Try the page like a person: point at something (hover), focus it, or scroll it into view; "leave" ends it. The user sees it happen. Then take a screenshot to see the look. Everything goes back when you are done.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['hover', 'focus', 'scroll', 'leave'] }, selector: SELECTOR_PROP, ref: REF_PROP, doing: DOING }, required: ['action'] },
  },
  {
    name: 'design',
    description: 'The Whimsy Web design on this page, as it is now: its layers (a chat\'s theme and the editor\'s element edits, yours included), and their CSS. Search it, or read it in parts.',
    input_schema: { type: 'object', properties: { search: { type: 'string', description: 'Only rules whose selector or declarations contain this.' }, part: { type: 'string', enum: ['layers', 'css', 'edits'] }, from: { type: 'number', description: 'Where to go on reading (characters).' }, doing: DOING } },
  },
  {
    name: 'around',
    description: 'What is around the selection: what it sits in (parents), next to it (siblings), the elements like it elsewhere (similar: target "similar" changes them all), the page. Each with a ref.',
    input_schema: { type: 'object', properties: { kinds: { type: 'array', items: { type: 'string', enum: ['parents', 'siblings', 'similar', 'page'] } }, doing: DOING }, required: ['kinds'] },
  },
];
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
  description: 'Have the image model paint a picture (the most expensive thing you can do: only when drawing would not do). You see it, then use it as the answer says.',
  input_schema: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'A short name: lowercase letters, digits, hyphens.' },
      prompt: { type: 'string', description: 'The picture, fully described: subject, style, colours (hex), background or transparent. No text in it.' },
      shape: { type: 'string', enum: ['square', 'wide', 'tall'] },
      transparent: { type: 'boolean' },
      doing: DOING,
    },
    required: ['id', 'prompt'],
  },
};

/** What one step answers: each tool call's result (text, and a screenshot or picture), then the tokens used so far. */
export function toolResults(results: { id: string; text: string; image?: string; error?: boolean }[], spentTokens: number): unknown[] {
  return [
    ...results.map((r) => ({
      type: 'tool_result',
      tool_use_id: r.id,
      content: [
        { type: 'text', text: `<lookup_result>\n${neutralize(String(r.text ?? '').slice(0, 40_000))}\n</lookup_result>` },
        ...(r.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: r.image } }] : []),
      ],
      ...(r.error ? { is_error: true } : {}),
    })),
    ...(spentTokens ? [{ type: 'text', text: `(This request has used about ${Math.round(spentTokens / 100) / 10}k tokens so far.)` }] : []),
  ];
}
