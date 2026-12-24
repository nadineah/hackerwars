import type { Thinking, Usage } from '../shared/types';
import { DRAW_SYSTEM } from '../engine/prompt';
import { whenThereIsRoom } from './net';
import { sendAnthropicTurn } from './providers';

/**
 * The illustrator (Settings: the model that draws): every SVG picture is drawn by it, and since 2026-12-24 every
 * change to one is made by it too (owner: the designer is not good at SVG; it tried a "sea glass" look with CSS
 * effects on top of the picture, and offered edits it could not do well). One place for both the chat and Edit Mode.
 */

/** The most a drawing may write, thinking included. */
const FULL_DRAWING = 16_000;
/**
 * A lower most for an illustrator and thinking level that were measured (our server sets a request's worst case aside
 * from the allowance while it runs, so a lower most leaves more of it free for pictures made together). Measured
 * 2026-12-24: 22 drawings by GPT-6.2 Sol at low and at medium wrote 2,300 to 3,600 tokens on average, 5,400 at most.
 * Any other illustrator or level keeps the full most until it is measured (docs/todo.md).
 */
const MEASURED: Record<string, Partial<Record<Thinking, number>>> = { 'gpt-6.2-sol': { low: 8_000, medium: 8_000 } };
export const drawingLimit = (model: string, effort: Thinking | undefined): number => (effort && MEASURED[model]?.[effort]) || FULL_DRAWING;

/**
 * One request to the illustrator; its answer as text. Turned down for now by our server (one of several pictures made
 * together), it is asked again when there is room. Cut off at a lowered most, it is made once more at the full one
 * (a cut-off drawing cannot be used, and asking again at the same most would cut it off at the same place).
 */
export async function askIllustrator(a: { apiKey: string; model: string; ask: string; effort?: Thinking; level?: number; signal?: AbortSignal; onUsage: (usage: Usage) => void }): Promise<string> {
  const once = async (maxTokens: number) => {
    const res = await whenThereIsRoom(() => sendAnthropicTurn({ apiKey: a.apiKey, model: a.model, system: DRAW_SYSTEM, tools: [], messages: [{ role: 'user', content: [{ type: 'text', text: a.ask }] }], signal: a.signal, maxTokens, ...(a.effort ? { effort: a.effort } : {}), ...(a.level ? { level: a.level } : {}) }), a.signal);
    a.onUsage(res.usage);
    return res;
  };
  const most = drawingLimit(a.model, a.effort);
  let res = await once(most);
  if (res.stop === 'max_tokens' && most < FULL_DRAWING) res = await once(FULL_DRAWING);
  return (res.content as { type: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
}

/** A picture larger than this is not sent to be changed (a drawing is asked to stay under about 12,000 characters). */
export const MAX_CHANGE_CHARS = 60_000;

/**
 * The commands a picture is changed with (shared/pictureTool.ts applyPictureEdits), as the illustrator is told them.
 * It answers with these, not with the whole picture again: what it does not name stays exactly as it was, and a small
 * change costs little.
 */
const COMMANDS = [
  '{"do":"replace","part":"roof","svg":"<path …/>"} (draws that part again; it keeps its name)',
  '{"do":"add","svg":"…","into":"house","before":"door"} (new shapes; into and before are optional names of parts)',
  '{"do":"remove","part":"…"}',
  '{"do":"recolor","from":"#hex","to":"#hex","part":"…"} (part optional: without it, everywhere in the picture)',
  '{"do":"move","part":"…","x":10,"y":-5} (by how much)',
  '{"do":"scale","part":"…","by":1.2}',
  '{"do":"flip","part":"…","axis":"x"}',
  '{"do":"order","part":"…","to":"front"} (front, back, forward, backward)',
].join('\n');

/**
 * How the illustrator makes a picture move, said with every drawing and every change (owner, 2026-12-24: motion in a
 * picture is the illustrator's, as its look is). SVG animation elements, because they are the motion that stays with
 * a picture however it is shown: as a background image, and inline in the page, where a picture's own style sheet is
 * taken out (shared/inlineSvg.ts). The cleaner keeps a still version for people who ask for less motion.
 */
export const MOTION = [
  'Motion, only when it is asked for: write it with SVG animation elements (animate, animateTransform, animateMotion, set) placed inside the part that moves. Do not use a <style> sheet for motion: it is not kept.',
  'Motion that always runs (a sway, a flicker, a glint every few seconds): repeatCount="indefinite", gentle, on a few parts. Prefer moving, turning, scaling and fading (transform and opacity) to changing shapes or filters.',
  'Motion that answers the mouse (a part that moves or changes colour when it is pointed at or pressed): begin and end the animation on the events of a part of this picture, named by its id, as in begin="balloon.mouseover" end="balloon.mouseout", or begin="balloon.click". For a change that lasts while the part is pointed at, use <set … begin="balloon.mouseover" end="balloon.mouseout"/>; for a movement, an animation with restart="whenNotActive". The part that is pointed at must be a filled shape, so the mouse can find it.',
  'The picture must look complete while nothing moves.',
].join(' ');

/** A picture with motion that answers the mouse: it only does so where it is shown inline (a background image never hears of the mouse). */
export const answersMouse = (svg: string): boolean => /\sbegin="[^"]*(?:mouse|click|focus)/i.test(svg);
/** Said to the designer with such a picture, so it is placed where it works. */
export const INLINE_FOR_MOUSE = 'Its motion answers the mouse only where the picture is placed inline (an insert op with tag div and its token as svg, without pointer-events: none). As a background it stays still.';

/** What the illustrator is asked when a picture is to be changed: the picture as it is now, what it shows, and the change. */
export function changeRequest(p: { svg: string; description: string; change: string }): string {
  return [
    'Change this SVG illustration as asked.',
    `What it shows: ${p.description || 'a picture on a web page'}`,
    `The change: ${p.change}`,
    `The SVG as it is now:\n${p.svg}`,
    `Reply with a JSON list of edit commands and nothing else. Change only what was asked: everything you do not name stays exactly as it is. Keep the viewBox and the names (ids) of the parts.\nThe commands, run in the order given:\n${COMMANDS}`,
    'The SVG inside a command is plain SVG: shapes, gradients, clipPath, mask, filters. No scripts, links, images or text. A gradient or filter that a new shape uses goes in the same command\'s svg, inside <defs>, under an id the picture does not use yet. A new part gets its own <g id="…"> with a plain name.',
    'If the change touches most of the picture, reply with the whole changed SVG instead of commands: the same viewBox, each part in its own <g id="…">, the names kept.',
    `${MOTION} To make a part move, add the animation element into that part: {"do":"add","svg":"<animateTransform …/>","into":"leaf"}.`,
  ].join('\n\n');
}

/** The illustrator's answer to a change: edit commands, or the whole picture drawn again; null when it is neither. */
export function readChange(said: string): { edits: unknown[] } | { svg: string } | null {
  const svg = /<svg[\s>][\s\S]*<\/svg>/i.exec(said)?.[0];
  const open = said.indexOf('[');
  const close = said.lastIndexOf(']');
  // (commands carry SVG in their strings: a list that reads as JSON is the answer, whatever SVG is inside it)
  if (open >= 0 && close > open && (!svg || open < said.indexOf(svg))) {
    try {
      const list: unknown = JSON.parse(said.slice(open, close + 1));
      if (Array.isArray(list) && list.length && list.every((e) => !!e && typeof e === 'object' && typeof (e as { do?: unknown }).do === 'string')) return { edits: list };
    } catch {
      /* not a list of commands: the whole picture, if there is one */
    }
  }
  return svg ? { svg } : null;
}
