import type { Usage } from '../shared/types';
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
  error?: boolean;
}

/** A conversation with Claude in progress: its messages, the answers it is waiting for, and what it has used. */
export interface AgentRun {
  messages: unknown[];
  pending: ToolAnswer[];
  usage: Usage;
}

export interface AgentSetup {
  apiKey: string;
  model: string;
  system: string;
  tools: ToolDef[];
  signal?: AbortSignal;
  onUsage?: (u: Usage) => void;
  /** Claude's own few words about what it is doing (every tool call carries them), and the tokens so far. */
  progress?: (doing: string, tokens: number) => void;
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
  s.progress?.(run.messages.length > 1 ? 'Thinking about what it saw' : 'Reading the page', total(run.usage));
  const res = await sendAnthropicTurn({ apiKey: s.apiKey, model: s.model, system: s.system, tools: s.tools, messages: run.messages, signal: s.signal, ...(s.progress ? { onDoing: (w: string) => s.progress?.(w.slice(0, 60), total(run.usage)) } : {}) });
  s.onUsage?.(res.usage);
  run.usage = add(run.usage, res.usage);
  if (res.stop === 'max_tokens') throw new Error('The answer was too long and got cut off. Try a smaller request.');
  if (res.stop === 'refusal') throw new Error('Whimsy Web declined this request.');
  run.messages.push({ role: 'assistant', content: res.content });
  const blocks = res.content as { type: string; id?: string; name?: string; input?: unknown; text?: string }[];
  const calls = blocks.filter((b) => b.type === 'tool_use' && b.id && b.name).map((b) => ({ id: b.id!, name: b.name!, input: b.input && typeof b.input === 'object' ? (b.input as Record<string, unknown>) : {} }));
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(' ').replace(/\s+/g, ' ').trim();
  return { calls, text };
}

/**
 * Runs Claude until it submits (`submit`, the tool that changes the design) or ends with words. Every other call is
 * answered by `answer`; the same look asked again before anything changed is answered without asking (twice in a row
 * ends the loop). With `onSubmit`, a submission is answered too and the loop goes on; without it, the loop returns it
 * (its answer is added to run.pending by the caller).
 */
export async function runAgent(s: AgentSetup, run: AgentRun, submit: string, answer: (c: ToolCall) => Promise<ToolAnswer>, onSubmit?: (c: ToolCall) => Promise<ToolAnswer>): Promise<{ submitted?: ToolCall; text: string }> {
  const seen = new Set<string>();
  let repeats = 0;
  /** The last submission: the same one again means Claude is stuck, and ends the loop. */
  let lastSubmit = '';
  for (;;) {
    if (s.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { calls, text } = await step(s, run);
    if (!calls.length) return { text };
    const said = calls.map((c) => (typeof c.input.doing === 'string' ? c.input.doing : '')).find(Boolean);
    s.progress?.(said ? said.slice(0, 60) : 'Working', total(run.usage));
    let submitted: ToolCall | undefined;
    let fresh = 0;
    for (const c of calls) {
      if (c.name === submit) {
        submitted = c;
        continue;
      }
      const key = `${c.name}|${JSON.stringify({ ...c.input, doing: undefined })}`;
      // trying the page (hover, focus, scroll, leave) changes what it shows: what was seen before is not current
      if (c.name === 'interact' || c.name === 'behavior') seen.clear(); // a behaviour saved changes the page too
      else if (seen.has(key)) {
        run.pending.push({ id: c.id, text: 'You looked at exactly this already, and nothing has changed since.' });
        continue;
      }
      seen.add(key);
      fresh++;
      try {
        run.pending.push(await answer(c));
      } catch (e) {
        run.pending.push({ id: c.id, text: `It could not be done: ${e instanceof Error ? e.message : String(e)}`, error: true });
      }
    }
    if (submitted) {
      if (!onSubmit) return { submitted, text };
      const key = JSON.stringify({ ...submitted.input, doing: undefined, reply: undefined });
      if (key === lastSubmit) return { text };
      lastSubmit = key;
      run.pending.push(await onSubmit(submitted));
      seen.clear(); // the page changed: looking again is new
      repeats = 0;
      continue;
    }
    repeats = fresh ? 0 : repeats + 1;
    if (repeats >= 2) return { text };
  }
}
