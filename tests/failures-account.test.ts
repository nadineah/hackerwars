// What happens when the AI fails for someone signed in to a Web Whimsy account (every request goes through our server):
// which failures are asked again and which never are (a request that may have been paid for is never sent twice), what
// the person is told, and what is kept. Every failure is played; nothing is asked of a real server.
const mem: Record<string, any> = {};
let listener: any;
const PAGE = { host: 'b.com', path: '/p', url: 'https://b.com/p', title: 't', context: 'CTX-B' };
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
    sendMessage: async (_id: number, m: any) => (m?.type === 'ww:getState' ? { ...PAGE, applied: true, versions: Object.fromEntries(Object.values(mem).flatMap((v: any) => (Array.isArray(v) ? v : [])).filter((d: any) => d?.id && d.updatedAt).map((d: any) => [d.id, d.updatedAt])) } : m?.type === 'ww:targets' ? {} : PAGE),
    get: async () => ({ id: 1, windowId: 1, active: true, url: 'https://b.com/p' }),
    create: async () => undefined,
  },
};
(globalThis as any).__WW_ACCOUNT__ = { api: 'https://api.example', auth: 'https://', key: 'public' };

type Play = (path: string, body: any, n: number) => Response | Promise<Response> | undefined;
let play: Play = () => undefined;
/** The requests for AI that reached our server. */
const asked: { path: string; body: any }[] = [];
let testing = false;
const use = (name: string, input: any) => Response.json({ content: [{ type: 'tool_use', id: `tu_${Math.random()}`, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } });
const done = () => Response.json({ content: [{ type: 'text', text: '' }], stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } });
(globalThis as any).fetch = async (u: string, init: any) => {
  if (u.includes('securetoken')) return Response.json({ id_token: 'pass', refresh_token: 'r', expires_in: '3600' });
  if (u === 'https://api.example/account') return Response.json({ plan: 'plus', left: 5_000_000, used: 0, usedEver: 0, renews: 1, paying: true, admin: false, intro: 600_000, themesLeft: null, paused: null });
  if (!u.startsWith('https://api.example/ai/')) return Response.json({});
  const path = u.slice('https://api.example'.length);
  const body = JSON.parse(init.body);
  asked.push({ path, body });
  const played = await play(path, body, asked.length);
  if (played) return played;
  if (path === '/ai/gemini') return Response.json({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'submit_design', args: { name: 'N', reply: 'R', css: 'a{color:red}' } } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5 } });
  if (path === '/ai/openai') return Response.json({ status: 'completed', output: [{ type: 'function_call', call_id: 'c1', name: 'submit_design', arguments: JSON.stringify({ name: 'N', reply: 'R', css: 'a{color:red}' }) }], usage: { input_tokens: 5, output_tokens: 5 } });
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
const RAW = /\b[45]\d\d\b|API error|TypeError|SyntaxError|Unexpected token|JSON|Failed to fetch|undefined|sk-|SECRET|upstream|no_allowance|free_cap|ai_off|busy_today|too_many|"code"/;
const plain = (r: any): boolean => typeof r?.error === 'string' && r.error.length > 10 && !RAW.test(r.error);
const wipe = () => {
  for (const k of Object.keys(mem)) if (/^(site|convo):/.test(k)) delete mem[k];
};

(async () => {
  await import('../src/background/index');
  (await import('../src/background/versions')).settle.ms = 0;
  const net = await import('../src/background/net');
  net.RETRY_WAITS_MS.splice(0, net.RETRY_WAITS_MS.length, 1, 1);
  const { writeSignedIn } = await import('../src/shared/accountSecrets');
  const { saveModelSettings } = await import('../src/shared/storage');
  await writeSignedIn({ uid: 'u1', email: 'u1@example.com', refreshToken: 'r' });
  setTimeout(() => (console.log('FAIL the test did not finish'), process.exit(1)), 200_000);
  let id = 0;
  const gen = (more: object = {}) => send({ type: 'ww:generate', tabId: 1, prompt: 'a forest', scope: 'site', level: 1, requestId: `a${id++}`, ...more });
  const state = () => JSON.stringify({ sites: sites().map((d) => [d.id, d.css, d.enabled, d.updatedAt]), convos: convos().map((c) => [c.id, c.messages.length]) });

  // (no GPT model is offered as a designer since 2026-12-26: the designers go through these two routes)
  for (const [model, route] of [['claude-sonnet-5-5', '/ai/messages'], ['gemini-helium', '/ai/gemini']] as const) {
    const who = model.split('-')[0];
    await saveModelSettings({ apiKey: '', openaiKey: '', model });
    wipe();
    const fresh = state();
    const tried = async (what: string, answer: () => Response | Promise<Response>, want: { requests: number; words: RegExp }) => {
      play = () => answer();
      asked.length = 0;
      const r = await gen();
      console.log(`  [${who}] ${what}:`, r.error, `(${asked.length} requests)`);
      ok(`[${who}] ${what}: ${want.requests === 1 ? 'never asked twice' : 'asked again a couple of times'}, said in plain words, nothing saved`, !r.ok && plain(r) && want.words.test(r.error) && asked.length === want.requests && state() === fresh, [r, asked.length]);
    };
    await tried('no answer from our server (the connection)', () => Promise.reject(new TypeError('Failed to fetch')), { requests: 1, words: /internet connection/ });
    await tried('the provider is overloaded (passed on by our server, not charged)', () => Response.json({ error: { type: 'overloaded_error', message: 'upstream Overloaded' } }, { status: 529 }), { requests: 3, words: /very busy/ });
    await tried('the provider rate limits (passed on)', () => Response.json({ error: { message: 'upstream rate limit' } }, { status: 429 }), { requests: 3, words: /very busy/ });
    await tried('our server’s own fault', () => Response.json({ code: 'failed' }, { status: 500 }), { requests: 1, words: /having trouble/ });
    await tried('our server answers with something that is not its own (a gateway page)', () => new Response('<html>502</html>', { status: 502, headers: { 'content-type': 'text/html' } }), { requests: 1, words: /having trouble/ });
    await tried('AI is switched off', () => Response.json({ code: 'ai_off' }, { status: 503 }), { requests: 1, words: /taking a short break/ });
    await tried('too many requests at once', () => Response.json({ code: 'too_many' }, { status: 429 }), { requests: 1, words: /a lot at once/ });
    await tried('credits used up', () => Response.json({ code: 'no_allowance' }, { status: 402 }), { requests: 1, words: /used up your AI credits/ });
    await tried('the limit on free AI for the day', () => Response.json({ code: 'free_cap_day', resets: Date.now() + 3_600_000 }, { status: 402 }), { requests: 1, words: /free AI usage limit for today.*remaining credits are safe.*It resets/ });
    await tried('the sign-in has ended', () => Response.json({ code: 'sign_in' }, { status: 401 }), { requests: 1, words: /Sign in to Web Whimsy/ });
    await tried('a request our server will not pass on', () => Response.json({ code: 'bad_request', message: 'That model is not available.' }, { status: 400 }), { requests: 1, words: /couldn’t take this request/ });
    await tried('the provider refuses the request (passed on), with words of its own', () => Response.json({ error: { message: 'upstream detail sk-proj-SECRETSECRET' } }, { status: 400 }), { requests: 1, words: /couldn’t take this request/ });

    play = (_p, _b, n) => (n === 1 ? Response.json({ error: { message: 'Overloaded' } }, { status: 529 }) : undefined);
    asked.length = 0;
    let r = await gen();
    ok(`[${who}] overloaded once, then fine: made once`, r.ok && sites().length === 1 && convos().length === 1, [r.error, sites().length]);
    ok(`[${who}] every request went to the designer that was chosen`, asked.length > 0 && asked.every((x) => x.path === route && (x.body.model === model)), asked.map((x) => [x.path, x.body.model]));

    // credits run out, or a limit is reached, in the middle (only Claude goes on working after the design is saved)
    if (who === 'claude') {
      for (const [what, refusal, words] of [
        ['credits run out', { status: 402, body: { code: 'no_allowance' } }, /used up your AI credits/],
        ['the day’s limit on free AI is reached', { status: 402, body: { code: 'free_cap_day', resets: Date.now() + 3_600_000 } }, /free AI usage limit for today/],
        ['our server fails', { status: 500, body: { code: 'failed' } }, /having trouble/],
      ] as const) {
        wipe();
        play = (_p, body) => (JSON.stringify(body.messages.at(-1)).includes('Saved and applied: the page shows it now') ? Response.json(refusal.body, { status: refusal.status }) : undefined);
        asked.length = 0;
        r = await gen();
        const reply = convos()[0]?.messages.at(-1)?.text ?? '';
        console.log(`  [after save] ${what}:`, JSON.stringify(reply));
        ok(`${what} after the design was saved: the design stays, the reply says it is saved and why the checking stopped, and it is asked once`, r.ok && sites().length === 1 && sites()[0].css.includes('color:red') && sites()[0].enabled === true && /saved and applied, but I couldn’t finish checking it/.test(reply) && words.test(reply) && !RAW.test(reply) && asked.length === 2, [r.error, reply, asked.length]);
      }
    }
  }

  // a change to a design that exists, refused: the design and the chat are exactly as they were; then it works, once
  await saveModelSettings({ apiKey: '', openaiKey: '', model: 'claude-sonnet-5-5' });
  wipe();
  play = () => undefined;
  const made = await gen();
  const before = state();
  play = () => Response.json({ code: 'no_allowance' }, { status: 402 });
  let r = await gen({ prompt: 'make links green', conversationId: made.conversation.id });
  ok('a change refused for want of credits: the design and the chat are exactly as they were', !r.ok && plain(r) && state() === before, r);
  play = () => undefined;
  r = await gen({ prompt: 'make links green', conversationId: made.conversation.id });
  ok('...asked again once there is credit: made once', r.ok && sites().length === 1 && convos()[0].messages.filter((m: any) => m.role === 'user').length === 2);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
