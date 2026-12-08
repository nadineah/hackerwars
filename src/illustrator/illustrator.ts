import { artKey, newArtToken, type ArtRecord } from '../shared/art';
import { markArtFresh } from '../shared/storage';
import type { ArtKind, RenderMessage, RenderResponse } from '../shared/types';
import { runAgent, startRun, type AgentSetup, type ToolAnswer, type ToolCall } from '../background/agent';
import { DOING } from '../background/agentTools';
import { neutralize } from '../background/anthropic';
import { ILLUSTRATOR } from './guide';
import type { Effort, ToolDef } from '../background/providers';

/**
 * The illustrator (docs/illustrator.md): the designer says which pictures a theme needs, and a conversation of its own,
 * with nothing else to think about, draws them, looks at them and improves them. Each is kept like any picture.
 */
const MAX_PICTURES = 12;
const USUAL_LOOKS = 3;
const MAX_LOOKS = 10;
const KINDS: ArtKind[] = ['background', 'ornament', 'frame', 'band', 'button'];
const SIZE: Record<ArtKind, [number, number]> = { background: [2400, 1350], ornament: [500, 500], frame: [600, 600], band: [480, 80], button: [480, 160] };
/** How each is put on the page, for the designer. */
const USE: Record<ArtKind, (t: string) => string> = {
  background: (t) => `url("${t}") in CSS`,
  ornament: (t) => `url("${t}") in CSS, or an inserted img's src "${t}"`,
  frame: (t) => `on a ::before or ::after of what it goes round (content:""; position:absolute; inset:-10px; pointer-events:none; border:36px solid transparent; border-image:url("${t}") 25% / 36px stretch), the element itself position:relative; its size is the 36px`,
  band: (t) => `background:url("${t}") repeat-x 0 0 / auto 100%, on an element or ::after as high as it should be`,
  button: (t) => `on the button: background:(the colour of the drawing's middle, so that no seam shows as it moves); border:0; border-radius:999px (inside the drawing's shape); position:relative; isolation:isolate; and on its ::before: content:""; position:absolute; inset:-4px -10px; z-index:-1; pointer-events:none; box-sizing:border-box; border:0 solid transparent; border-width:0 44px; border-image:url("${t}") 0 33.34% fill stretch; will-change:transform (44px: about as wide as the ::before is high). A hover picture goes on ::after the same way, opacity:0 until :hover`,
};
const EFFORTS: Effort[] = ['low', 'medium', 'high', 'max'];
const MAX_PROGRAM = 600_000;

export const DRAW_TOOL: ToolDef = {
  name: 'draw_pictures',
  description: 'Has Web Whimsy\'s illustrator draw illustrations for this theme: scenery that fills the window, ornaments (characters, plants, lanterns, corner pieces…) on nothing, to place and move with CSS, and what the site\'s own parts can be made of: buttons, frames that stretch round cards and panels, and bands that repeat along bars and edges. How much goes into them is your call. Ask for all of them in one call, so they are one family. It sees nothing but what you write here. You see them, then use them as the answer says.',
  input_schema: {
    type: 'object',
    properties: {
      doing: DOING,
      style: { type: 'string', description: 'What they share, in a few sentences: the world and its mood, the time of day and where the light comes from, the palette as 6 to 9 hex colours and what each is for, and the website\'s own colours they sit beside.' },
      effort: { type: 'string', enum: EFFORTS, description: 'How much thought and drawing goes into them, and so time and cost. low: a few simple ornaments. medium: good ornaments, a modest scene. high: rich scenery, characters people look at closely. max: a showpiece (Ultra only).' },
      looks: { type: 'number', description: `How often the illustrator may look at each picture and improve it, the first look included: 1 for something simple, ${USUAL_LOOKS} as a rule, more for what the whole theme rests on (up to ${MAX_LOOKS}).` },
      pictures: {
        type: 'array',
        maxItems: MAX_PICTURES,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'A short name: lowercase letters, digits, hyphens.' },
            kind: { type: 'string', enum: [...KINDS], description: 'background: scenery behind the page. ornament: one thing on nothing. frame: goes round cards or panels of any size (one drawing; its corners stay, its sides stretch). band: a strip that repeats sideways (a trim, a garland, a fence, a shelf). button: what a button with words is made of, at any width (its words stay the site\'s own, on top); ask for a second one for when it is pointed at, if it should change. A round button or an icon is an ornament.' },
            what: { type: 'string', description: 'What it shows, vividly and fully: the things in it, where, doing what. For a background, also where the window is free, from room. For a frame, band or corner, also what it goes on and how big that is.' },
            width: { type: 'number', description: 'Its shape: a background is 2400 by 1350; an ornament about 300 to 900 on its long side; a frame 600 by 600; a band about 480 by 80 (one repeat); a button 480 by 160.' },
            height: { type: 'number' },
          },
          required: ['id', 'kind', 'what', 'width', 'height'],
        },
      },
    },
    required: ['style', 'effort', 'looks', 'pictures'],
  },
};

interface Wanted {
  id: string;
  kind: ArtKind;
  what: string;
  w: number;
  h: number;
}

/** What the designer asked for, as far as it can be drawn. */
export function readWanted(input: Record<string, unknown>): Wanted[] {
  const out: Wanted[] = [];
  const side = (v: unknown, usual: number) => Math.round(Math.max(64, Math.min(2400, Number(v) || usual)));
  for (const p of Array.isArray(input.pictures) ? (input.pictures as Record<string, unknown>[]) : []) {
    const id = String(p?.id ?? '').trim().toLowerCase();
    const what = String(p?.what ?? '').trim().slice(0, 1200);
    if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(id) || !what || out.length >= MAX_PICTURES || out.some((o) => o.id === id)) continue;
    const kind = KINDS.find((k) => k === p.kind) ?? 'ornament';
    // (a frame's corners are a quarter of it, a button's ends a third: their shape is set)
    const [w, h] = kind === 'frame' || kind === 'button' ? SIZE[kind] : [side(p.width, SIZE[kind][0]), side(p.height, SIZE[kind][1])];
    out.push({ id, kind, what, w, h });
  }
  return out;
}

const SHOW = { type: 'array', items: { type: 'string' }, description: 'The pictures to be shown now, by id.' };
const TOOLS: ToolDef[] = [
  { name: 'write', description: 'Adds to the end of the program, then shows pictures.', input_schema: { type: 'object', properties: { doing: DOING, show: SHOW, code: { type: 'string' } }, required: ['show', 'code'] } },
  {
    name: 'fix',
    description: 'Changes parts of the program, then shows pictures. Each find is copied exactly from it, and is in it once.',
    input_schema: { type: 'object', properties: { doing: DOING, show: SHOW, replace: { type: 'array', items: { type: 'object', properties: { find: { type: 'string' }, with: { type: 'string' } }, required: ['find', 'with'] } } }, required: ['show', 'replace'] },
  },
];

/** The side panel turns a drawing into a picture: there is nothing here to do it with. */
export async function renderInPanel(msg: Omit<RenderMessage, 'type'>): Promise<RenderResponse> {
  const r = (await chrome.runtime.sendMessage({ type: 'ww:render', ...msg } satisfies RenderMessage).catch(() => undefined)) as RenderResponse | undefined;
  return r ?? { ok: false, error: 'Nothing can be drawn while Web Whimsy\'s side panel is closed.' };
}

export interface Illustrator {
  apiKey: string;
  model: string;
  /** The most may be asked of it. */
  ultra?: boolean;
  signal?: AbortSignal;
  onUsage?: AgentSetup['onUsage'];
  progress?: (doing: string) => void;
  render?: typeof renderInPanel;
}

type Made = Extract<RenderResponse, { ok: true }>;

/** Draws what the designer asked for, and answers it. */
export async function drawPictures(c: ToolCall, how: Illustrator): Promise<ToolAnswer> {
  const wanted = readWanted(c.input);
  if (!wanted.length) return { id: c.id, text: 'Say which pictures: each with an id, a kind, what it shows and its size.', error: true };
  const asked = EFFORTS.find((e) => e === c.input.effort) ?? 'medium';
  const effort = asked === 'max' && !how.ultra ? 'high' : asked;
  const most = Math.max(1, Math.min(MAX_LOOKS, Math.round(Number(c.input.looks)) || USUAL_LOOKS));
  const render = how.render ?? renderInPanel;
  const drawn = new Map<string, Made>();
  const looks = new Map<string, number>();
  let program = '';

  const answer = async (call: ToolCall): Promise<ToolAnswer> => {
    const no = (text: string): ToolAnswer => ({ id: call.id, text, error: true });
    let next = program;
    if (call.name === 'fix') {
      for (const r of Array.isArray(call.input.replace) ? (call.input.replace as { find?: unknown; with?: unknown }[]) : []) {
        const find = String(r?.find ?? '');
        const count = find ? next.split(find).length - 1 : 0;
        if (count !== 1) return no(`Nothing was changed: "${find.slice(0, 80)}" is in the program ${count} times, not once.`);
        next = next.replace(find, () => String(r?.with ?? ''));
      }
    } else next = `${program}\n${String(call.input.code ?? '')}`;
    if (next.length > MAX_PROGRAM) return no('Nothing was changed: the program is too long.');
    program = next;

    const said: string[] = [];
    const images: string[] = [];
    let wrong = false;
    const show = (Array.isArray(call.input.show) ? call.input.show.map(String) : []).filter((id, i, list) => list.indexOf(id) === i).slice(0, MAX_PICTURES);
    for (const id of show) {
      const want = wanted.find((x) => x.id === id);
      const seen = (looks.get(id) ?? 0) + 1;
      if (!want) said.push(`There is no "${id.slice(0, 40)}" to draw.`);
      else if (seen > most + 1 || (seen > most && drawn.has(id))) said.push(`"${id}" is finished: leave it as it is.`);
      else {
        looks.set(id, seen);
        const r = await render({ program, id, kind: want.kind });
        if (r.ok) {
          drawn.set(id, r);
          images.push(r.look);
          said.push(`"${id}", look ${seen} of ${most}.`);
        } else {
          wrong = true;
          said.push(`"${id}" could not be drawn: ${r.error}`);
        }
      }
    }
    const left = wanted.filter((x) => !drawn.has(x.id)).map((x) => x.id);
    return { id: call.id, text: `The program is saved. ${said.join(' ')}${left.length ? ` Still to draw: ${left.join(', ')}.` : ''}`, ...(images.length ? { images } : {}), ...(wrong ? { error: true } : {}) };
  };

  // each drawing a few tries and no more, whatever happens
  const enough = new AbortController();
  let steps = 0;
  const setup: AgentSetup = {
    apiKey: how.apiKey,
    model: how.model,
    system: ILLUSTRATOR,
    effort,
    tools: TOOLS,
    signal: how.signal ? AbortSignal.any([how.signal, enough.signal]) : enough.signal,
    onUsage: (u, model) => {
      how.onUsage?.(u, model);
      if (++steps > wanted.length * most + 4) enough.abort();
    },
    progress: (doing) => how.progress?.(/^(Thinking about|Reading the page|Working)/.test(doing) ? 'Drawing' : doing),
  };
  const brief = `${String(c.input.style ?? '').trim().slice(0, 3000)}\n\n${wanted.map((x) => `- ${x.id} (${x.kind}, ${x.w} by ${x.h}): ${x.what}`).join('\n')}`;
  let trouble = '';
  try {
    await runAgent(setup, startRun([{ type: 'text', text: `You may look at each picture ${most === 1 ? 'once' : `${most} times`}.\n\nThe pictures:\n\n${neutralize(brief)}` }]), '', answer);
  } catch (e) {
    if (how.signal?.aborted) throw e;
    // what was drawn before it went wrong is still good
    trouble = e instanceof Error && !enough.signal.aborted ? e.message : '';
  }

  const lines: string[] = [];
  const images: string[] = [];
  for (const x of wanted) {
    const made = drawn.get(x.id);
    if (!made) {
      lines.push(`"${x.id}" could not be drawn.`);
      continue;
    }
    const token = newArtToken();
    const { data, still, w, h } = made;
    await chrome.storage.local.set({ [artKey(token)]: { data, ...(still ? { still } : {}), w, h, prompt: x.what.slice(0, 200) } satisfies ArtRecord });
    await markArtFresh(artKey(token)); // its design is saved a moment later: not cleaned up meanwhile
    lines.push(`"${x.id}" (${x.kind}, ${x.w}x${x.h}): ${USE[x.kind](token)}.`);
    images.push(made.look);
  }
  const none = !images.length;
  return { id: c.id, text: `${lines.join('\n')}${trouble ? `\n${trouble}` : ''}${none ? '\nDesign without them.' : '\nShown in that order (what is see-through is grey; frames, bands and buttons as they look in use).'}`, ...(none ? { error: true } : { images }) };
}
