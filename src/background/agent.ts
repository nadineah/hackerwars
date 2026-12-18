import type { Usage } from '../shared/types';
import { HAND_OVER, handOver } from '../shared/router';
import { toolResults } from './agentTools';
import { sendAnthropicTurn, type ToolDef } from './providers';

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
  tools: ToolDef[];
  signal?: AbortSignal;
  onUsage?: (u: Usage, model: string) => void;
  /** Claude's own few words about what it is doing (every tool call carries them), the tokens so far, and that use (for its cost). */
  progress?: (doing: string, tokens: number, usage?: Usage, model?: string) => void;
}

const total = (u: Usage) => u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0) + u.outputTokens;
const add = (a: Usage, b: Usage): Usage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: (a.cacheReadTokens ?? 0) + (b.cacheReadTokens ?? 0),
  cacheWriteTokens: (a.cacheWriteTokens ?? 0) + (b.cacheWriteTokens ?? 0),
});

export const startRun = (first: unknown[]): AgentRun => ({ messages: [{ role: 'user', content: first }], pending: [], usage: { inputTokens: 0, outputTokens: 0 } });

/** One model call: the answers Claude was waiting for go first. Returns its tool calls, or its last words. */
async function step(s: AgentSetup, run: AgentRun): Promise<{ calls: ToolCall[]; text: string }> {
  if (run.pending.length) {
    run.messages.push({ role: 'user', content: toolResults(run.pending, total(run.usage)) });
    run.pending = [];
  }
  // its own words as soon as it writes them (a whole design takes a while to write); meanwhile, what it is at
  s.progress?.(run.messages.length > 1 ? 'Thinking about what it saw' : 'Reading the page', total(run.usage), run.usage, s.model);
  const res = await sendAnthropicTurn({ apiKey: s.apiKey, model: s.model, system: s.system, tools: s.tools, messages: run.messages, signal: s.signal, ...(s.progress ? { onDoing: (w: string) => s.progress?.(w.slice(0, 60), total(run.usage), run.usage, s.model) } : {}) });
  s.onUsage?.(res.usage, s.model);
  run.usage = add(run.usage, res.usage);
  if (res.stop === 'max_tokens') throw new Error('The answer was too long and got cut off. Try a smaller request.');
  if (res.stop === 'refusal') throw new Error('Web Whimsy declined this request.');
  run.messages.push({ role: 'assistant', content: res.content });
  const blocks = res.content as { type: string; id?: string; name?: string; input?: unknown; text?: string }[];
  const calls = blocks.filter((b) => b.type === 'tool_use' && b.id && b.name).map((b) => ({ id: b.id!, name: b.name!, input: b.input && typeof b.input === 'object' ? (b.input as Record<string, unknown>) : {} }));
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(' ').replace(/\s+/g, ' ').trim();
  return { calls, text };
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
  for (;;) {
    if (s.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { calls, text } = await step(s, run);
    if (!calls.length) return { text };
    const said = calls.map((c) => (typeof c.input.doing === 'string' ? c.input.doing : '')).find(Boolean);
    s.progress?.(said ? said.slice(0, 60) : 'Working', total(run.usage), run.usage, s.model);
    let submitted: ToolCall | undefined;
    let fresh = 0;
    for (const c of calls) {
      if (c.name === submit) {
        // every tool call needs an answer: a second submission in the same reply is turned down
        if (submitted) run.pending.push({ id: c.id, text: 'Only one submission per reply: this one was not used.', error: true });
        else submitted = c;
        continue;
      }
      if (c.name === HAND_OVER.name) {
        const { model, text: told } = handOver(s.model);
        if (model !== s.model) fresh++;
        s.model = model;
        run.pending.push({ id: c.id, text: told });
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
