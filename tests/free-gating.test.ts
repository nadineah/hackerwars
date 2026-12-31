// The free tier in the extension's background (src/background/index.ts), signed in to a Web Whimsy account: what it
// asks our server for without a plan (no fuller level, no harder thinking), and what it says when the server refuses.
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

/** What our server says of the account, and how it answers a request for AI. */
let account: object = {};
let refuse: { status: number; body: object } | null = null;
const asked: { path: string; body: any }[] = [];
let testing = false;
(globalThis as any).fetch = async (u: string, init: any) => {
  if (u.includes('securetoken')) return Response.json({ id_token: 'pass', refresh_token: 'r', expires_in: '3600' });
  if (u === 'https://api.example/account') return Response.json(account);
  if (!u.startsWith('https://api.example/ai/')) return Response.json({});
  const body = JSON.parse(init.body);
  asked.push({ path: u.slice('https://api.example'.length), body });
  if (refuse) return Response.json(refuse.body, { status: refuse.status });
  const last = JSON.stringify(body.messages?.at?.(-1) ?? '');
  const use = (name: string, input: any) => Response.json({ content: [{ type: 'tool_use', id: `tu_${Math.random()}`, name, input }], usage: { input_tokens: 1, output_tokens: 1 } });
  const done = () => Response.json({ content: [{ type: 'text', text: '' }], stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } });
  if (last.includes('Before you finish: test your work')) return (testing = true), use('check', {});
  if (testing && last.includes('tool_result')) return (testing = false), done();
  if (last.includes('Saved and applied: the page shows it now')) return done();
  return use('submit_design', { name: 'N', reply: 'R', css: 'a{color:red}' });
};

const send = (msg: any) => new Promise<any>((res) => listener(msg, { id: 'me' }, res));
let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};
const FREE = { plan: 'free', left: 600_000, used: 0, usedEver: 0, renews: null, paying: false, admin: false, intro: 600_000, themesLeft: 2, paused: null };
const PLUS = { ...FREE, plan: 'plus', left: 5_600_000, paying: true, themesLeft: null };
const designer = () => asked.filter((a) => a.path === '/ai/messages' && JSON.stringify(a.body.tools ?? []).includes('submit_design'));

(async () => {
  await import('../src/background/index');
  (await import('../src/background/versions')).settle.ms = 0;
  const { writeSignedIn } = await import('../src/shared/accountSecrets');
  const { signOut } = await import('../src/background/account');
  // (a message nobody answers would end the test without a word: said instead)
  setTimeout(() => (console.log('FAIL the test did not finish'), process.exit(1)), 120_000);
  const { saveModelSettings, saveThinking } = await import('../src/shared/storage');
  const signIn = async (uid: string, state: object) => {
    account = state;
    await writeSignedIn({ uid, email: `${uid}@example.com`, refreshToken: 'r' });
    // (signing out forgets what the background remembered of the last account)
    await signOut();
    await writeSignedIn({ uid, email: `${uid}@example.com`, refreshToken: 'r' });
  };
  await saveModelSettings({ apiKey: '', openaiKey: '', model: 'claude-sonnet-5-5' });
  // (they set the thinking sliders high while they had a plan)
  await saveThinking({ designer: ['high', 'high', 'high', 'high'], art: ['high', 'high', 'high', 'high'] });

  // ---- without a plan
  await signIn('free', FREE);
  const bold = await send({ type: 'ww:generate', tabId: 1, prompt: 'a bold forest', scope: 'site', level: 3, requestId: 'g1' });
  ok('without a plan, a new design at Bold is refused in words, and no AI is asked', !bold.ok && /Bold, Ultra and the thinking settings come with a Web Whimsy plan/.test(bold.error) && asked.length === 0, [bold, asked.length]);
  const ultra = await send({ type: 'ww:generate', tabId: 1, prompt: 'everything', scope: 'site', level: 4, requestId: 'g2' });
  ok('...and at Ultra', !ultra.ok && /come with a Web Whimsy plan/.test(ultra.error) && asked.length === 0);
  const themed = await send({ type: 'ww:generate', tabId: 1, prompt: 'a forest', scope: 'site', level: 2, requestId: 'g3' });
  ok('Themed is made', themed.ok && themed.design?.css.includes('color:red'), themed);
  ok('...our server is told the level, and asked to think at low whatever the sliders say', designer().length > 0 && designer().every((a) => a.body.level === 2 && a.body.output_config?.effort === 'low'), designer().map((a) => [a.body.level, a.body.output_config]));
  ok('...and the prompt is the Themed one', /The user chose Intensity: Themed/.test(JSON.stringify(designer()[0].body.system)));

  // a design made at Bold (while paying, or one from the library) is carried on at Themed
  mem['site:b.com'] = [{ id: 'B9', host: 'b.com', scope: 'site', name: 'Big', prompt: 'x', css: 'h1{color:blue}', ops: [], level: 3, enabled: true, createdAt: 1, updatedAt: 1 }];
  mem['convo:c9'] = { id: 'c9', host: 'b.com', designId: 'B9', scope: 'site', path: '/p', session: { level: 3 }, messages: [{ id: 'm0', role: 'assistant', text: 'Here it is.', createdAt: 1 }, { id: 'm1', role: 'user', text: 'a big forest', createdAt: 1 }, { id: 'm2', role: 'assistant', text: 'Done.', createdAt: 1 }], createdAt: 1, updatedAt: 1 };
  asked.length = 0;
  const follow = await send({ type: 'ww:generate', tabId: 1, prompt: 'make the title green', conversationId: 'c9', requestId: 'g4' });
  ok('...and the design keeps the level it has', mem['site:b.com'].find((d: any) => d.id === 'B9')?.level === 3, mem['site:b.com']);
  ok('a change to a Bold design without a plan is made at Themed', follow.ok && designer().length > 0 && designer().every((a) => a.body.level === 2 && a.body.output_config?.effort === 'low'), [follow.error, designer().map((a) => a.body.level)]);

  // the server's refusals, in words
  asked.length = 0;
  const resets = Date.now() + 5 * 3_600_000;
  refuse = { status: 402, body: { code: 'free_cap_day', resets } };
  const capped = await send({ type: 'ww:generate', tabId: 1, prompt: 'a meadow', scope: 'page', level: 1, requestId: 'g5' });
  ok('the day’s limit on free AI: the words asked for, with when it resets', !capped.ok && capped.error.includes('Web Whimsy has reached its free AI usage limit for today. Your remaining credits are safe and will be available again when the limit resets.') && / It resets (today|tomorrow) at /.test(capped.error), capped);
  ok('...asked once, not again and again', asked.length === 1, asked.length);
  refuse = { status: 402, body: { code: 'free_cap_week', resets: Date.now() + 4 * 86_400_000 } };
  const week = await send({ type: 'ww:generate', tabId: 1, prompt: 'a meadow', scope: 'page', level: 1, requestId: 'g6' });
  ok('the week’s limit', !week.ok && week.error.includes('free AI usage limit for this week') && / It resets on \w+day at /.test(week.error), week);
  refuse = { status: 402, body: { code: 'no_allowance' } };
  const out = await send({ type: 'ww:generate', tabId: 1, prompt: 'a meadow', scope: 'page', level: 1, requestId: 'g7' });
  ok('credits used up: said so, with where to get more', !out.ok && /used up your AI credits/.test(out.error), out);
  refuse = { status: 403, body: { code: 'plus_only' } };
  const late = await send({ type: 'ww:generate', tabId: 1, prompt: 'a meadow', scope: 'page', level: 2, requestId: 'g8' });
  ok('a plan that ended a moment ago (the server refuses what the extension still thought was theirs): said so', !late.ok && /come with a Web Whimsy plan/.test(late.error), late);
  ok('no refusal shows a status code or the server’s own words', [capped, week, out, late].every((r) => !/\b40[23]\b|API error|free_cap|plus_only|no_allowance/.test(r.error)), [capped.error, late.error]);
  refuse = null;

  // ---- with a plan
  await signIn('plus', PLUS);
  asked.length = 0;
  const full = await send({ type: 'ww:generate', tabId: 1, prompt: 'a bold forest', scope: 'page', level: 3, requestId: 'g9' });
  ok('with a plan: Bold is made, at the thinking the sliders say', full.ok && designer().length > 0 && designer().every((a) => a.body.level === 3 && a.body.output_config?.effort === 'high'), [full.error, designer().map((a) => [a.body.level, a.body.output_config])]);
  ok('...and the prompt is the Bold one', /The user chose Intensity: Bold/.test(JSON.stringify(designer()[0].body.system)));

  // ---- Simplified mode: the default designer and thinking for that request, Advanced's choices kept, the plan rules the same
  const { getSettings } = await import('../src/shared/storage');
  const { DEFAULT_MODEL } = await import('../src/shared/types');
  const kept = JSON.stringify(await getSettings());
  asked.length = 0;
  await send({ type: 'ww:generate', tabId: 1, prompt: 'a bold forest', scope: 'page', level: 3, requestId: 'g11', simple: true });
  ok('Simplified: the default designer is asked (not the chosen Sonnet)', asked.length > 0 && asked.every((a) => a.path === '/ai/gemini' && a.body.model === DEFAULT_MODEL), asked.map((a) => [a.path, a.body.model]));
  ok("...and Advanced mode's stored designer and thinking are unchanged", JSON.stringify(await getSettings()) === kept);
  asked.length = 0;
  await send({ type: 'ww:generate', tabId: 1, prompt: 'make it green', conversationId: 'c9', requestId: 'g12' });
  ok('the next Advanced request uses the chosen designer again', designer().length > 0, asked.map((a) => a.path));
  await signIn('free', FREE);
  asked.length = 0;
  const simpleBold = await send({ type: 'ww:generate', tabId: 1, prompt: 'a bold forest', scope: 'site', level: 3, requestId: 'g13', simple: true });
  ok('Simplified without a plan: Bold is still refused, and no AI is asked', !simpleBold.ok && /come with a Web Whimsy plan/.test(simpleBold.error) && asked.length === 0, [simpleBold, asked.length]);

  // ---- an older server (it does not say who pays): nothing is held back
  await signIn('old', { plan: 'free', left: 1_000_000 });
  asked.length = 0;
  const older = await send({ type: 'ww:generate', tabId: 1, prompt: 'a bold forest', scope: 'page', level: 3, requestId: 'g10' });
  ok('a server that does not say who pays: the extension holds nothing back (that server decides)', older.ok && designer().every((a) => a.body.level === 3), [older.error]);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
