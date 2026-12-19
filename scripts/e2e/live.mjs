// The design engine with a REAL model, driven from the command line: one site, one or more prompts in one conversation.
// This spends money. It is for the owner's benchmark and for tuning the engine to a model (docs/engine/BENCHMARK.md).
//
// Keys are never given on the command line or kept in the repo. They are read from files the owner makes once:
//   %USERPROFILE%\.webwhimsy\gemini.key       (the Gemini key, one line)
//   %USERPROFILE%\.webwhimsy\anthropic.key    (only for a Claude designer or reviewer)
// and put into the test browser's extension for the run (a throwaway profile, deleted afterwards). They are not printed
// or written anywhere else. What was spent is kept per model in %USERPROFILE%\.webwhimsy\spend.json, and a run that
// could take a model past the cap (--cap, 10 dollars unless said) is refused before anything is sent.
//
// Build first:  WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
// Run:          node scripts/e2e/live.mjs --site wikipedia --prompt "Make it pink"
//   --site <name|url>        a name from SITES below, or an address (public pages, signed out)
//   --prompt <text>          may be given several times: the later ones are follow-ups in the same conversation
//   --designer <model>       gemini-3.8-flash unless said; "claude-…" goes to Anthropic; "mock" costs nothing
//   --reviewer <model|off>   off unless said (gemini-… or claude-…)
//   --review-at <stages|finish|self>   when the design is looked at (CONFIG.md): stages unless said; self needs no reviewer
//   --max-usd <n>            the most one request (one prompt) may cost: 0.60 unless said
//   --looks <n>              the designer's own screenshots per request: 2 unless said
//   --level <1|2|3>          intensity: 2 unless said
//   --thinking <low|medium|high>   how much a Gemini designer thinks (billed as output): low unless said
//   --label <text>           a name for the output folder
// Output: bench-out/live/<time>-<label>/ with report.json (costs, counts, replies), transcript.json (what was sent to
// the model and what it answered, pictures left out), before.jpg and after-N.jpg.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep } from './harness.mjs';

const SITES = {
  wikipedia: 'https://en.wikipedia.org/wiki/Cat',
  youtube: 'https://www.youtube.com/results?search_query=lofi+music',
  twitch: 'https://www.twitch.tv/directory',
  github: 'https://github.com/microsoft/vscode',
  news: 'https://www.bbc.com/news',
  hackernews: 'https://news.ycombinator.com/',
  mdn: 'https://developer.mozilla.org/en-US/docs/Web/CSS/grid',
  stackoverflow: 'https://stackoverflow.com/questions/tagged/javascript',
  imdb: 'https://www.imdb.com/chart/top/',
  guardian: 'https://www.theguardian.com/international',
  duckduckgo: 'https://duckduckgo.com/?q=desk+lamp',
  npm: 'https://www.npmjs.com/package/react',
  craigslist: 'https://sfbay.craigslist.org/search/sss?query=lamp',
  etsy: 'https://www.etsy.com/search?q=desk+lamp',
  ebay: 'https://www.ebay.com/sch/i.html?_nkw=desk+lamp',
  docs: 'https://react.dev/learn',
};

const argv = process.argv.slice(2);
const all = (name) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] !== undefined ? [argv[i + 1]] : []));
const one = (name, usual) => all(name).at(-1) ?? usual;
const prompts = all('prompt');
const site = one('site', '');
const url = SITES[site] ?? (/^https?:\/\//.test(site) ? site : '');
if (!url || !prompts.length) {
  console.log(`Usage: node scripts/e2e/live.mjs --site <${Object.keys(SITES).join('|')}|url> --prompt "<text>" [--prompt "<follow-up>"] [--designer model] [--reviewer model|off] [--max-usd 0.6] [--looks 2] [--level 2] [--cap 10] [--label name]`);
  process.exit(2);
}
const provider = (model) => (model === 'mock' ? 'mock' : /^claude/.test(model) ? 'anthropic' : /^gemini/.test(model) ? 'gemini' : /^gpt-/.test(model) ? 'openai' : null);
// --illustrator <model>: that model draws the pictures (Settings: the illustrator)
const illustratorModel = one('illustrator', '');
// --adapt-to <site>: after the design is made, the tab goes to that site and "Adapt to this site" is asked there
const adaptTo = one('adapt-to', '');
const designerModel = one('designer', 'gemini-3.8-flash');
const reviewerModel = one('reviewer', 'off');
const maxUsd = Number(one('max-usd', '0.6'));
const cap = Number(one('cap', '10'));
const looks = Number(one('looks', '2'));
// --images: the designer may also have pictures painted by the image model (OpenAI; key in openai.key or openai.key.txt)
const images = argv.includes('--images');
const level = Number(one('level', '2'));
if (!provider(designerModel) || (reviewerModel !== 'off' && !provider(reviewerModel)) || !(maxUsd > 0) || !(cap > 0)) {
  console.log('BLOCKED: a model must start with gemini or claude (or be "mock"); --max-usd and --cap must be above 0.');
  process.exit(2);
}

// ---- keys and the spend record, outside the repo
const HOME = path.join(os.homedir(), '.webwhimsy');
const keyOf = (name) => {
  try {
    return fs.readFileSync(path.join(HOME, `${name}.key`), 'utf8').trim();
  } catch {
    return '';
  }
};
const needs = new Set([provider(designerModel), reviewerModel === 'off' ? null : provider(reviewerModel), illustratorModel ? provider(illustratorModel) : null].filter((p) => p && p !== 'mock'));
const keys = { gemini: needs.has('gemini') ? keyOf('gemini') : '', anthropic: needs.has('anthropic') ? keyOf('anthropic') : '', openai: images || needs.has('openai') ? keyOf('openai') || (fs.existsSync(path.join(HOME, 'openai.key.txt')) ? fs.readFileSync(path.join(HOME, 'openai.key.txt'), 'utf8').trim() : '') : '' };
if (images && !keys.openai && !argv.includes('--online')) {
  console.log('BLOCKED: --images needs the OpenAI key in ' + path.join(HOME, 'openai.key'));
  process.exit(2);
}
// --online: through our server, signed in as the account in account.txt (email, then password, on two lines). The
// extension must be the online test build: WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
const online = argv.includes('--online');
const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
let account = null;
if (online) {
  const file = path.join(HOME, 'account.txt');
  const [email, password] = (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').split(/\r?\n/).map((l) => l.trim());
  if (!email || !password) {
    console.log(`BLOCKED: --online needs the account in ${file} (email, then password, on two lines).`);
    process.exit(2);
  }
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const got = await res.json().catch(() => ({}));
  if (!res.ok || !got.refreshToken) {
    console.log(`BLOCKED: signing in as the account in account.txt failed (${got?.error?.message ?? res.status}).`);
    process.exit(2);
  }
  account = { uid: got.localId, email: got.email, refreshToken: got.refreshToken };
  needs.clear(); // (the server holds the keys)
}
for (const p of needs) {
  if (!keys[p]) {
    console.log(`BLOCKED: no key for ${p}. Put it, on one line, in ${path.join(HOME, `${p}.key`)} (not in the chat, not in the repo).`);
    process.exit(2);
  }
}
const SPEND = path.join(HOME, 'spend.json');
const readSpend = () => {
  try {
    return JSON.parse(fs.readFileSync(SPEND, 'utf8'));
  } catch {
    return {};
  }
};
const spentBefore = readSpend();
// the most this run could add to a model: every prompt at its limit (the reviewer's share comes out of the same limit)
for (const model of [designerModel, reviewerModel].filter((m) => m !== 'off' && m !== 'mock')) {
  const worst = (spentBefore[model] ?? 0) + maxUsd * prompts.length;
  if (worst > cap) {
    console.log(`BLOCKED: ${model} has used $${(spentBefore[model] ?? 0).toFixed(4)} of its $${cap} cap, and this run could add $${(maxUsd * prompts.length).toFixed(2)}.`);
    process.exit(2);
  }
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = path.join('bench-out', 'live', `${stamp}-${one('label', `${site.replace(/[^a-z0-9]+/gi, '-').slice(0, 30)}-${designerModel}`)}`);
fs.mkdirSync(OUT, { recursive: true });

const { page, panel, worker, tabId, done } = await launch({ pages: { '/': '<!doctype html><title>start</title><p>start</p>' }, port: Number(process.env.LIVE_PORT) || 9351 });
const say = (line) => console.log(line);

try {
  // ---- the keys, into the extension's own key store (as its Settings would), for this throwaway profile only
  // (--pipeline classic: the pipeline from before the engine, with the designer model as the model in Settings)
  const classic = one('pipeline', 'engine') === 'classic';
  if (account) {
    // signed in, as the website's sign-in would leave it (src/shared/accountSecrets.ts)
    await panel.run(`new Promise((res, rej) => { const o = indexedDB.open('whimsyweb-account', 1); o.onupgradeneeded = () => o.result.createObjectStore('account'); o.onerror = () => rej(o.error); o.onsuccess = () => { const db = o.result; const tx = db.transaction('account', 'readwrite'); tx.objectStore('account').put(${JSON.stringify(account)}, 'me'); tx.oncomplete = () => (db.close(), res(true)); tx.onerror = () => rej(tx.error); }; })`);
    say(`signed in as ${account.email.replace(/^(.).*@/, '$1…@')}`);
  }
  const put = Object.fromEntries([['geminiKey', keys.gemini], ['apiKey', keys.anthropic], ['openaiKey', keys.openai]].filter(([, v]) => v));
  if (Object.keys(put).length) {
    await panel.run(`new Promise((res, rej) => { const o = indexedDB.open('whimsyweb', 1); o.onupgradeneeded = () => o.result.createObjectStore('secrets'); o.onerror = () => rej(o.error); o.onsuccess = () => { const db = o.result; const tx = db.transaction('secrets', 'readwrite'); const s = tx.objectStore('secrets'); const g = s.get('keys'); g.onsuccess = () => s.put(Object.assign({}, g.result || {}, ${JSON.stringify(put)}), 'keys'); tx.oncomplete = () => (db.close(), res(true)); tx.onerror = () => rej(tx.error); }; })`);
  }
  const reviewer = reviewerModel === 'off' ? { provider: 'off', model: '' } : { provider: provider(reviewerModel), model: reviewerModel };
  const designer = designerModel === 'mock' ? { provider: 'mock', model: 'mock-designer' } : { provider: provider(designerModel), model: designerModel };
  if (illustratorModel) await panel.run(`chrome.storage.local.get('settings').then((s) => chrome.storage.local.set({ settings: { ...(s.settings || {}), artModel: ${JSON.stringify(illustratorModel)} } })).then(() => 'ok')`);
  if (classic) await panel.run(`chrome.storage.local.get('settings').then((s) => chrome.storage.local.set({ settings: { ...(s.settings || {}), model: ${JSON.stringify(designerModel)} } })).then(() => 'ok')`);
  await panel.run(`chrome.storage.local.set({ engine: ${JSON.stringify({ enabled: !classic, designer, reviewer, reviewConsent: reviewer.provider !== 'off', reviewAt: one('review-at', 'stages'), limits: { maxSessionUsd: maxUsd, maxPrimaryScreenshots: looks }, thinking: one('thinking', 'low') })} })`);

  // ---- what goes to the model and what comes back, read from the worker's own network (bodies only: never a header)
  const calls = new Map();
  const AI = /generativelanguage\.googleapis\.com|api\.anthropic\.com|api\.openai\.com|cloudfunctions\.net\/api\/ai\//;
  const lean = (v) => (Array.isArray(v) ? v.map(lean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, (k === 'data' || k === 'b64_json') && typeof x === 'string' && x.length > 400 ? `(${x.length} characters of picture left out)` : lean(x)])) : v);
  /** A streamed Claude reply (server-sent events) as one record: what it used, the tools it called, how much it wrote. */
  const claudeStream = (text) => {
    const usage = {};
    const calls = [];
    let words = 0;
    let stop = '';
    let written = '';
    for (const line of text.split('\n')) {
      if (!line.startsWith('data:')) continue;
      let e;
      try {
        e = JSON.parse(line.slice(5));
      } catch {
        continue;
      }
      if (e.type === 'message_start') Object.assign(usage, e.message?.usage ?? {});
      else if (e.type === 'message_delta') {
        Object.assign(usage, e.usage ?? {});
        stop = e.delta?.stop_reason ?? stop;
      } else if (e.type === 'content_block_start' && e.content_block?.type === 'tool_use') calls.push({ name: e.content_block.name, chars: 0, json: '' });
      else if (e.type === 'content_block_delta' && e.delta?.type === 'input_json_delta' && calls.length) {
        calls[calls.length - 1].chars += (e.delta.partial_json ?? '').length;
        calls[calls.length - 1].json += e.delta.partial_json ?? '';
      } else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
        words += (e.delta.text ?? '').length;
        written += e.delta.text ?? '';
      }
    }
    // (what it wrote and what it called, as Gemini's answers are kept: a design's CSS is in its text)
    for (const c of calls) {
      try {
        c.input = c.json ? JSON.parse(c.json) : {};
      } catch {
        c.input = {};
      }
      delete c.json;
    }
    return { claude: true, usage, calls, words, stop, text: written };
  };
  /** A streamed Gemini reply (server-sent events) as the whole answer would be: its text joined, its calls, the last usage. */
  const geminiStream = (text) => {
    const parts = [];
    let usageMetadata;
    let finishReason;
    for (const line of text.split('\n')) {
      if (!line.startsWith('data:')) continue;
      let d;
      try {
        d = JSON.parse(line.slice(5));
      } catch {
        continue;
      }
      usageMetadata = d.usageMetadata ?? usageMetadata;
      const cand = d.candidates?.[0];
      finishReason = cand?.finishReason ?? finishReason;
      for (const p of cand?.content?.parts ?? []) {
        const last = parts[parts.length - 1];
        if (typeof p.text === 'string' && !p.functionCall && last && typeof last.text === 'string' && !last.functionCall && !!last.thought === !!p.thought) last.text += p.text;
        else parts.push({ ...p });
      }
    }
    return lean({ streamed: true, candidates: [{ content: { parts }, finishReason }], usageMetadata });
  };
  /** A streamed OpenAI reply (Responses API): the finished response its last event carries, as a Claude record is kept. */
  const openaiStream = (text) => {
    let done = null;
    for (const line of text.split('\n')) {
      if (!line.startsWith('data:')) continue;
      try {
        const e = JSON.parse(line.slice(5));
        if (e.type === 'response.completed' || e.type === 'response.incomplete') done = e.response;
      } catch {
        /* not a whole event */
      }
    }
    const items = done?.output ?? [];
    const written = items.flatMap((o) => o.content ?? []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
    const calls = items.filter((o) => o.type === 'function_call').map((o) => {
      let input = {};
      try {
        input = JSON.parse(o.arguments ?? '{}');
      } catch {
        /* kept empty */
      }
      return { name: o.name, chars: (o.arguments ?? '').length, input };
    });
    return { openai: true, usage: done?.usage ?? {}, calls, words: written.length, stop: done?.status ?? '', text: written };
  };
  const parse = (text) => {
    try {
      return lean(JSON.parse(text));
    } catch {
      const raw = String(text ?? '');
      if (/^event: /m.test(raw) && raw.includes('message_start')) return claudeStream(raw);
      if (/^data: /m.test(raw) && raw.includes('"candidates"')) return geminiStream(raw);
      if (/^event: response\./m.test(raw)) return openaiStream(raw);
      return raw.slice(0, 4000);
    }
  };
  await worker.cmd('Network.enable', { maxPostDataSize: 4_000_000 });
  worker.on((d) => {
    if (d.method === 'Network.requestWillBeSent' && AI.test(d.params.request.url)) {
      calls.set(d.params.requestId, { at: Date.now(), url: d.params.request.url.split('?')[0], sent: d.params.request.postData ?? null, hasBody: d.params.request.hasPostData });
    } else if (d.method === 'Network.responseReceived' && calls.has(d.params.requestId)) {
      calls.get(d.params.requestId).status = d.params.response.status;
    } else if (d.method === 'Network.loadingFinished' && calls.has(d.params.requestId)) {
      const c = calls.get(d.params.requestId);
      c.ms = Date.now() - c.at;
      c.pending = (async () => {
        if (c.sent === null && c.hasBody) c.sent = (await worker.cmd('Network.getRequestPostData', { requestId: d.params.requestId })).result?.postData ?? null;
        c.got = (await worker.cmd('Network.getResponseBody', { requestId: d.params.requestId })).result?.body ?? null;
      })();
    }
  });

  // ---- the page
  await page.cmd('Page.navigate', { url });
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    if ((await page.run('document.readyState').catch(() => '')) === 'complete') break;
  }
  await sleep(5000);
  // ---- what a site puts over itself on arrival (a cookie notice, a sign-up prompt, an advert): a person has clicked
  // these away before asking for a design, so the run does too, and says so when something still covers the page
  const DISMISS = `(() => {
    const words = /^(close|dismiss|no,? thanks?|maybe later|not now|got it|ok(ay)?|i agree|agree|accept( all)?( cookies)?|allow all|reject all|necessary cookies only|continue without (accepting|agreeing)|skip|×|✕)$/i;
    const floats = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky' || n.getAttribute('role') === 'dialog' || n.tagName === 'DIALOG') return true; } return false; };
    const done = [];
    for (const el of document.querySelectorAll('button, [role="button"], a')) {
      if (done.length >= 4) break;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > innerHeight) continue;
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40);
      // (also a banner in the flow of the page that calls itself one: a fundraiser, a notice)
      const banner = !!el.closest('[id*="banner" i], [class*="banner" i], [id*="notice" i], [class*="notice" i], [id*="frb" i], [class*="frb" i]');
      if (!words.test(label) || !(floats(el) || banner)) continue;
      el.click();
      done.push(label);
    }
    return JSON.stringify(done);
  })()`;
  const OVERLAY = `(() => {
    const seen = new Map();
    for (const [x, y] of [[0.5, 0.5], [0.25, 0.4], [0.75, 0.4], [0.5, 0.75], [0.3, 0.9]]) {
      for (let n = document.elementFromPoint(innerWidth * x, innerHeight * y); n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        if (getComputedStyle(n).position !== 'fixed') continue;
        const r = n.getBoundingClientRect();
        if (r.width * r.height > innerWidth * innerHeight * 0.2 && r.height > innerHeight * 0.25) seen.set(n, (seen.get(n) || 0) + 1);
      }
    }
    const top = [...seen].sort((a, b) => b[1] - a[1])[0];
    if (!top) return '';
    const el = top[0]; const r = el.getBoundingClientRect();
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60) + '"';
  })()`;
  const dismissed = [];
  let overlay = '';
  for (let round = 0; round < 3; round++) {
    dismissed.push(...JSON.parse(await page.run(DISMISS).catch(() => '[]')));
    await sleep(1500);
    overlay = await page.run(OVERLAY).catch(() => '');
    if (!overlay) break;
    await sleep(4000);
  }
  if (dismissed.length) say(`clicked away: ${dismissed.join(', ')}`);
  if (overlay) say(`STILL OVER THE PAGE: ${overlay}`);
  const shot = async (name) => {
    // (the arrival view is what is compared: a page found scrolled is said so, and put back to the top)
    const y = Number(await page.run('Math.round(scrollY)').catch(() => 0)) || 0;
    if (y > 4) {
      say(`THE PAGE WAS SCROLLED (${y}px down) when "${name}" was taken: put back to the top for the picture`);
      await page.run('scrollTo(0, 0)').catch(() => undefined);
      await sleep(600);
    }
    const r = await page.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 70 }).catch(() => null);
    if (r?.result?.data) fs.writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(r.result.data, 'base64'));
    // (and a half-size copy: quicker to look through many runs)
    const small = await page.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: 1283, height: 809, scale: 0.5 } }).catch(() => null);
    if (small?.result?.data) fs.writeFileSync(path.join(OUT, `${name}-small.jpg`), Buffer.from(small.result.data, 'base64'));
  };
  const state = () => page.run(`JSON.stringify({ href: location.href, title: document.title.slice(0, 80), wide: document.documentElement.scrollWidth - innerWidth, marks: document.querySelectorAll('[data-ww-e]').length, bg: getComputedStyle(document.body).backgroundColor })`).then(JSON.parse);
  const before = await state();
  say(`page: ${before.href} "${before.title}"`);
  say(`designer ${designer.provider}:${designer.model}, reviewer ${reviewer.provider === 'off' ? 'off' : `${reviewer.provider}:${reviewer.model}`}, at most $${maxUsd} a request`);
  await shot('before');
  page.errors.length = 0;
  await page.cmd('Runtime.enable');

  const report = { at: new Date().toISOString(), url, designer, reviewer, level, maxUsd, looks, before, dismissed, overlay, turns: [] };
  let convo = '';
  for (const [i, prompt] of prompts.entries()) {
    const t0 = Date.now();
    // when the page first shows the design while it is written, and when the saved design; one picture on the way
    const seen = { live: 0, saved: 0, during: false };
    const before = await page.run(`document.querySelector('style[data-whimsyweb]')?.textContent.length ?? 0`).catch(() => 0);
    let watching = true;
    const watch = (async () => {
      while (watching) {
        const now = await page.run(`JSON.stringify([!!document.getElementById('ww-live-style'), document.querySelector('style[data-whimsyweb]')?.textContent.length ?? 0])`).then(JSON.parse, () => [false, before]);
        if (now[0] && !seen.live) seen.live = Date.now() - t0;
        if (now[1] !== before && !seen.saved) seen.saved = Date.now() - t0;
        if (seen.live && !seen.during && Date.now() - t0 - seen.live > 4000 && now[0]) {
          seen.during = true;
          await shot(`during-${i + 1}`).catch(() => undefined);
        }
        await sleep(250);
      }
    })();
    const out = await panel
      .run(`(async () => {
        const r = await chrome.runtime.sendMessage({ type: 'ww:generate', tabId: ${tabId}, prompt: ${JSON.stringify(prompt)}, scope: 'page', requestId: 'live-${stamp}-${i + 1}', level: ${level}${images ? ', illustrations: true' : ''}${convo ? `, conversationId: '${convo}'` : ''} }).catch((e) => ({ ok: false, error: String(e) }));
        await new Promise((res) => setTimeout(res, 400));
        const s = await chrome.storage.local.get('engineLedger');
        const messages = r && r.conversation ? r.conversation.messages : [];
        return JSON.stringify({ ok: !!(r && r.ok), error: r && r.error, convo: r && r.conversation && r.conversation.id, name: r && r.design && r.design.name, edits: r && r.design && r.design.edits ? r.design.edits.length : 0, reply: messages.length ? messages.at(-1).text : '', cost: messages.length ? messages.at(-1).cost || null : null, ledger: (s.engineLedger || []).at(-1) || null });
      })()`)
      .then(JSON.parse);
    watching = false;
    await watch;
    say(`  the page first changed after ${seen.live ? (seen.live / 1000).toFixed(1) + ' s (while it was being written)' : seen.saved ? (seen.saved / 1000).toFixed(1) + ' s (when it was saved)' : '?'}${seen.live && seen.saved ? `; the saved design showed after ${(seen.saved / 1000).toFixed(1)} s` : ''}`);
    convo = out.convo || convo;
    await sleep(1500);
    await shot(`after-${i + 1}`);
    const requests = out.ledger?.requests ?? [];
    // (the engine's ledger when there is one; otherwise what the extension saved with the reply: the classic pipeline)
    const usd = requests.length ? requests.reduce((n, r) => n + (r.usd ?? 0), 0) : out.cost ? out.cost.llm + out.cost.image : 0;
    const turn = { prompt, ok: out.ok, error: out.error, seconds: (Date.now() - t0) / 1000, design: out.name, edits: out.edits, reply: out.reply, usd, outcome: out.ledger?.outcome, firstPreviewMs: out.ledger?.firstPreviewMs, counters: out.ledger?.counters, requests, page: await state(), pageErrors: page.errors.splice(0) };
    report.turns.push(turn);
    say(`\n"${prompt}" -> ${out.ok ? 'done' : 'FAILED'} in ${turn.seconds.toFixed(1)}s, ${requests.length} requests, $${usd.toFixed(4)}${out.error ? `\n  error: ${out.error}` : ''}`);
    for (const r of requests) say(`  ${r.role} ${r.model} ${r.status} ${r.ms}ms $${(r.usd ?? 0).toFixed(4)}${r.assumed ? ' (assumed)' : ''} ${JSON.stringify(r.usage)}`);
    if (out.ledger) say(`  outcome ${turn.outcome}; first change after ${turn.firstPreviewMs ?? '-'}ms; ${JSON.stringify(Object.fromEntries(Object.entries(turn.counters).filter(([, v]) => v)))}`);
    say(`  design "${turn.design ?? ''}" with ${turn.edits} edits; page marks ${turn.page.marks}, sideways scroll ${turn.page.wide > 0 ? `${turn.page.wide}px` : 'none'}, ${turn.pageErrors.length} page errors`);
    if (out.cost) say(`  cost saved with the reply: AI $${out.cost.llm.toFixed(4)} + images $${out.cost.image.toFixed(4)} (${out.cost.model || '?'}, ${out.cost.arch || '?'})`);
    say(`  reply: ${String(turn.reply).split('\n').join(' / ').slice(0, 600)}`);
  }

  // ---- "Adapt to this page": the same tab on another site, asked to take the look of the design just made
  if (adaptTo) {
    const there = SITES[adaptTo] ?? (/^https?:\/\//.test(adaptTo) ? adaptTo : '');
    if (!there) throw new Error('--adapt-to: no such site');
    await page.cmd('Page.navigate', { url: there });
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      if ((await page.run('document.readyState').catch(() => '')) === 'complete') break;
    }
    await sleep(5000);
    await shot('adapt-before');
    const t0 = Date.now();
    const out = await panel
      .run(`(async () => {
        const all = await chrome.storage.local.get(null);
        const src = Object.entries(all).filter(([k, v]) => k.startsWith('site:') && Array.isArray(v) && v.length).map(([, v]) => v[0])[0];
        if (!src) return JSON.stringify({ ok: false, error: 'no design to adapt' });
        const r = await chrome.runtime.sendMessage({ type: 'ww:generate', tabId: ${tabId}, prompt: 'Give this site the look of “' + src.name + '”.', scope: 'site', requestId: 'live-${stamp}-adapt', level: 1, adapt: { host: src.host, id: src.id } }).catch((e) => ({ ok: false, error: String(e) }));
        const messages = r && r.conversation ? r.conversation.messages : [];
        return JSON.stringify({ ok: !!(r && r.ok), error: r && r.error, from: src.name, name: r && r.design && r.design.name, level: r && r.design && r.design.level, reply: messages.length ? messages.at(-1).text : '', cost: messages.length ? messages.at(-1).cost || null : null });
      })()`)
      .then(JSON.parse);
    await sleep(1500);
    await shot('adapted');
    const usd = out.cost ? out.cost.llm + out.cost.image : 0;
    report.adapt = { to: there, ok: out.ok, error: out.error, from: out.from, design: out.name, level: out.level, seconds: (Date.now() - t0) / 1000, usd, reply: out.reply };
    say(`\nadapted "${out.from}" to ${adaptTo} -> ${out.ok ? 'done' : 'FAILED'} in ${report.adapt.seconds.toFixed(1)}s, ${usd.toFixed(4)}, as "${out.name ?? ''}" at level ${out.level ?? '?'}${out.error ? `\n  error: ${out.error}` : ''}`);
  }

  // ---- write it down
  await Promise.all([...calls.values()].map((c) => c.pending));
  const transcript = [...calls.values()].map((c) => ({ url: c.url, status: c.status, ms: c.ms, sent: parse(c.sent), got: parse(c.got) }));
  const leaked = Object.values(keys).filter((k) => k && (JSON.stringify(transcript).includes(k) || JSON.stringify(report).includes(k)));
  if (leaked.length) throw new Error('a key was found in what would be written: nothing was written');
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(OUT, 'transcript.json'), JSON.stringify(transcript, null, 2));

  const spend = readSpend();
  for (const t of report.turns) for (const r of t.requests) if (r.provider !== 'mock') spend[r.model] = (spend[r.model] ?? 0) + (r.usd ?? 0);
  if (needs.size) {
    fs.mkdirSync(HOME, { recursive: true });
    fs.writeFileSync(SPEND, JSON.stringify(spend, null, 2));
  }
  const total = report.turns.reduce((n, t) => n + t.usd, 0);
  say(`\ntotal $${total.toFixed(4)}; so far per model: ${Object.entries(spend).map(([m, v]) => `${m} $${v.toFixed(4)}`).join(', ') || 'nothing'} (cap $${cap} each)`);
  say(`written: ${OUT}`);
  await done(report.turns.every((t) => t.ok) ? 0 : 1);
} catch (e) {
  console.log('FAIL the run broke off:', e && e.message);
  await done(1);
}
