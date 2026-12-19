// A design shown while it is written (src/background/liveCss.ts): the CSS a reply writes as text, the rules of it that
// are whole so far, what it says it is working on; a streamed Gemini answer put back together; and the agent loop
// taking the CSS it wrote as the submission's CSS.
import { cssWritten, picturesWritten, wholeRules, withoutCss, workingOn } from '../src/background/liveCss';
import { declaredPictures } from '../src/background/anthropic';
import { readGeminiStream } from '../src/background/geminiTurn';
import { runAgent, startRun, writesPicture, type ToolCall } from '../src/background/agent';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

// ---- the text of a reply
ok('no CSS begun: nothing', cssWritten('I will start with the palette.') === null);
ok('CSS being written: what there is so far, not done', JSON.stringify(cssWritten('Here it is.\n<css>\nbody { color: red; }\nh1 { col')) === JSON.stringify({ css: 'body { color: red; }\nh1 { col', done: false }));
ok('a closing tag half written is not CSS', cssWritten('<css>\na{b:c}\n</cs')?.css.trim() === 'a{b:c}');
ok('CSS finished: all of it, done', JSON.stringify(cssWritten('<css>\na{b:c}\n</css>\nDone.')) === JSON.stringify({ css: 'a{b:c}', done: true }));
ok('the words of a reply without its CSS', withoutCss('Before.\n<css>\na{b:c}\n</css>\nAfter.') === 'Before.\nAfter.'.replace('\n', '\n') || withoutCss('Before.\n<css>\na{b:c}\n</css>\nAfter.').replace(/\s+/g, ' ') === 'Before. After.');

// ---- the rules that are whole
ok('a rule cut off in the middle is not shown', wholeRules('a { color: red; }\nb { color: bl') === 'a { color: red; }');
ok('a rule inside @media counts when its block is closed', wholeRules('@media (min-width: 1px) { a { color: red; } b { c') === '' && wholeRules('@media (min-width: 1px) { a { color: red; } }\nc{') === '@media (min-width: 1px) { a { color: red; } }');
ok('a brace inside a string or a comment is not a rule’s end', wholeRules('a::before { content: "}"; color: red; }\n/* } */ b { c') === 'a::before { content: "}"; color: red; }' && wholeRules('/* a } b */ c { d: e } f {') === '/* a } b */ c { d: e }');
ok('nothing whole yet: nothing', wholeRules('/* Brief: a forest */\nhtml, body { --x: 1') === '');

// ---- what it says it is working on
ok('its latest short comment is what it is styling', workingOn('/* Brief: forest, greens */\n:root{}\n/* Header */\nheader{}\n/* Video cards */\n.card{') === 'Video cards');
ok('its brief is not a step, nor a divider without words', workingOn('/* Brief: a forest in sage and cream with serif type */\n/* ===== */\nbody{}') === '');
ok('a comment not yet closed is not read', workingOn('/* Header */ header{} /* Video ca') === 'Header');

(async () => {
  // ---- a streamed Gemini answer: its text in pieces, its call whole, put back together
  const sse = (objects: unknown[]) => new Response(new ReadableStream({ start(c) { for (const o of objects) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(o)}\r\n\r\n`)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
  const heard: string[] = [];
  const whole = await readGeminiStream(sse([
    { candidates: [{ content: { parts: [{ text: '<css>\na{' }] } }], usageMetadata: { promptTokenCount: 10 } },
    { candidates: [{ content: { parts: [{ text: 'b:c}\n</css>' }] } }] },
    { candidates: [{ content: { parts: [{ functionCall: { name: 'submit_design', args: { name: 'X', reply: 'r' } }, thoughtSignature: 'sig' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 7 }, responseId: 'r1' },
  ]), (piece) => heard.push(piece));
  const parts = (whole.candidates as { content: { parts: Record<string, unknown>[] } }[])[0].content.parts;
  ok('its text is told piece by piece and joined into one part again', heard.join('|') === '<css>\na{|b:c}\n</css>' && parts.length === 2 && parts[0].text === '<css>\na{b:c}\n</css>', { heard, parts });
  ok('its call comes whole, with what Gemini put on it', (parts[1].functionCall as { name: string }).name === 'submit_design' && parts[1].thoughtSignature === 'sig');
  ok('the last usage and the answer’s id are kept', (whole.usageMetadata as { candidatesTokenCount: number }).candidatesTokenCount === 7 && whole.responseId === 'r1');
  let broke = '';
  await readGeminiStream(sse([{ candidates: [{ content: { parts: [{ text: 'half' }] } }] }]), () => undefined).catch((e: Error) => (broke = e.message));
  ok('a stream that ends before the answer is finished is an error', /closed before the answer was finished/.test(broke), broke);

  // ---- the agent loop: CSS written as text is the submission's CSS, and is shown while it comes
  const replies: unknown[][] = [];
  let step = 0;
  const bodies: any[] = [];
  (globalThis as unknown as { fetch: unknown }).fetch = async (_url: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    const content = replies[step++] ?? [];
    const events = [
      { type: 'message_start', message: { usage: { input_tokens: 1, output_tokens: 0 } } },
      ...content.flatMap((b: any, i: number) =>
        b.type === 'text'
          ? [{ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }, ...b.pieces.map((t: string) => ({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: t } })), { type: 'content_block_stop', index: i }]
          : [{ type: 'content_block_start', index: i, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }, { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }, { type: 'content_block_stop', index: i }],
      ),
      { type: 'message_delta', delta: { stop_reason: content.some((b: any) => b.type === 'tool_use') ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 1 } },
      { type: 'message_stop' },
    ];
    return new Response(new ReadableStream({ start(c) { for (const e of events) c.enqueue(new TextEncoder().encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
  };
  const shown: [string, boolean][] = [];
  const said: string[] = [];
  const setup = { apiKey: 'k', model: 'claude-haiku-5-5', system: 's', tools: [], writing: (css: string, whole?: boolean) => void shown.push([css, !!whole]), progress: (doing: string) => void said.push(doing) };
  const answer = async (c: ToolCall) => ({ id: c.id, text: 'seen' });

  replies.push([{ type: 'text', pieces: ['<css>\n/* Header */\nheader { color: red; }\n', '/* Cards */\n.card { col', 'or: blue; }\n</css>'] }, { type: 'tool_use', id: 't1', name: 'submit_design', input: { name: 'N', reply: 'r', css: '' } }]);
  const first = await runAgent(setup, startRun([{ type: 'text', text: 'hi' }]), 'submit_design', answer);
  ok('the CSS it wrote as text is the submission’s CSS', first.submitted?.input.css === '/* Header */\nheader { color: red; }\n/* Cards */\n.card { color: blue; }', first.submitted?.input);
  ok('while it came, only whole rules were shown; at the end, all of it', shown[0]?.[0] === '/* Header */\nheader { color: red; }' && shown[0][1] === false && shown.at(-1)?.[1] === true && /\.card \{ color: blue; \}$/.test(shown.at(-1)![0]), shown);
  ok('its comments were the chat’s words about what it is doing', said.includes('Header') && said.includes('Cards'), said);

  // it wrote the CSS and forgot the call: asked once, then the call uses what it wrote before? (it writes again or not: the reminder is what is tested)
  step = replies.length;
  replies.push([{ type: 'text', pieces: ['<css>\na { b: c; }\n</css>'] }]);
  replies.push([{ type: 'tool_use', id: 't2', name: 'submit_design', input: { name: 'N', reply: 'r', css: 'a { b: c; }' } }]);
  bodies.length = 0;
  const second = await runAgent(setup, startRun([{ type: 'text', text: 'hi' }]), 'submit_design', answer);
  ok('CSS written without the call: it is asked once to submit', bodies.length === 2 && /did not call submit_design/.test(JSON.stringify(bodies[1].messages.at(-1))) && second.submitted?.input.css === 'a { b: c; }', { n: bodies.length });

  // ---- a line put in the call's own css field does not replace the design written as text
  {
    const text = '<css>\n/* Header */\nheader { color: red; }\n.card { color: blue; }\n</css>';
    const real = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ content: [{ type: 'text', text }, { type: 'tool_use', id: 't1', name: 'submit_design', input: { name: 'X', css: '/* Brief: red */' } }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 })) as typeof fetch;
    const got = await runAgent({ apiKey: 'k', model: 'claude-haiku-5-5', system: 's', tools: [] }, startRun([{ type: 'text', text: 'go' }]), 'submit_design', async (c: ToolCall) => ({ id: c.id, text: '' }));
    globalThis.fetch = real;
    ok('a brief in the call’s css field does not replace the CSS written as text', got.submitted?.input.css === '/* Header */\nheader { color: red; }\n.card { color: blue; }', got.submitted?.input);
  }

  // ---- a picture written out in the CSS goes back once
  {
    const big = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E" + "%3Ccircle cx='50' cy='50' r='40' fill='%2387ceeb'/%3E".repeat(14) + "%3C/svg%3E\")";
    const real = globalThis.fetch;
    const sentBodies: any[] = [];
    let n = 0;
    globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
      sentBodies.push(JSON.parse(init.body));
      n++;
      const css = n === 1 ? `body::after { background: ${big}; }` : 'body::after { background-color: #87ceeb; }';
      return new Response(JSON.stringify({ content: [{ type: 'text', text: `<css>\n${css}\n</css>` }, { type: 'tool_use', id: `t${n}`, name: 'submit_design', input: { name: 'X' } }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const got = await runAgent({ apiKey: 'k', model: 'claude-haiku-5-5', system: 's', tools: [], writing: () => undefined }, startRun([{ type: 'text', text: 'go' }]), 'submit_design', async (c: ToolCall) => ({ id: c.id, text: '' }));
    globalThis.fetch = real;
    ok('a picture written out in the CSS is not saved: it goes back once, with how a picture is changed', sentBodies.length === 2 && /Pictures are never written into the CSS/.test(JSON.stringify(sentBodies[1].messages.at(-1))) && got.submitted?.input.css === 'body::after { background-color: #87ceeb; }', [sentBodies.length, got.submitted?.input]);
    ok('a small pattern (a dot, a chevron) is not a picture', !writesPicture("a{background:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Ccircle cx='4' cy='4' r='1'/%3E%3C/svg%3E\")}") && writesPicture(`a{background:${big}}`));
  }

  // ---- pictures the design names in its text, for the illustrator
  const reply = 'A sea look.\n<picture name="seabed" w="1200" h="180">A sandy seabed with coral, #f4a\n and seaweed</picture>\n<picture name="Fish">two small fish</picture>\n<picture name="half" w="10">not finished';
  const pics = picturesWritten(reply);
  ok('whole picture lines are read (name, size, what it shows); a half-written one is not yet', pics.length === 2 && pics[0].name === 'seabed' && pics[0].w === 1200 && pics[0].h === 180 && pics[0].describe === 'A sandy seabed with coral, #f4a and seaweed' && pics[1].name === 'fish' && pics[1].w === undefined, pics);
  ok('the words left for the person have neither the pictures nor the CSS', withoutCss('Done.\n<picture name="a">a cat</picture>\n<css>\na{b:c}\n</css>') === 'Done.');
  const asked: string[] = [];
  const draw = async (c: ToolCall) => {
    asked.push(String(c.input.describe));
    return { id: c.id, text: 'Drawn (800x200). Use it as url("ww-art-0123456789ab") in CSS. Its parts:\nfish, coral' };
  };
  const early = new Map([['seabed\nan early one', Promise.resolve({ id: 'e', text: 'Drawn. Use it as url("ww-art-aaaaaaaaaaaa") in CSS. Its parts:\nsand' })]]);
  const sub: Record<string, unknown> = {
    css: 'body::before { background: url("ww-picture:seabed") } .x { background-image: url("ww-picture:fish") } .y { background: url("ww-picture:nobody") }',
    ops: [{ op: 'insert', tag: 'div', svg: 'ww-picture:fish' }, { op: 'insert', tag: 'div', svg: 'ww-picture:nobody' }],
    pictures: [{ name: 'seabed', describe: 'an early one' }, { name: 'fish', describe: 'two fish' }, { name: 'unused', describe: 'never used' }],
  };
  const told = await declaredPictures(sub, draw, early);
  ok('a picture begun while the reply was written is not asked for again; one nothing uses is not drawn', asked.join() === 'two fish', asked);
  ok('each name in the CSS becomes its picture, and a name nothing drew shows nothing', sub.css === 'body::before { background: url("ww-art-aaaaaaaaaaaa") } .x { background-image: url("ww-art-0123456789ab") } .y { background: none }', sub.css);
  ok('the same in the operations (one with no picture is left out)', JSON.stringify(sub.ops) === '[{"op":"insert","tag":"div","svg":"ww-art-0123456789ab"}]' && sub.pictures === undefined, sub.ops);
  ok('the designer is told what was drawn, with its parts', /"fish" is ww-art-0123456789ab\. Its parts:/.test(told), told);
  // (a later submission of the same turn places a picture by its name, without naming it again)
  const later: Record<string, unknown> = { css: '', ops: [{ op: 'insert', tag: 'div', svg: 'ww-picture:Fish' }, { op: 'insert', tag: 'div', svg: 'ww-picture:ghost' }] };
  const toldLater = await declaredPictures(later, draw, early);
  ok('a name from earlier in the turn is still its picture, and is not drawn again', JSON.stringify(later.ops) === '[{"op":"insert","tag":"div","svg":"ww-art-0123456789ab"}]' && asked.join() === 'two fish', { ops: later.ops, asked });
  ok('a name nobody named is said so', /No picture is named "ghost"/.test(toldLater), toldLater);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
