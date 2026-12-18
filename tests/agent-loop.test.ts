// Claude's tool loop ends when it goes round in circles (no step cap), and every tool call it makes gets an answer.
import { runAgent, startRun, type ToolCall } from '../src/background/agent';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

/** Claude's replies, one per step: each a list of tool calls (name and input). */
let replies: [string, Record<string, unknown>][][] = [];
let steps = 0;
const sentResults: string[][] = [];
(globalThis as unknown as { fetch: unknown }).fetch = async (_url: string, init: { body: string }) => {
  const body = JSON.parse(init.body);
  const last = body.messages[body.messages.length - 1];
  sentResults.push(Array.isArray(last.content) ? last.content.filter((b: { type: string }) => b.type === 'tool_result').map((b: { tool_use_id: string }) => b.tool_use_id) : []);
  const calls = replies[steps++] ?? [];
  const content = calls.map(([name, input], i) => ({ type: 'tool_use', id: `s${steps}c${i}`, name, input }));
  return new Response(JSON.stringify({ content, stop_reason: calls.length ? 'tool_use' : 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }));
};
const setup = { apiKey: 'k', model: 'claude-opus-5-5', system: 's', tools: [] };
const answer = async (c: ToolCall) => ({ id: c.id, text: 'seen' });
const submitted: string[] = [];
const onSubmit = async (c: ToolCall) => (submitted.push(String(c.input.css)), { id: c.id, text: 'saved' });

(async () => {
  // A, B, A: the third is a design already submitted
  replies = [[['submit_design', { css: 'A' }]], [['submit_design', { css: 'B' }]], [['submit_design', { css: 'A' }]], [['submit_design', { css: 'C' }]]];
  steps = 0;
  const run = startRun([{ type: 'text', text: 'hi' }]);
  await runAgent(setup, run, 'submit_design', answer, onSubmit);
  ok('submitting an earlier design again ends the run (A, B, A)', steps === 3 && submitted.join() === 'A,B', { steps, submitted });
  ok('…and that last submission still has its answer', run.pending.some((p) => p.id === 's3c0'), run.pending);

  // hovering back and forth between the same two things, looking each time: ends
  replies = [
    [['interact', { what: 'x' }], ['screenshot', {}]],
    [['interact', { what: 'y' }], ['screenshot', {}]],
    [['interact', { what: 'x' }], ['screenshot', {}]],
    [['interact', { what: 'y' }], ['screenshot', {}]],
    [['interact', { what: 'x' }], ['screenshot', {}]],
  ];
  steps = 0;
  await runAgent(setup, startRun([{ type: 'text', text: 'hi' }]), 'submit_design', answer, onSubmit);
  ok('trying the same things over and over ends the run', steps === 4, steps);

  // two submissions in one reply: the second is answered too (an unanswered call is an API error)
  replies = [[['submit_design', { css: 'D' }], ['submit_design', { css: 'E' }]], []];
  steps = 0;
  sentResults.length = 0;
  submitted.length = 0;
  await runAgent(setup, startRun([{ type: 'text', text: 'hi' }]), 'submit_design', answer, onSubmit);
  ok('two submissions in one reply: the first is used, both get an answer', submitted.join() === 'D' && sentResults[1]?.sort().join() === 's1c0,s1c1', { submitted, sentResults });

  // a fix Claude calls its last, saved with nothing wrong: the turn ends there, with no request to say so
  replies = [[['submit_design', { css: 'F', last: true }]], [['screenshot', {}]]];
  steps = 0;
  const ended = startRun([{ type: 'text', text: 'hi' }]);
  await runAgent(setup, ended, 'submit_design', answer, async (c) => ({ id: c.id, text: 'saved', end: true }));
  ok('a submission answered as the end of the turn ends the run at once', steps === 1 && ended.pending.some((p) => p.id === 's1c0'), { steps });

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
