// What happens when the AI fails (src/background): no connection, a busy or broken provider, an answer that cannot be
// read, one that breaks off, one that never comes, a picture that cannot be made, a failure after the design was saved.
// Every failure is played here (nothing is asked of a real provider). With one's own keys, so each provider is asked
// directly; the same through a Web Whimsy account is in failures-account.test.ts.
const mem: Record<string, any> = {};
let listener: any;
const PAGE = { host: 'b.com', path: '/p', url: 'https://b.com/p', title: 't', context: 'CTX-B' };
/** The page's side: gone (the tab was closed or went elsewhere) when set. */
let pageGone = false;
/** Where the tab is. */
let tabUrl = 'https://b.com/p';
const sentToPage: any[] = [];
(globalThis as any).chrome = {
  runtime: { id: 'me', onMessageExternal: { addListener() {} }, onConnect: { addListener() {} }, getManifest: () => ({ version: '0.2.0', externally_connectable: { matches: [] } }), onMessage: { addListener: (fn: any) => (listener = fn) }, onInstalled: { addListener() {} }, onStartup: { addListener() {} }, getURL: (p: string) => `chrome-extension://me/${p}`, getPlatformInfo: async () => ({ os: 'win' }), sendMessage: async () => undefined },
  windows: { onRemoved: { addListener() {} }, create: async () => ({ id: 1 }), remove: async () => {} },
  alarms: { onAlarm: { addListener() {} }, get: async () => undefined, create: async () => {} },
  sidePanel: { setPanelBehavior: async () => {} },
  storage: {
    local: {
      get: async (k: any) => (k === null ? { ...mem } : { [k]: mem[k] }),
      set: async (o: any) => void Object.assign(mem, JSON.parse(JSON.stringify(o))),
      remove: async (k: any) => {
        for (const key of Array.isArray(k) ? k : [k]) delete mem[key];
      },
    },
    session: { get: async () => ({}), set: async () => undefined, remove: async () => undefined },
  },
  tabs: {
    sendMessage: async (_id: number, m: any) => {
      sentToPage.push(m);
      if (pageGone) throw new Error('Could not establish connection. Receiving end does not exist.');
      if (m?.type === 'ww:picture') return { ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle id="dot" r="4"/></svg>', w: 10, h: 10, text: 'viewBox 0 0 10 10\ndot (circle)', done: 1, problems: [] };
      if (m?.type === 'ww:getState') return { ...PAGE, applied: true, versions: Object.fromEntries(Object.values(mem).flatMap((v: any) => (Array.isArray(v) ? v : [])).filter((d: any) => d?.id && d.updatedAt).map((d: any) => [d.id, d.updatedAt])) };
      return m?.type === 'ww:targets' ? {} : PAGE;
    },
    get: async () => ({ id: 1, windowId: 1, active: true, url: tabUrl }),
    create: async () => undefined,
  },
};

type Play = (url: string, init: any, n: number) => Response | Promise<Response> | undefined;
/** What the provider does: undefined from `play` means "answer as a working provider would". */
let play: Play = () => undefined;
const asked: { url: string; body: any }[] = [];
let testing = false;
const sse = (events: object[], opts: { breakAfter?: number; garbage?: boolean } = {}) =>
  new Response(
    new ReadableStream({
      start(c) {
        const enc = new TextEncoder();
        events.forEach((e, i) => {
          if (opts.breakAfter === undefined || i < opts.breakAfter) c.enqueue(enc.encode(`event: x\ndata: ${opts.garbage && i === 1 ? '{"type": "content_block_delta", oops' : JSON.stringify(e)}\n\n`));
        });
        if (opts.breakAfter !== undefined) c.error(new TypeError('network error'));
        else c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
/** A design, streamed as Claude streams one. */
const designStream = (opts?: { breakAfter?: number; garbage?: boolean }) =>
  sse(
    [
      { type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu_1', name: 'submit_design', input: {} } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify({ name: 'N', reply: 'R', css: 'a{color:red}' }) } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } },
      { type: 'message_stop' },
    ],
    opts,
  );
const use = (name: string, input: any) => Response.json({ content: [{ type: 'tool_use', id: `tu_${Math.random()}`, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } });
const done = () => Response.json({ content: [{ type: 'text', text: '' }], stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } });
(globalThis as any).fetch = async (u: string, init: any) => {
  const body = init?.body ? JSON.parse(init.body) : {};
  asked.push({ url: u, body });
  if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const played = await play(u, init, asked.length);
  if (played) return played;
  if (u.includes('/images/generations')) return Response.json({ data: [{ b64_json: 'QUJD'.repeat(12) }], usage: { input_tokens: 60, output_tokens: 1584, total_tokens: 1644 } });
  if (u.includes('generativelanguage')) return Response.json({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'submit_design', args: { name: 'N', reply: 'R', css: 'a{color:red}' } } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5 } });
  if (u.includes('openai.com') && !body.tools) return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle id="dot" r="4"/></svg>' }] }], usage: { input_tokens: 5, output_tokens: 5 } });
  if (u.includes('openai.com')) return Response.json({ status: 'completed', output: [{ type: 'function_call', call_id: 'c1', name: 'submit_design', arguments: JSON.stringify({ name: 'N', reply: 'R', css: 'a{color:red}' }) }], usage: { input_tokens: 5, output_tokens: 5 } });
  const last = JSON.stringify(body.messages?.at?.(-1) ?? '');
  if (last.includes('Before you finish: test your work')) return (testing = true), use('check', {});
  if (testing && last.includes('tool_result')) return (testing = false), done();
  if (last.includes('Saved and applied: the page shows it now')) return done();
  return use('submit_design', { name: 'N', reply: 'R', css: 'a{color:red}' });
};

const send = (msg: any) => new Promise<any>((res) => listener(msg, { id: 'me' }, res));
const sites = () => Object.entries(mem).filter(([k]) => k.startsWith('site:')).flatMap(([, v]) => v as any[]);
const convos = () => Object.entries(mem).filter(([k]) => k.startsWith('convo:')).map(([, v]) => v as any);
let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 700));
};
/** Nothing a person should be shown: a status code, a provider's raw error, code words, a key, a stack. */
const RAW = /\b[45]\d\d\b|API error|TypeError|SyntaxError|Unexpected token|JSON|Failed to fetch|fetch failed|undefined|null\b|\bat \w+ \(|sk-|stack|ECONN|free_cap|no_allowance|plus_only/;
const plain = (r: any): boolean => typeof r?.error === 'string' && r.error.length > 10 && !RAW.test(r.error);

(async () => {
  await import('../src/background/index');
  (await import('../src/background/versions')).settle.ms = 0;
  // (waits between tries are not waited out here)
  const providers = await import('../src/background/providers');
  providers.RETRY_WAITS_MS.splice(0, providers.RETRY_WAITS_MS.length, 1, 1);
  const { saveModelSettings } = await import('../src/shared/storage');
  const { writeKeys } = await import('../src/shared/secrets');
  await writeKeys({ apiKey: 'k', openaiKey: 'o', geminiKey: 'g' });
  setTimeout(() => (console.log('FAIL the test did not finish'), process.exit(1)), 240_000);
  let id = 0;
  const gen = (more: object = {}) => send({ type: 'ww:generate', tabId: 1, prompt: 'a forest', scope: 'site', level: 1, requestId: `f${id++}`, ...more });
  const state = () => JSON.stringify({ sites: sites().map((d) => [d.id, d.css, d.enabled, d.updatedAt]), convos: convos().map((c) => [c.id, c.messages.length]) });

  for (const model of ['claude-sonnet-5-5', 'gemini-helium', 'gpt-6.2-sol']) {
    const who = model.split('-')[0];
    await saveModelSettings({ apiKey: 'k', openaiKey: 'o', model });
    for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
    const fresh = state();

    // ---- before anything was made
    play = () => {
      throw new TypeError('Failed to fetch');
    };
    asked.length = 0;
    let r = await gen();
    console.log(`  [${who}] offline:`, r.error, `(${asked.length} requests)`);
    ok(`[${who}] no connection: said so in plain words, nothing saved`, !r.ok && plain(r) && /connection|internet|reach/i.test(r.error) && state() === fresh, r);

    for (const status of [429, 500, 503, 529]) {
      play = () => Response.json({ error: { message: `upstream says ${status}` } }, { status });
      asked.length = 0;
      r = await gen();
      console.log(`  [${who}] ${status}:`, r.error, `(${asked.length} requests)`);
      ok(`[${who}] the provider answers ${status}: tried again a few times, then said in plain words, nothing saved`, !r.ok && plain(r) && asked.length >= 2 && asked.length <= 4 && state() === fresh, [r, asked.length]);
    }
    play = (_u, _i, n) => (n === 1 ? Response.json({ error: { message: 'overloaded' } }, { status: 529 }) : undefined);
    asked.length = 0;
    r = await gen();
    ok(`[${who}] busy once, then fine: the design is made (no second design, no error shown)`, r.ok && sites().length === 1 && convos().length === 1, [r.error, sites().length]);
    for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];

    play = () => new Response('<html>502 Bad Gateway</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    asked.length = 0;
    r = await gen();
    console.log(`  [${who}] not JSON:`, r.error);
    ok(`[${who}] an answer that cannot be read: said in plain words, nothing saved`, !r.ok && plain(r) && state() === fresh, r);

    play = () => Response.json({});
    r = await gen();
    console.log(`  [${who}] empty answer:`, r.error);
    ok(`[${who}] an answer with nothing in it: said in plain words, nothing saved`, !r.ok && plain(r) && state() === fresh, r);

    play = () => Response.json({ error: { message: 'invalid x-api-key sk-ant-SECRETSECRET' } }, { status: 401 });
    r = await gen();
    console.log(`  [${who}] key refused:`, r.error);
    ok(`[${who}] a refused key: said so, and the key is never shown`, !r.ok && !/SECRET|sk-ant/.test(r.error) && /key/i.test(r.error) && state() === fresh, r);

    // ---- a design exists; a change to it fails
    play = () => undefined;
    const made = await gen();
    ok(`[${who}] (a design is made)`, made.ok && sites().length === 1, made.error);
    const before = state();
    const follow = (more: object = {}) => gen({ prompt: 'make links green', conversationId: made.conversation?.id, ...more });
    play = () => {
      throw new TypeError('Failed to fetch');
    };
    r = await follow();
    ok(`[${who}] a change fails for want of a connection: the design and the chat are exactly as they were`, !r.ok && plain(r) && state() === before, [r, state(), before]);
    play = () => Response.json({ error: { message: 'boom' } }, { status: 500 });
    r = await follow();
    ok(`[${who}] a change fails at the provider: the same`, !r.ok && plain(r) && state() === before, r);
    play = () => undefined;
    r = await follow();
    ok(`[${who}] asked again when it works: made once (one more exchange in the chat, still one design)`, r.ok && sites().length === 1 && convos().length === 1 && convos()[0].messages.filter((m: any) => m.role === 'user').length === 2, [r.error, convos()[0]?.messages.length]);

    ok(`[${who}] through all of that, no other designer was ever asked than the one chosen`, asked.filter((x) => x.body.tools || x.body.body?.tools).every((x) => (who === 'claude' ? x.url.includes('anthropic.com') && x.body.model === model : who === 'gemini' ? x.url.includes(`/${model}:`) : x.url.includes('openai.com') && x.body.model === model)), [...new Set(asked.map((x) => x.url.slice(0, 60)))]);

    // ---- the page is gone while it works (the tab was closed or went elsewhere)
    const kept = state();
    pageGone = true;
    r = await follow({ prompt: 'make it blue' });
    pageGone = false;
    console.log(`  [${who}] page gone:`, r.ok, r.error);
    ok(`[${who}] the page is gone: an error in plain words or a finished turn, never a hang, and the design is not lost`, (r.ok || plain(r)) && sites().length === 1 && (r.ok || state() === kept), r);
  }

  // ---- Claude's stream
  await saveModelSettings({ apiKey: 'k', openaiKey: 'o', model: 'claude-sonnet-5-5' });
  for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
  const fresh = state();
  play = (u) => (u.includes('anthropic.com') ? designStream({ breakAfter: 3 }) : undefined);
  asked.length = 0;
  let r = await gen();
  console.log('  [stream] cut off:', r.error, `(${asked.length} requests)`);
  ok('the answer breaks off part way: said in plain words, and nothing of the half-written design is saved', !r.ok && plain(r) && /connection|lost|broke|interrupt/i.test(r.error) && state() === fresh, r);
  play = (u) => (u.includes('anthropic.com') ? designStream({ garbage: true }) : undefined);
  r = await gen();
  console.log('  [stream] garbage:', r.error);
  ok('a stream that cannot be read: said in plain words, nothing saved', !r.ok && plain(r) && state() === fresh, r);
  play = (u) => (u.includes('anthropic.com') ? sse([{ type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 1 } } }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]) : undefined);
  r = await gen();
  console.log('  [stream] error event:', r.error);
  ok('the provider reports a fault in the middle of its answer: said in plain words, nothing saved', !r.ok && plain(r) && state() === fresh, r);

  // ---- an answer that never comes
  const net = await import('../src/background/net');
  const hang = (init: any) => new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal.reason ?? new DOMException('Aborted', 'AbortError'))));
  net.TIMEOUTS.headMs = 60;
  net.TIMEOUTS.idleMs = 60;
  for (const model of ['claude-sonnet-5-5', 'gemini-helium', 'gpt-6.2-sol']) {
    await saveModelSettings({ apiKey: 'k', openaiKey: 'o', model });
    play = (_u, init) => hang(init);
    const t0 = Date.now();
    r = await gen();
    ok(`[${model.split('-')[0]}] no answer ever comes: given up on, said in plain words, nothing saved`, !r.ok && !r.cancelled && plain(r) && /too long/i.test(r.error) && Date.now() - t0 < 5000 && state() === fresh, [r, Date.now() - t0]);
  }
  await saveModelSettings({ apiKey: 'k', openaiKey: 'o', model: 'claude-sonnet-5-5' });
  // an answer that starts and then says nothing more
  play = (u) =>
    u.includes('anthropic.com')
      ? new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(`event: x\ndata: ${JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 1 } } })}\n\n`)) }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
      : undefined;
  r = await gen();
  ok('an answer that starts and then stops coming: given up on, said in plain words, nothing saved', !r.ok && plain(r) && /too long/i.test(r.error) && state() === fresh, r);
  play = () => undefined;
  r = await gen();
  ok('...and the next request works: nothing was left stuck', r.ok && sites().length === 1, r.error);
  net.TIMEOUTS.headMs = 240_000;
  net.TIMEOUTS.idleMs = 120_000;

  // ---- stopped by the person while it waits
  const before = state();
  play = (_u, init) => hang(init);
  const waiting = send({ type: 'ww:generate', tabId: 1, prompt: 'make links green', conversationId: r.conversation.id, requestId: 'stop-me' });
  await new Promise((done2) => setTimeout(done2, 30));
  await send({ type: 'ww:cancel', requestId: 'stop-me' });
  const stopped = await waiting;
  ok('stopped while it waits for an answer: it stops at once, says so, and nothing is changed', !stopped.ok && stopped.cancelled === true && stopped.error === 'Stopped.' && state() === before, stopped);

  // ---- a failure after the design was saved (while it was being checked)
  for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
  play = (u, init) => (u.includes('anthropic.com') && JSON.stringify(JSON.parse(init.body).messages.at(-1)).includes('Saved and applied: the page shows it now') ? Promise.reject(new TypeError('Failed to fetch')) : undefined);
  r = await gen();
  const kept = convos()[0]?.messages.at(-1)?.text ?? '';
  console.log('  [after save] the reply:', JSON.stringify(kept));
  ok('the connection goes after the design was saved: the design stays, and the reply says it is saved and why the checking stopped', r.ok && sites().length === 1 && sites()[0].css.includes('color:red') && /saved and applied, but I couldn’t finish checking it/.test(kept) && /internet connection/.test(kept) && !RAW.test(kept), [r.error, kept]);
  ok('...and it is not said that nothing was changed', !/Nothing was changed/.test(kept));

  // ---- the tab goes to another site while the AI works
  for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
  play = (u, init) => {
    // (the design is written and saved; then, before the AI looks at the page, the tab is somewhere else)
    if (u.includes('anthropic.com') && JSON.stringify(JSON.parse(init.body).messages.at(-1)).includes('Before you finish: test your work')) tabUrl = 'https://other.example/x';
    return undefined;
  };
  sentToPage.length = 0;
  r = await gen();
  tabUrl = 'https://b.com/p';
  const leftReply = convos()[0]?.messages.at(-1)?.text ?? '';
  console.log('  [left the site] the reply:', JSON.stringify(leftReply));
  ok('the tab goes to another site while the AI checks its design: it stops there (it never looks at, or works on, the other site), the design is kept, and the reply says so', r.ok && sites().length === 1 && sites()[0].host === 'b.com' && /saved and applied, but I couldn’t finish checking it\. This tab went to another page/.test(leftReply) && !sentToPage.some((m) => m?.type === 'ww:look' && m.name === 'check'), [r.error, leftReply, sentToPage.map((m) => m?.type + ':' + (m?.name ?? ''))]);
  ok('what is shown of a design while it is written says which site it is for', sentToPage.filter((m) => m?.type === 'ww:live' && m.css).every((m) => m.host === 'b.com'), sentToPage.filter((m) => m?.type === 'ww:live'));

  // ---- pictures that cannot be made
  for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
  const withPicture = (u: string, init: any) => {
    const b = JSON.parse(init.body);
    if (!u.includes('anthropic.com') || !b.tools || b.messages.length > 1) return undefined;
    return Response.json({ content: [{ type: 'text', text: '<picture name="hero" w="600" h="200">a forest at dawn</picture>\n<css>header{background:url("ww-picture:hero")} a{color:red}</css>' }, { type: 'tool_use', id: 'tu_p', name: 'submit_design', input: { name: 'N', reply: 'R' } }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } });
  };
  play = (u, init) => (u.includes('openai.com') && !JSON.parse(init.body).tools ? Response.json({ error: { message: 'server exploded sk-proj-SECRETSECRET' } }, { status: 500 }) : withPicture(u, init));
  r = await gen();
  const text = JSON.stringify(convos()[0]?.messages ?? []);
  ok('the illustrator fails: the design is still made, without the picture, and nothing raw is shown', r.ok && sites().length === 1 && sites()[0].css.includes('color:red') && !sites()[0].css.includes('ww-picture:') && !/SECRET|sk-proj|exploded|API error/.test(text + (r.error ?? '')), [r.error, sites()[0]?.css, text.slice(0, 300)]);

  // ---- answers that make no sense
  for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
  const none = state();
  const nonsense: [string, () => Response][] = [
    ['a tool that does not exist', () => use('frobnicate', { x: 1 })],
    ['a design whose CSS is a number', () => use('submit_design', { name: 'N', reply: 'R', css: 42 })],
    ['a design with nothing in it', () => use('submit_design', {})],
    ['content that is not a list', () => Response.json({ content: 'hello', stop_reason: 'end_turn', usage: {} })],
    ['an answer cut off at its length limit', () => Response.json({ content: [{ type: 'text', text: 'I was going to' }], stop_reason: 'max_tokens', usage: { input_tokens: 1, output_tokens: 1 } })],
  ];
  for (const [what, answerWith] of nonsense) {
    let n = 0;
    play = (u) => (u.includes('anthropic.com') && n++ < 6 ? answerWith() : undefined);
    asked.length = 0;
    const got = await Promise.race([gen(), new Promise<any>((res) => setTimeout(() => res({ ok: false, error: 'HUNG' }), 20_000))]);
    console.log(`  [nonsense] ${what}:`, got.ok, got.error, `(${asked.length} requests)`);
    // (words with no design in them are an answer: shown in the chat, with no design switched on)
    const onlyWords = got.ok && sites().every((d) => d.css === '' && d.enabled === false) && convos()[0]?.messages.at(-1)?.text === 'R';
    ok(`${what}: it ends in plain words (or as an answer with no design), nothing that is not a design is applied, and it is never called done`, got.error !== 'HUNG' && (onlyWords || (!got.ok && plain(got) && state() === none)) && asked.length < 40, [got.ok, got.error, asked.length, sites()]);
    for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
  }
  play = () => use('submit_design', { name: 'N', reply: 'R', css: 'a{color:red} </style><script>alert(1)</script> b{background:url(javascript:alert(1))} @import "https://evil.example/x.css"; c{color:blue' });
  r = await gen();
  ok('a design with things in it that are not allowed: they are taken out before anything is saved', r.ok && sites().length === 1 && !/script|javascript:|@import|evil\.example/i.test(sites()[0].css) && sites()[0].css.includes('color:red'), sites()[0]?.css);
  play = () => undefined;

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
