// Edit Mode's AI (the box under the element list) has its own designer, illustrator and effort: never the chat's models,
// never the chat's thinking by intensity, and no intensity of its own. And the chat goes on as it was.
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
    sendMessage: async (_id: number, m: any) => {
      if (m?.type === 'ww:picture') return { ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle id="dot" r="4"/></svg>', w: 10, h: 10, text: 'viewBox 0 0 10 10\ndot (circle)', done: 1, problems: [] };
      if (m?.type === 'ww:getState') return { ...PAGE, applied: true, versions: Object.fromEntries(Object.values(mem).flatMap((v: any) => (Array.isArray(v) ? v : [])).filter((d: any) => d?.id && d.updatedAt).map((d: any) => [d.id, d.updatedAt])) };
      return m?.type === 'ww:targets' ? {} : PAGE;
    },
    get: async () => ({ id: 1, windowId: 1, active: true, url: 'https://b.com/p' }),
    create: async () => undefined,
  },
};
(globalThis as any).__WW_ACCOUNT__ = { api: 'https://api.example', auth: 'https://', key: 'public' };

let account: object = {};
const asked: { path: string; body: any }[] = [];
let testing = false;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle id="dot" r="4"/></svg>';
(globalThis as any).fetch = async (u: string, init: any) => {
  if (u.includes('securetoken')) return Response.json({ id_token: 'pass', refresh_token: 'r', expires_in: '3600' });
  if (u === 'https://api.example/account') return Response.json(account);
  if (!u.startsWith('https://api.example/ai/')) return Response.json({});
  const path = u.slice('https://api.example'.length);
  const body = JSON.parse(init.body);
  asked.push({ path, body });
  const tools: string[] = (body.tools ?? body.body?.tools?.[0]?.functionDeclarations ?? body.body?.tools ?? []).map((t: any) => t.name);
  // the illustrator: a request with no tools, answered with a drawing
  if (!tools.length) {
    if (path === '/ai/openai') return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: SVG }] }], usage: { input_tokens: 5, output_tokens: 5 } });
    if (path === '/ai/gemini') return Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: SVG }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5 } });
    return Response.json({ content: [{ type: 'text', text: SVG }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
  }
  const answer = tools.includes('edit_page') ? { name: 'edit_page', input: { changes: [{ target: 'page', state: 'normal', declarations: 'background: green' }], limits: '', reply: 'Done.' } } : { name: 'submit_design', input: { name: 'N', reply: 'R', css: 'a{color:red}' } };
  if (path === '/ai/gemini') return Response.json({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: answer.name, args: answer.input } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5 } });
  if (path === '/ai/openai') return Response.json({ status: 'completed', output: [{ type: 'function_call', call_id: 'c1', name: answer.name, arguments: JSON.stringify(answer.input) }], usage: { input_tokens: 5, output_tokens: 5 } });
  const last = JSON.stringify(body.messages?.at?.(-1) ?? '');
  const done = () => Response.json({ content: [{ type: 'text', text: '' }], stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } });
  if (last.includes('Before you finish: test your work')) return (testing = true), Response.json({ content: [{ type: 'tool_use', id: 'tu_c', name: 'check', input: {} }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } });
  if (testing && last.includes('tool_result')) return (testing = false), done();
  if (last.includes('Saved and applied: the page shows it now')) return done();
  return Response.json({ content: [{ type: 'tool_use', id: `tu_${Math.random()}`, name: answer.name, input: answer.input }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } });
};

const send = (msg: any) => new Promise<any>((res) => listener(msg, { id: 'me' }, res));
let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 700));
};
const FREE = { plan: 'free', left: 600_000, used: 0, usedEver: 0, renews: null, paying: false, admin: false, intro: 600_000, themesLeft: 2, paused: null };
const PLUS = { ...FREE, plan: 'plus', left: 5_600_000, paying: true, themesLeft: null };
/** How hard the request asks the model to think, whatever the provider. */
const effortOf = (a: { path: string; body: any }) => (a.path === '/ai/messages' ? a.body.output_config?.effort : a.path === '/ai/gemini' ? a.body.body.generationConfig?.thinkingConfig?.thinkingLevel : a.body.body.reasoning?.effort);
const modelOf = (a: { path: string; body: any }) => a.body.model;
const systemOf = (a: { path: string; body: any }) => JSON.stringify(a.path === '/ai/messages' ? a.body.system : a.path === '/ai/gemini' ? a.body.body.systemInstruction : a.body.body.instructions);

(async () => {
  await import('../src/background/index');
  (await import('../src/background/versions')).settle.ms = 0;
  const { writeSignedIn } = await import('../src/shared/accountSecrets');
  const { signOut } = await import('../src/background/account');
  const { getSettings, saveModelSettings, saveThinking, saveArtModel, saveEditorAi } = await import('../src/shared/storage');
  setTimeout(() => (console.log('FAIL the test did not finish'), process.exit(1)), 120_000);
  const signIn = async (uid: string, state: object) => {
    account = state;
    await signOut();
    await writeSignedIn({ uid, email: `${uid}@example.com`, refreshToken: 'r' });
  };
  // the chat: an elaborate designer, an illustrator of its own, and thinking set high at every intensity
  await saveModelSettings({ apiKey: '', openaiKey: '', model: 'gemini-helium' });
  await saveArtModel('claude-sonnet-5-5');
  await saveThinking({ designer: ['high', 'high', 'high', 'high'], art: ['high', 'high', 'high', 'high'] });
  await signIn('plus', PLUS);
  let n = 0;
  const box = (more: object = {}) => send({ type: 'ww:claude', requestId: `b${n++}`, prompt: 'make the page background green', paint: false, ...more });
  const picture = (input: object) => send({ type: 'ww:boxPicture', tabId: 1, call: { id: `p${n++}`, input } });

  const start = await getSettings();
  ok('Edit Mode’s AI starts with Claude Haiku 5.5 as designer, GPT-6.2 Sol as illustrator, thinking at low', start.editor.model === 'claude-haiku-5-5' && start.editor.artModel === 'gpt-6.2-sol' && start.editor.effort === 'low', start.editor);

  asked.length = 0;
  let r = await box();
  ok('a request in Edit Mode is answered', r.ok && !!r.plan, r);
  ok('...by Edit Mode’s own designer, not the chat’s', asked.length === 1 && asked[0].path === '/ai/messages' && modelOf(asked[0]) === 'claude-haiku-5-5', asked.map((a) => [a.path, modelOf(a)]));
  ok('...thinking at low, whatever the chat’s thinking by intensity says', effortOf(asked[0]) === 'low', effortOf(asked[0]));
  ok('...with no intensity: none is named to our server, and its instructions name none', asked[0].body.level === undefined && !/Intensity|Subtle|Themed|Bold|Ultra/.test(systemOf(asked[0])), systemOf(asked[0]).slice(0, 200));
  ok('...with instructions for one precise change that keeps the design as it is', /One precise change, not a redesign/.test(systemOf(asked[0])) && /Keep its look/.test(systemOf(asked[0])));
  ok('...and it can have a picture drawn or a drawing changed', asked[0].body.tools.some((t: any) => t.name === 'picture') && asked[0].body.tools.some((t: any) => t.name === 'edit_page'));

  // the illustrator
  asked.length = 0;
  let p = await picture({ id: 'star', describe: 'a small gold star', w: 48, h: 48 });
  ok('a picture it describes is drawn by Edit Mode’s own illustrator (not the chat’s), in a request of its own', !p.error && /^ww-asset-art:[0-9a-f]{12}$/.test(p.token ?? '') && asked.length === 1 && asked[0].path === '/ai/openai' && modelOf(asked[0]) === 'gpt-6.2-sol' && !asked[0].body.body.tools && effortOf(asked[0]) === 'low', [p, asked.map((a) => [a.path, modelOf(a), effortOf(a)])]);
  asked.length = 0;
  const changed = await picture({ of: p.token, edits: [{ recolor: { from: '#000000', to: '#ff0000' } }] });
  ok('a drawing that exists is changed in place: no model is asked, and the answer names the new picture and the one it takes the place of', !changed.error && asked.length === 0 && /^ww-asset-art:/.test(changed.token ?? '') && changed.token !== p.token && changed.swap?.from === p.token && changed.swap?.to === changed.token, [changed, asked.length]);
  asked.length = 0;
  const byIllustrator = await picture({ of: p.token, change: 'make the star glow' });
  const sentToIt = JSON.stringify(asked[0]?.body ?? '');
  ok('a change asked in words is made by Edit Mode’s illustrator: it is sent the picture as it is, what it shows and the change, and the answer names the new picture and the one it takes the place of', !byIllustrator.error && asked.length === 1 && asked[0].path === '/ai/openai' && modelOf(asked[0]) === 'gpt-6.2-sol' && /The change: make the star glow/.test(sentToIt) && /What it shows: a small gold star/.test(sentToIt) && /<svg/.test(sentToIt) && byIllustrator.swap?.from === p.token && byIllustrator.swap?.to === byIllustrator.token && byIllustrator.token !== p.token, [byIllustrator, asked.map((a) => a.path), sentToIt.slice(0, 300)]);
  ok('...asked for with the lower most that was measured for Sol at low', asked[0]?.body.body.max_output_tokens === 8000, asked[0]?.body.body.max_output_tokens);
  const second = await picture({ of: p.token, change: 'the same star, lit up', keep: true });
  ok('...with keep: true the old drawing stays: a second version, and nothing is swapped', !second.error && /^ww-asset-art:/.test(second.token ?? '') && second.token !== p.token && !second.swap && /second version/.test(second.text), second);
  const none = await picture({ of: 'ww-asset-art:000000000000', edits: [] });
  ok('a picture that is not there is said to be missing', none.error === true && !none.token, none);

  // chosen in the box (or in Settings): saved, and used from then on
  await saveEditorAi({ model: 'gemini-helium', artModel: 'claude-haiku-5-5', effort: 'high' });
  const chosen = await getSettings();
  ok('the choice is saved, and the chat’s own models are untouched', chosen.editor.model === 'gemini-helium' && chosen.editor.artModel === 'claude-haiku-5-5' && chosen.editor.effort === 'high' && chosen.model === 'gemini-helium' && chosen.artModel === 'claude-sonnet-5-5' && chosen.thinking.designer.join() === 'high,high,high,high', chosen);
  asked.length = 0;
  r = await box();
  ok('another designer and the Editor AI effort are used from then on', r.ok && asked[0].path === '/ai/gemini' && modelOf(asked[0]) === 'gemini-helium' && effortOf(asked[0]) === 'high', asked.map((a) => [a.path, modelOf(a), effortOf(a)]));
  asked.length = 0;
  p = await picture({ id: 'moon', describe: 'a pale moon', w: 64, h: 64 });
  ok('...and another illustrator', !p.error && asked[0].path === '/ai/messages' && modelOf(asked[0]) === 'claude-haiku-5-5' && !asked[0].body.tools && effortOf(asked[0]) === 'high', asked.map((a) => [a.path, modelOf(a), effortOf(a)]));
  await saveEditorAi({ model: 'gpt-6.2-sol' });
  asked.length = 0;
  r = await box();
  // (owner, 2026-12-26: GPT-6.2 Sol was taken off the designers' lists; it is still an illustrator)
  ok('GPT-6.2 Sol is no longer one of Edit Mode’s designers: a choice of it is not taken, the designer stays', r.ok && asked[0].path === '/ai/gemini' && modelOf(asked[0]) === 'gemini-helium' && (await getSettings()).editor.artModel === 'claude-haiku-5-5', [r.error, asked.map((a) => [a.path, modelOf(a)])]);
  await Promise.all([saveEditorAi({ model: 'claude-sonnet-5-5' }), saveEditorAi({ artModel: 'gemini-helium' }), saveEditorAi({ effort: 'medium' })]);
  const together = (await getSettings()).editor;
  ok('three choices saved at the same moment are all kept', together.model === 'claude-sonnet-5-5' && together.artModel === 'gemini-helium' && together.effort === 'medium', together);
  ok('a model or effort that is not one of the choices changes nothing', (await saveEditorAi({ model: 'made-up-model', effort: 'max' as any }), (await getSettings()).editor.model === 'claude-sonnet-5-5' && (await getSettings()).editor.effort === 'medium' && (await getSettings()).editor.artModel === 'gemini-helium'), (await getSettings()).editor);
  delete mem.settings.editor;
  await saveEditorAi({ effort: 'high' });
  ok('only what was chosen is stored: saving the effort does not fix the designer', JSON.stringify(mem.settings.editor) === '{"effort":"high"}' && (await getSettings()).editor.model === 'claude-haiku-5-5', mem.settings.editor);

  // the chat is as it was: its own designer, illustrator and thinking by intensity
  await saveEditorAi({ model: 'claude-haiku-5-5', artModel: 'gpt-6.2-sol', effort: 'low' });
  asked.length = 0;
  const g = await send({ type: 'ww:generate', tabId: 1, prompt: 'a forest', scope: 'site', level: 3, requestId: 'g1' });
  const designer = asked.filter((a) => /submit_design/.test(JSON.stringify(a.body)));
  ok('the chat still uses its own designer, at the thinking its intensity has, and says the level', g.ok && designer.length > 0 && designer.every((a) => a.path === '/ai/gemini' && modelOf(a) === 'gemini-helium' && effortOf(a) === 'high' && a.body.level === 3), [g.error, designer.map((a) => [a.path, modelOf(a), effortOf(a), a.body.level])]);
  ok('...and its instructions still name the intensity', /The user chose Intensity: Bold/.test(systemOf(designer[0])));

  // without a plan: the Editor AI effort is low whatever was saved; the models are theirs to choose
  await saveEditorAi({ model: 'claude-sonnet-5-5', effort: 'high' });
  await signIn('free', FREE);
  asked.length = 0;
  r = await box();
  ok('without a plan: the designer they chose, thinking at low whatever was saved', r.ok && modelOf(asked[0]) === 'claude-sonnet-5-5' && effortOf(asked[0]) === 'low' && asked[0].body.level === undefined, asked.map((a) => [modelOf(a), effortOf(a), a.body.level]));
  asked.length = 0;
  p = await picture({ id: 'leaf', describe: 'a green leaf', w: 48, h: 48 });
  ok('...and the illustrator too', !p.error && effortOf(asked[0]) === 'low', asked.map((a) => [a.path, effortOf(a)]));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
