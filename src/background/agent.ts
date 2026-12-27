import type { Usage } from '../shared/types';
import { toolResults } from './agentTools';
import { AiFailure } from '../shared/failure';
import { costlyLoops } from '../shared/validate';
import { sendAnthropicTurn, type ToolDef } from './providers';
import { cssWritten, picturesWritten, wholeRules, withoutCss, workingOn, type NamedPicture } from './liveCss';

/**
 * Claude's tool loop (docs/spec-claude-agent.md), for the chat: Claude looks, tries and paints with its tools as much
 * as it needs, submits a design, and may check and refine it. The caller answers each tool call (the page, the image
 * model, saving a design). Claude's own blocks go back exactly as they came; each step is a cache breakpoint, and
 * Claude is told the tokens the request has used so far.
 */

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}
export interface ToolAnswer {
  id: string;
  text: string;
  /** A screenshot or a picture (base64 JPEG). */
  image?: string;
  /** More pictures with it (base64 JPEGs), in order. */
  images?: string[];
  error?: boolean;
  /** A picture changed by the picture tool: the old token and the new (put in place in the saved design, if it is there). */
  swap?: { from: string; to: string };
  /** The answer to a submission that ends the turn (Claude said it was its last change, and the page's checks agree). */
  end?: boolean;
}

/** A conversation with Claude in progress: its messages, the answers it is waiting for, and what it has used. */
export interface AgentRun {
  messages: unknown[];
  pending: ToolAnswer[];
  usage: Usage;
}

export interface AgentSetup {
  apiKey: string;
  /** The model now (a hand-over changes it). */
  model: string;
  system: string;
  /** What differs by request, sent after `system` (which is the same for every request, so it stays cached). */
  settings?: string;
  tools: ToolDef[];
  signal?: AbortSignal;
  onUsage?: (u: Usage, model: string) => void;
  /** Claude's own few words about what it is doing (every tool call carries them), the tokens so far, and that use (for its cost). */
  progress?: (doing: string, tokens: number, usage?: Usage, model?: string) => void;
  /** How hard the model thinks on each request of this run (Settings, by intensity level); unset: the model's usual. */
  effort?: 'low' | 'medium' | 'high';
  /** The intensity level this turn's requests are for (said to our server: the fuller ones come with paying). */
  level?: number;
  /** A picture the design names in its text (liveCss.ts picturesWritten): told the moment its line is whole, so it is drawn meanwhile. */
  picture?: (p: NamedPicture) => void;
  /**
   * A design's CSS while it is being written in the reply's text (liveCss.ts): the rules that are whole so far, for the
   * page to show. With it, replies are streamed. `whole`: the reply is finished and this is all of it.
   */
  writing?: (css: string, whole?: boolean) => void;
  /**
   * A follow-up to a design the user has: given a submission's CSS and its change ("edit" or "redesign"), what to say
   * when it would give a container position, z-index, overflow, transform or the like ('' when nothing matters). Asked
   * once a run, before it is saved; a submission marked layout: true (the user asked for it) is not asked.
   */
  structural?: (css: string, change: string) => Promise<string>;
}

const total = (u: Usage) => u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0) + u.outputTokens;
const add = (a: Usage, b: Usage): Usage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: (a.cacheReadTokens ?? 0) + (b.cacheReadTokens ?? 0),
  cacheWriteTokens: (a.cacheWriteTokens ?? 0) + (b.cacheWriteTokens ?? 0),
});

export const startRun = (first: unknown[]): AgentRun => ({ messages: [{ role: 'user', content: first }], pending: [], usage: { inputTokens: 0, outputTokens: 0 } });

/**
 * One model call: the answers Claude was waiting for go first. Returns its tool calls, or its last words. A design's
 * CSS written as text (between <css> and </css>) becomes the css of its `submit` call, and is told to `writing` as it comes.
 */
async function step(s: AgentSetup, run: AgentRun, submit: string): Promise<{ calls: ToolCall[]; text: string; css: string; pictures: NamedPicture[] }> {
  if (run.pending.length) {
    run.messages.push({ role: 'user', content: toolResults(run.pending, total(run.usage)) });
    run.pending = [];
  }
  // its own words as soon as it writes them (a whole design takes a while to write); meanwhile, what it is at
  s.progress?.(run.messages.length > 1 ? 'Thinking about what it saw' : 'Reading the page', total(run.usage), run.usage, s.model);
  let written = '';
  let at = '';
  let named = 0;
  const tellPictures = (text: string): NamedPicture[] => {
    const all = picturesWritten(text);
    for (; named < all.length; named++) s.picture?.(all[named]);
    return all;
  };
  const onText = (piece: string): void => {
    written += piece;
    if (s.picture) tellPictures(written);
    const w = cssWritten(written);
    if (!w) return;
    // what it says it is styling now (its own comments in the CSS), for the chat: no words of its own are spent on it
    const now = workingOn(w.css);
    if (now && now !== at) s.progress?.((at = now).slice(0, 60), total(run.usage), run.usage, s.model);
    s.writing?.(wholeRules(w.css));
  };
  const res = await sendAnthropicTurn({ apiKey: s.apiKey, model: s.model, system: s.system, ...(s.settings ? { settings: s.settings } : {}), tools: s.tools, messages: run.messages, signal: s.signal, ...(s.effort ? { effort: s.effort } : {}), ...(s.level ? { level: s.level } : {}), ...(s.progress ? { onDoing: (w: string) => s.progress?.(w.slice(0, 60), total(run.usage), run.usage, s.model) } : {}), ...(s.writing ? { onText } : {}) });
  s.onUsage?.(res.usage, s.model);
  run.usage = add(run.usage, res.usage);
  if (res.stop === 'max_tokens') throw new Error('The answer was too long and got cut off. Try a smaller request.');
  if (res.stop === 'refusal') throw new Error('Web Whimsy declined this request.');
  run.messages.push({ role: 'assistant', content: res.content });
  const blocks = res.content as { type: string; id?: string; name?: string; input?: unknown; text?: string }[];
  const raw = blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n');
  const css = cssWritten(raw)?.css ?? '';
  const pictures = s.picture ? tellPictures(raw) : [];
  // (all of it now, at once: it stays on the page until the design is saved and shows itself)
  if (css) s.writing?.(css, true);
  const calls = blocks.filter((b) => b.type === 'tool_use' && b.id && b.name).map((b) => {
    const input = b.input && typeof b.input === 'object' ? (b.input as Record<string, unknown>) : {};
    // the CSS it wrote as text is this submission's CSS (a copy: what goes back to the model keeps it written once)
    // (unless the call brings more CSS itself: a line of brief put in its css field does not stand for a whole design)
    const own = typeof input.css === 'string' ? input.css.trim().length : 0;
    const withCss = b.name === submit && css && own < css.length ? { ...input, css } : input;
    // (and the pictures it named in its text are this submission's pictures)
    return { id: b.id!, name: b.name!, input: b.name === submit && pictures.length ? { ...withCss, pictures } : withCss };
  });
  const text = withoutCss(raw).replace(/\s+/g, ' ').trim();
  return { calls, text, css, pictures };
}

/**
 * CSS with a picture written into it: an SVG data: URL of some size (a dot or a chevron of a few hundred characters is
 * a pattern, not a picture). Pictures are named in <picture> lines or changed with the picture tool: one written out
 * from memory is a different picture from the one it was meant to change, and costs its whole length in output.
 */
export function writesPicture(css: string): boolean {
  return Array.from(css.matchAll(/url\(\s*["']?data:image\/svg\+xml[^)]*\)/gi)).some((m) => m[0].length >= 700);
}

/** CSS that recolours by laying a hue-rotate filter over something: for a picture, the picture itself is recoloured instead. */
export const hueShifts = (css: string): boolean => /filter\s*:[^;}]*hue-rotate\(/i.test(css);

/**
 * A submission that says things were done (its checklist) and brings nothing to do them with: no CSS, no operations,
 * no script (a script's text, or the name of one to take away: sent back for its CSS, the whole script was written
 * a second time).
 */
function claimsWithoutCss(input: Record<string, unknown>): boolean {
  const has = (v: unknown) => (typeof v === 'string' ? !!v.trim() : Array.isArray(v) && v.length > 0);
  if (has(input.css) || has(input.ops) || has(input.behaviors)) return false;
  if (has(input.script) || (input.script === '' && has(input.script_name))) return false;
  return Array.isArray(input.checklist) && input.checklist.some((x) => !!x && typeof x === 'object' && (x as { status?: unknown }).status === 'done');
}

/**
 * Runs Claude until it submits (`submit`, the tool that changes the design) or ends with words. Every other call is
 * answered by `answer`; the same look asked again before anything changed is answered without asking. Two steps in a
 * row with nothing new since the last submission (only calls already made, even with a hover or a scroll between)
 * end the loop. With `onSubmit`, a submission is answered too and the loop goes on, until Claude submits a design it
 * already submitted (it is going round in circles); without it, the loop returns it (its answer is added to
 * run.pending by the caller).
 */
export async function runAgent(s: AgentSetup, run: AgentRun, submit: string, answer: (c: ToolCall) => Promise<ToolAnswer>, onSubmit?: (c: ToolCall) => Promise<ToolAnswer>): Promise<{ submitted?: ToolCall; text: string }> {
  /** Looks whose answer is still current (a hover, a scroll or a behaviour changes the page: they start again). */
  const seen = new Set<string>();
  /** Every call since the last submission, whatever happened between: only one not in here is progress. */
  const made = new Set<string>();
  let repeats = 0;
  /** Every design submitted in this run: one of them again means Claude is going round in circles, and ends the loop. */
  const submissions = new Set<string>();
  /** It wrote a design's CSS and then did not submit it: asked once to. */
  let reminded = false;
  /** A submission that shifts colours with a filter was sent back already. */
  let shifted = false;
  /** A submission with a never-ending animation that redraws the page every frame was sent back already. */
  let looped = false;
  /** A submission with a picture written into its CSS was sent back already. */
  let inlined = false;
  /** CSS written in a reply that made no call: the submission asked for next uses it. */
  let owed: { css: string; pictures: NamedPicture[] } | null = null;
  /** It submitted what it calls a design with no CSS written at all: sent back once. */
  let unwritten = false;
  /** A follow-up that would change a container's layout was asked about already. */
  let structured = false;
  for (;;) {
    if (s.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { calls, text, css, pictures } = await step(s, run, submit);
    // (CSS written in a reply that does not submit it, alone or beside other calls: the submission that follows uses it)
    if (css && !calls.some((c) => c.name === submit)) owed = { css, pictures };
    if (!calls.length) {
      if (!css || reminded) return { text };
      reminded = true;
      run.messages.push({ role: 'user', content: [{ type: 'text', text: `You wrote the CSS but did not call ${submit}: call it now, with css left empty (what you wrote is used).` }] });
      continue;
    }
    const said = calls.map((c) => (typeof c.input.doing === 'string' ? c.input.doing : '')).find(Boolean);
    s.progress?.(said ? said.slice(0, 60) : 'Working', total(run.usage), run.usage, s.model);
    let submitted: ToolCall | undefined;
    let fresh = 0;
    for (const c of calls) {
      // (the call it was asked for, after CSS written without one: that CSS is this submission's)
      if (c.name === submit && owed && (typeof c.input.css === 'string' ? c.input.css.trim().length : 0) < owed.css.length) c.input = { ...c.input, css: owed.css, ...(owed.pictures.length ? { pictures: owed.pictures } : {}) };
      if (c.name === submit) owed = null;
      if (c.name === submit && s.writing && !inlined && writesPicture(typeof c.input.css === 'string' ? c.input.css : '')) {
        // once: a picture written into the CSS goes back, with how a picture is changed or made
        inlined = true;
        run.pending.push({ id: c.id, text: 'Not saved: this CSS has a picture written out in it (an SVG data: URL). Pictures are never written into the CSS. To change a picture the design already has, change THAT one with the picture tool (of: its token exactly as it stands in the design, a ww-asset-… token too; change: what to change): its token then stands for the changed picture. For a new picture, name it in a <picture> line before <css>. Then write the CSS again without the data: URL and submit.', error: true });
        fresh++;
        continue;
      }
      if (c.name === submit && s.writing && !shifted && hueShifts(typeof c.input.css === 'string' ? c.input.css : '')) {
        // once: a colour shifted by a filter goes back (kept the second time: it may be meant for something that is no picture)
        shifted = true;
        run.pending.push({ id: c.id, text: 'Not saved: this CSS shifts colours with a hue-rotate filter. If it is to recolour a picture, recolour the picture itself: picture tool, of: its token as it stands in the design, change: which parts take which colour (hex); the token then stands for the recoloured picture and no CSS is needed for it. A filter shifts outlines and shadows too and leaves the picture as it was. If the filter is meant for something that is not a picture, submit it again as it is.', error: true });
        fresh++;
        continue;
      }
      const loops = c.name === submit && !looped ? costlyLoops(typeof c.input.css === 'string' ? c.input.css : '') : [];
      if (loops.length) {
        // once: a never-ending animation of anything but transform and opacity makes the page redraw every frame (sluggish
        // even when nobody touches it), and would be stopped after a few runs on saving (validate.ts easeTheLoad). Told
        // here, it is made so it can keep running (owner, 2026-12-23: animations stopping, unsaid, was the symptom)
        looped = true;
        run.pending.push({ id: c.id, text: `Not saved: these never-ending animations change more than transform and opacity: ${loops.slice(0, 4).join(', ')}. That makes the page redraw every frame, so it turns sluggish, and they would be stopped after three runs. Make each with transform and opacity only, and it keeps running: a glow, by fading the opacity of a ::before or ::after that carries the shadow or the glow colour; a drift or a sway, by moving a layer with transform. Then submit again. If a loop must change another property, give it a few runs instead of infinite.`, error: true });
        fresh++;
        continue;
      }
      if (c.name === submit && s.structural && !structured && c.input.layout !== true && typeof c.input.css === 'string' && c.input.css.trim()) {
        // once: a follow-up that would move parts the user did not ask about (a container's position, stacking or
        // clipping) goes back before it is saved; marked as asked for, or sent again, it is saved
        const said = await s.structural(c.input.css, typeof c.input.change === 'string' ? c.input.change : 'edit').catch(() => '');
        if (said) {
          structured = true;
          run.pending.push({ id: c.id, text: said, error: true });
          fresh++;
          continue;
        }
      }
      if (c.name === submit && s.writing && !unwritten && claimsWithoutCss(c.input)) {
        unwritten = true;
        run.pending.push({ id: c.id, text: 'No CSS came with this, so nothing was saved: write the CSS as plain text between <css> and </css> first, then call it again in the same reply.', error: true });
        fresh++;
        continue;
      }
      if (c.name === submit) {
        // every tool call needs an answer: a second submission in the same reply is turned down
        if (submitted) run.pending.push({ id: c.id, text: 'Only one submission per reply: this one was not used.', error: true });
        else submitted = c;
        continue;
      }
      const key = `${c.name}|${JSON.stringify({ ...c.input, doing: undefined })}`;
      if (!made.has(key)) {
        made.add(key);
        fresh++;
      }
      // trying the page (hover, focus, scroll, leave) changes what it shows: what was seen before is not current
      if (c.name === 'interact' || c.name === 'behavior') seen.clear(); // a behaviour saved changes the page too
      else if (seen.has(key)) {
        run.pending.push({ id: c.id, text: 'You looked at exactly this already, and nothing has changed since.' });
        continue;
      }
      seen.add(key);
      try {
        run.pending.push(await answer(c));
      } catch (e) {
        // (the tab has left the site: nothing more can be looked at or done there, and the turn ends)
        if (e instanceof AiFailure && e.kind === 'page') throw e;
        run.pending.push({ id: c.id, text: `It could not be done: ${e instanceof Error ? e.message : String(e)}`, error: true });
      }
    }
    if (submitted) {
      if (!onSubmit) return { submitted, text };
      const key = JSON.stringify({ ...submitted.input, doing: undefined, reply: undefined });
      if (submissions.has(key)) {
        run.pending.push({ id: submitted.id, text: 'This design was already submitted: nothing changed.' });
        return { text };
      }
      submissions.add(key);
      const answered = await onSubmit(submitted);
      run.pending.push(answered);
      if (answered.end) return { text };
      seen.clear(); // the page changed: looking again is new
      made.clear();
      repeats = 0;
      continue;
    }
    repeats = fresh ? 0 : repeats + 1;
    if (repeats >= 2) return { text };
  }
}
