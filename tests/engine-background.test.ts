// The real chat turn (src/background/index.ts) with the design engine switched on, against a mocked browser: the flag,
// the preview on the page, the one commit, the saved design, Stop, a tab that moves on, and the classic path untouched.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const G = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element', 'Node']) G[k] = (dom.window as any)[k];

import { loadVm, runJob } from './support/vm';
import { pictureWork } from '../src/content/picture';
import { ENGINE_KEY } from '../src/engine/config';
import { LEDGER_KEY } from '../src/engine/ledger';
import { validateEdits } from '../src/shared/edits';

const mem: Record<string, any> = {};
let listener: any;
let tabUrl = 'https://b.com/p';
let tabIncognito = false;
const sent: any[] = [];
const progress: string[] = [];
const fetched: string[] = [];
let onDraft: ((call: any) => void) | null = null;
let draftAnswer: (() => any) | null = null;
const PAGE = { host: 'b.com', path: '/p', url: 'https://b.com/p', title: 't', context: 'CTX-B' };
const scene = () => ({
  revision: 1, host: 'b.com', path: '/p', viewport: { w: 1280, h: 800, scrollY: 0, pageH: 3000, dpr: 1 }, tone: 'light', palette: ['#ffffff'],
  groups: [
    { id: '', kind: 'header', tag: 'header', selector: 'header', count: 1, box: [0, 0, 1280, 64], free: ['::after', '::before'], static: true },
    { id: '', kind: 'heading', tag: 'h2', selector: 'main h2', count: 4, box: [40, 90, 300, 24], free: ['::after', '::before'] },
    { id: '', kind: 'card', tag: 'div', selector: 'div.card', count: 9, box: [40, 120, 280, 200], free: ['::after', '::before'] },
  ],
  protected: [],
});
const sandbox = (job: any): any => runJob(job);

G.chrome = {
  runtime: {
    id: 'me', onMessageExternal: { addListener() {} }, onConnect: { addListener() {} }, getManifest: () => ({ version: '0.2.0', externally_connectable: { matches: [] } }), onMessage: { addListener: (fn: any) => (listener = fn) }, onInstalled: { addListener() {} }, onStartup: { addListener() {} }, getURL: (p: string) => `chrome-extension://me/${p}`, getPlatformInfo: async () => ({ os: 'win' }),
    ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
    getContexts: async () => [{}],
    sendMessage: async (m: any) => {
      if (m?.type === 'ww:progress') return void progress.push(m.text);
      if (m?.type === 'ww:sandbox:design') return sandbox(m.job);
      return undefined;
    },
  },
  offscreen: { createDocument: async () => undefined, Reason: { IFRAME_SCRIPTING: 'x' } },
  windows: { onRemoved: { addListener() {} }, create: async () => ({ id: 1 }), remove: async () => {} },
  alarms: { onAlarm: { addListener() {} }, get: async () => undefined, create: async () => {} },
  sidePanel: { setPanelBehavior: async () => {} },
  storage: {
    local: {
      get: async (k: any) => (k === null ? { ...mem } : Array.isArray(k) ? Object.fromEntries(k.filter((x) => x in mem).map((x) => [x, mem[x]])) : { [k]: mem[k] }),
      set: async (o: any) => void Object.assign(mem, JSON.parse(JSON.stringify(o))),
      remove: async (k: any) => { for (const key of Array.isArray(k) ? k : [k]) delete mem[key]; },
    },
  },
  tabs: {
    sendMessage: async (_id: number, m: any) => {
      sent.push(m);
      if (m?.type === 'ww:extract') return PAGE;
      if (m?.type === 'ww:picture') return pictureWork(m.work);
      if (m?.type === 'ww:getState') return { ...PAGE, applied: true, versions: Object.fromEntries(Object.values(mem).flatMap((v: any) => (Array.isArray(v) ? v : [])).filter((d: any) => d?.id && d.updatedAt).map((d: any) => [d.id, d.updatedAt])) };
      if (m?.type === 'ww:targets') return {};
      if (m?.type === 'ww:look') return { text: 'looked' };
      if (m?.type === 'ww:engine') {
        const c = m.call;
        if (c.call === 'scene') return scene();
        if (c.call === 'draft') {
          onDraft?.(c);
          return draftAnswer?.() ?? { ok: true, scene: scene(), report: { revision: 2, checked: 20, passed: 20, fixed: 0, issues: [], untested: [], truncated: false } };
        }
        return { ok: true, sensitive: null };
      }
      return PAGE;
    },
    get: async () => ({ id: 1, windowId: 1, active: true, url: tabUrl, incognito: tabIncognito }),
  },
};
G.fetch = async (u: string) => {
  fetched.push(u);
  return { ok: true, status: 200, json: async () => ({ content: [{ type: 'tool_use', id: 'tu1', name: 'submit_design', input: { name: 'Classic', reply: 'R', css: 'a{color:red}', plan: 'p', checklist: [] } }], usage: { input_tokens: 1, output_tokens: 1 } }) };
};

const send = (msg: any) => new Promise<any>((res) => listener(msg, { id: 'me' }, res));
const sites = () => Object.entries(mem).filter(([k]) => k.startsWith('site:')).flatMap(([, v]) => v as any[]);
const convos = () => Object.entries(mem).filter(([k]) => k.startsWith('convo:')).map(([, v]) => v as any);
const calls = (name: string) => sent.filter((m) => m?.type === 'ww:engine' && m.call.call === name).map((m) => m.call);
let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};
const engine = (more: Record<string, unknown> = {}) => (mem[ENGINE_KEY] = { enabled: true, designer: { provider: 'mock', model: 'mock-designer' }, reviewer: { provider: 'off', model: '' }, ...more });

(async () => {
  await loadVm();
  await import('../src/background/index');
  (await import('../src/background/versions')).settle.ms = 0;
  const { saveModelSettings } = await import('../src/shared/storage');
  mem.settings = { model: 'claude-sonnet-5-5' };
  await saveModelSettings({ apiKey: 'k', openaiKey: '', model: 'claude-sonnet-5-5' });
  await new Promise((r) => setTimeout(r, 30));

  // ---- off: the classic pipeline, untouched
  {
    const r = await send({ type: 'ww:generate', tabId: 1, prompt: 'make it red', scope: 'site', requestId: 'c1', level: 1 });
    ok('with the engine off (the default), the classic pipeline makes the design', fetched.some((u) => u.includes('anthropic.com')) && calls('scene').length === 0 && calls('draft').length === 0, { ok: r.ok, error: r.error });
    ok('…and nothing of the engine is written (no ledger, no draft): existing behaviour is untouched', !(LEDGER_KEY in mem) && !sent.some((m) => m?.type === 'ww:engine'));
    // with the comparison switch on, a classic turn leaves a record of its numbers
    mem[ENGINE_KEY] = { enabled: false, trace: true };
    await send({ type: 'ww:generate', tabId: 1, prompt: 'make it blue', scope: 'site', requestId: 'c2', level: 1 });
    ok('with the comparison switch on, a classic turn is recorded too (numbers only)', mem[LEDGER_KEY]?.some((l: any) => l.session === 'c2' && l.pipeline === 'classic' && l.requests.length >= 1 && !JSON.stringify(l).includes('make it blue')), mem[LEDGER_KEY]);
    delete mem[LEDGER_KEY];
    for (const k of Object.keys(mem)) if (k.startsWith('site:') || k.startsWith('convo:')) delete mem[k];
    fetched.length = 0;
    sent.length = 0;
  }

  // ---- on: a first design
  engine();
  let previewed: any;
  onDraft = (c) => (previewed = c);
  const r1 = await send({ type: 'ww:generate', tabId: 1, prompt: 'a calm green meadow', scope: 'site', requestId: 'e1', level: 2 });
  ok('with the engine on, a chat turn makes a design without the classic model call', r1.ok && fetched.length === 0, r1.error);
  const d1 = sites()[0];
  ok('the saved design is element edits (the editor\'s own), with the engine\'s state beside it', d1.enabled && d1.name === 'Mock Meadow' && d1.edits.length >= 3 && JSON.stringify(validateEdits(d1.edits)) === JSON.stringify(d1.edits) && d1.engine?.v === 1 && d1.engine.assets.length === 1 && d1.ops.length === 0, { name: d1.name, edits: d1.edits?.length });
  ok('…its picture is stored once and referenced by token', Object.keys(mem).filter((k) => k.startsWith('art:')).length === 1 && JSON.stringify(d1.edits).includes('ww-asset-art:') && !JSON.stringify(d1).includes('<svg'));
  ok('the page showed the draft before anything was saved, under the id the design was then saved with', previewed.design.id === d1.id && previewed.session === 'e1' && previewed.design.edits.length === d1.edits.length && previewed.design.updatedAt < d1.updatedAt, [previewed.design.id, d1.id]);
  ok('…and when the turn ended, the draft was taken off (the saved design is what shows)', calls('end').some((c) => c.session === 'e1'));
  const c1 = convos()[0];
  ok('one chat turn, one version: the reply, with a snapshot of the edits', c1.messages.length === 2 && c1.messages[1].snapshot.edits.length === d1.edits.length && /green/.test(c1.messages[1].text) && c1.session.level === 2, c1.messages.map((m: any) => m.text));
  const ledger = mem[LEDGER_KEY]?.find((l: any) => l.session === 'e1');
  ok('what the session used is kept: numbers and model names only', ledger?.session === 'e1' && ledger.outcome === 'done' && ledger.requests.length === 2 && ledger.counters.executions === 1 && !JSON.stringify(ledger).includes('meadow') && !JSON.stringify(ledger).includes('CTX-B'), ledger?.outcome);
  ok('the person saw what it was doing', progress.some((p) => p.startsWith('Planting a meadow')));

  // ---- a follow-up builds on the kept draft; a hand edit made since is kept
  {
    const site = mem['site:b.com'];
    site[0].edits = [...site[0].edits, { id: 'eabc1234', target: { selectors: ['#logo'], tag: 'img' }, label: 'Logo', origin: 'site', css: { width: '80px' }, updatedAt: 5 }];
    site[0].editsUpdatedAt = Date.now();
    const before = d1.edits.length;
    const r2 = await send({ type: 'ww:generate', tabId: 1, prompt: 'more leaves please', conversationId: r1.conversation.id, requestId: 'e2' });
    const d2 = sites().find((d) => d.id === d1.id);
    ok('a follow-up in the same chat changes the same design', r2.ok && sites().length === 1 && d2.updatedAt > d1.updatedAt, r2.error);
    ok('…keeping the edit the person made by hand', d2.edits.some((e: any) => e.id === 'eabc1234' && e.css.width === '80px') && d2.edits.length === before, [before, d2.edits.find((e: any) => e.id === 'eabc1234')]);
    const c2 = convos().find((c) => c.id === r1.conversation.id);
    ok('…as a new version (Back goes to the one before)', c2.messages.filter((m: any) => m.role === 'assistant' && m.snapshot).length >= 2);
  }

  // ---- Stop: nothing is saved, the draft goes
  {
    engine({ designer: { provider: 'mock', model: 'mock-loop' } });
    const stamp = sites()[0].updatedAt;
    sent.length = 0;
    let n = 0;
    onDraft = () => { if (++n === 2) void send({ type: 'ww:cancel', requestId: 'e3' }); };
    const r3 = await send({ type: 'ww:generate', tabId: 1, prompt: 'keep changing it', conversationId: r1.conversation.id, requestId: 'e3' });
    ok('Stop ends the turn as stopped', r3.ok === false && r3.cancelled === true, r3);
    ok('…the saved design is exactly as it was', sites()[0].updatedAt === stamp);
    ok('…and the draft is taken off the page', calls('end').some((c) => c.session === 'e3'));
    ok('…what the stopped session used is still recorded', mem[LEDGER_KEY].some((l: any) => l.session === 'e3' && l.outcome === 'cancelled'));
    onDraft = null;
  }

  // ---- the tab moved to another site while the engine worked: nothing more is shown there, nothing is saved
  {
    engine({ designer: { provider: 'mock', model: 'mock-designer' } });
    for (const k of Object.keys(mem)) if (k.startsWith('site:') || k.startsWith('convo:')) delete mem[k];
    sent.length = 0;
    const realGet = G.chrome.tabs.get;
    let gets = 0;
    // (the first looks are the session starting on b.com; then the person goes elsewhere)
    G.chrome.tabs.get = async () => ({ id: 1, windowId: 1, active: true, url: ++gets > 2 ? 'https://mail.example/inbox' : tabUrl, incognito: false });
    const r4 = await send({ type: 'ww:generate', tabId: 1, prompt: 'a calm green meadow', scope: 'site', requestId: 'e4', level: 2 });
    ok('a tab that went to another site gets no draft and no design: the turn ends saying the page changed', calls('draft').length === 0 && sites().length === 0 && r4.ok === false && /page changed/.test(r4.error ?? ''), { ok: r4.ok, error: r4.error, drafts: calls('draft').length });
    G.chrome.tabs.get = realGet;
  }

  // ---- a page that refuses the draft: the session ends without a design
  {
    sent.length = 0;
    draftAnswer = () => ({ ok: false, why: 'The page is showing the site as it is' });
    const r5 = await send({ type: 'ww:generate', tabId: 1, prompt: 'a calm green meadow', scope: 'site', requestId: 'e5', level: 2 });
    ok('a draft the page would not show is never saved as a design', sites().filter((d) => d.enabled && d.edits?.length).length === 0, { ok: r5.ok, error: r5.error });
    draftAnswer = null;
  }

  // ---- providers that are not set up
  {
    // (Codex round 1) no engine model named and the model under AI models is not Anthropic's: said plainly, nothing sent
    engine({ designer: { provider: 'anthropic', model: '' } });
    mem.settings = { model: 'gpt-5' };
    fetched.length = 0;
    const r0 = await send({ type: 'ww:generate', tabId: 1, prompt: 'pink', scope: 'site', requestId: 'e5b' });
    ok('an Anthropic designer with no model named never gets a model id of another provider', r0.ok === false && /Choose a designer model/.test(r0.error) && fetched.length === 0, r0.error);
    mem.settings = { model: 'claude-sonnet-5-5' };
    engine({ designer: { provider: 'gemini', model: 'gemini-3.8-flash' } });
    const r6 = await send({ type: 'ww:generate', tabId: 1, prompt: 'pink', scope: 'site', requestId: 'e6' });
    ok('Gemini without a key: a plain message, and no other model is used instead', r6.ok === false && /Gemini API key/.test(r6.error) && fetched.length === 0, r6.error);
    engine({ designer: { provider: 'gemini', model: '' } });
    const { saveGeminiKey } = await import('../src/shared/storage');
    await saveGeminiKey('test-key-not-real');
    const r7 = await send({ type: 'ww:generate', tabId: 1, prompt: 'pink', scope: 'site', requestId: 'e7' });
    ok('Gemini without a model chosen: a plain message', r7.ok === false && /Choose a Gemini model/.test(r7.error), r7.error);
    engine({ designer: { provider: 'gemini', model: 'gemini-3.8-flash' } });
    fetched.length = 0;
    G.fetch = async (u: string, init: any) => {
      fetched.push(u);
      G.__geminiHeaders = init.headers;
      return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'finish', args: { reply: 'Hello from the model.' }, id: 'f1' } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 12 } }));
    };
    const r8 = await send({ type: 'ww:generate', tabId: 1, prompt: 'what is this page?', scope: 'site', requestId: 'e8' });
    ok('with a key and a model, the request goes to Gemini (key in a header), and its words are the reply', r8.ok && fetched.length === 1 && fetched[0].includes('generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent') && !fetched[0].includes('test-key') && G.__geminiHeaders['x-goog-api-key'] === 'test-key-not-real' && /Hello from the model/.test(r8.conversation.messages.at(-1).text), r8.error);
    ok('…and its use is in the ledger at Gemini\'s price', mem[LEDGER_KEY].some((l: any) => l.session === 'e8' && l.requests[0].provider === 'gemini' && l.requests[0].usd > 0 && l.requests[0].usd < 0.01));
    ok('the key is in no saved design, chat or ledger', !JSON.stringify(mem).includes('test-key-not-real'));
  }

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
