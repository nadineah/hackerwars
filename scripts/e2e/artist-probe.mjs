// Which model draws best, across providers? The same subjects are asked of each model straight at its provider, with
// the keys in %USERPROFILE%\.webwhimsy (gemini.key, openai.key.txt; never printed), using the illustrator's
// instructions: for models our server does not carry yet. Claude models go through our server (signed in from
// account.txt). A drawing already made under the same tag is kept, so a run can be widened without paying twice. Each drawing is saved with what it cost and how
// long it took; one sheet per subject is photographed in the test browser.
// Run: node scripts/e2e/artist-probe.mjs [--tag name] [model[@effort] ...]
//   e.g. node scripts/e2e/artist-probe.mjs claude-sonnet-5-5@low gemini-helium@low gpt-6.2-sol@low
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep } from './harness.mjs';

const args = process.argv.slice(2);
const tagAt = args.indexOf('--tag');
const TAG = tagAt >= 0 ? args.splice(tagAt, 2)[1] : 'artists';
const ARMS = (args.length ? args : ['claude-sonnet-5-5@low', 'claude-haiku-5-5@medium', 'gemini-helium@low', 'gemini-helium@medium', 'gpt-6.2-sol@low', 'gpt-6.1-terra@low', 'gpt-6-luna@low']).map((a) => {
  const [model, effort = 'low'] = a.split('@');
  return { model, effort, label: `${model} (${effort})` };
});
/** Dollars per million tokens, in and out (third-party trackers, December 2026; Terra's split is an estimate). */
const PRICE = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5], 'gemini-3.8-flash': [0.75, 3.75], 'gemini-helium': [1.5, 7.5], 'gpt-6.2-sol': [2, 10], 'gpt-6.1-terra': [1, 5], 'gpt-6-luna': [0.1, 0.5] };
const SUBJECTS = [
  { name: 'sea', prompt: 'a banner of an underwater scene: a small submarine, two jellyfish, coral and seaweed on a sandy floor, a few fish', w: 800, h: 200, bg: '#eaf6fb', concept: 'under the sea' },
  { name: 'cat', prompt: 'a sleeping cat curled on a cushion, with a teacup and a few daisies beside it', w: 320, h: 220, bg: '#fbf6ec', concept: 'cozy cottagecore' },
  { name: 'forest', prompt: 'an enchanted forest canopy banner: tree trunks at both sides, hanging vines, mushrooms and fireflies', w: 800, h: 180, bg: '#eef3ea', concept: 'enchanted forest' },
  { name: 'night', prompt: 'a moonlit pine forest banner: a full moon, layered pines, a small cabin with a lit window, fireflies and glowing mushrooms', w: 800, h: 200, bg: '#0f1a17', concept: 'dark enchanted forest' },
  { name: 'city', prompt: 'a retro neon city skyline banner at dusk: towers with lit windows, a monorail, a big setting sun with stripes, palm trees', w: 800, h: 200, bg: '#1a1030', concept: 'synthwave' },
];
const SYSTEM = 'You are an illustrator who writes SVG by hand.';
const ask = (s) => `Draw this as an SVG illustration: ${s.prompt}\nIt is shown on a web page coloured ${s.bg}, about ${s.w}px wide (viewBox 0 0 ${s.w} ${s.h}). For context, the site's theme is "${s.concept}".\nA detailed, charming illustration, not an icon; transparent background; no text. Put each part of the subject in its own <g id="…"> with a plain name (teapot, cup, steam), so a part can be changed later. Reply with the SVG only.`;

const key = (f) => fs.readFileSync(path.join(os.homedir(), '.webwhimsy', f), 'utf8').trim();
const json = async (url, headers, body) => {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(d).slice(0, 240)}`);
  return d;
};

const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
let signedIn;
/** Our server, signed in as the account in account.txt (once). */
async function viaServer(route, body) {
  signedIn ??= (async () => {
    const [email, password] = key('account.txt').split(/\r?\n/).map((l) => l.trim());
    const d = await json(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, {}, { email, password, returnSecureToken: true });
    return d.idToken;
  })();
  return json(`https://us-central1-web-whimsy.cloudfunctions.net/api${route}`, { authorization: `Bearer ${await signedIn}` }, body);
}

async function draw(arm, s) {
  const started = Date.now();
  let text = '', input = 0, output = 0;
  if (arm.model.startsWith('gemini')) {
    const d = await json(`https://generativelanguage.googleapis.com/v1beta/models/${arm.model}:generateContent`, { 'x-goog-api-key': key('gemini.key') }, { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: ask(s) }] }], generationConfig: { maxOutputTokens: 16000, thinkingConfig: { thinkingLevel: arm.effort } } });
    text = (d.candidates?.[0]?.content?.parts ?? []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
    input = d.usageMetadata?.promptTokenCount ?? 0;
    output = (d.usageMetadata?.candidatesTokenCount ?? 0) + (d.usageMetadata?.thoughtsTokenCount ?? 0);
  } else if (arm.model.startsWith('claude')) {
    const d = await viaServer('/ai/messages', { model: arm.model, max_tokens: 12000, system: SYSTEM, messages: [{ role: 'user', content: ask(s) }], output_config: { effort: arm.effort } });
    text = (d.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    input = d.usage?.input_tokens ?? 0;
    output = d.usage?.output_tokens ?? 0;
  } else {
    const body = { model: arm.model, instructions: SYSTEM, input: ask(s), max_output_tokens: 16000, reasoning: { effort: arm.effort } };
    const headers = { authorization: `Bearer ${key('openai.key.txt')}` };
    // (a model that takes no reasoning setting is asked again without one)
    const d = await json('https://api.openai.com/v1/responses', headers, body).catch((e) => (/reasoning/i.test(String(e)) ? json('https://api.openai.com/v1/responses', headers, { ...body, reasoning: undefined }) : Promise.reject(e)));
    text = (d.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
    input = d.usage?.input_tokens ?? 0;
    output = d.usage?.output_tokens ?? 0;
  }
  const svg = /<svg[\s\S]*<\/svg>/i.exec(text)?.[0] ?? '';
  const [pin, pout] = PRICE[arm.model] ?? [0, 0];
  return { svg, seconds: (Date.now() - started) / 1000, usd: (input * pin + output * pout) / 1e6, output };
}

const OUT = path.join('bench-out', 'illustrator', TAG);
fs.mkdirSync(OUT, { recursive: true });
const cells = [];
const before = fs.existsSync(path.join(OUT, 'results.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'), 'utf8')) : [];
/** A drawing made in an earlier run under this tag. */
const kept = (arm, s) => {
  const was = before.find((b) => b.subject === s.name && b.model === arm.model && b.effort === arm.effort && b.chars > 0);
  const file = path.join(OUT, `${s.name}-${arm.model}-${arm.effort}.svg`);
  return was && fs.existsSync(file) ? { svg: fs.readFileSync(file, 'utf8'), seconds: was.seconds, usd: was.usd, output: was.tokens } : null;
};
for (const s of SUBJECTS) {
  // (every model at once on a subject: they do not wait on each other)
  const drawn = await Promise.all(ARMS.map((arm) => kept(arm, s) ?? draw(arm, s).catch((e) => ({ svg: '', seconds: 0, usd: 0, output: 0, error: String(e).slice(0, 200) }))));
  drawn.forEach((r, i) => {
    const arm = ARMS[i];
    fs.writeFileSync(path.join(OUT, `${s.name}-${arm.model}-${arm.effort}.svg`), r.svg);
    console.log(`${s.name.padEnd(7)} ${arm.label.padEnd(30)} ${String(r.svg.length).padStart(6)} ch ${String(r.output).padStart(6)} tok ${r.seconds.toFixed(1).padStart(6)} s  $${r.usd.toFixed(4)}${r.svg ? '' : `  NO DRAWING ${r.error ?? ''}`}`);
    cells.push({ s, arm, ...r });
  });
}
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(cells.map((c) => ({ subject: c.s.name, model: c.arm.model, effort: c.arm.effort, chars: c.svg.length, tokens: c.output, seconds: c.seconds, usd: c.usd, error: c.error })), null, 1));
console.log('\nPER MODEL (mean of its drawings)');
for (const arm of ARMS) {
  const mine = cells.filter((c) => c.arm === arm && c.svg);
  const mean = (f) => (mine.length ? mine.reduce((a, c) => a + f(c), 0) / mine.length : 0);
  console.log(`  ${arm.label.padEnd(30)} ${mine.length}/${SUBJECTS.length} drawn  $${mean((c) => c.usd).toFixed(4)}  ${mean((c) => c.seconds).toFixed(0)} s  ${Math.round(mean((c) => c.svg.length))} ch`);
}

const page = (s) => `<!doctype html><meta charset="utf-8"><title>${s.name}</title><style>body{margin:14px;font:13px system-ui;background:#fff;color:#222}h2{margin:0 0 10px;font-size:15px}.row{display:grid;grid-template-columns:repeat(${s.w > 400 ? 3 : 4},max-content);gap:12px}figure{margin:0;border:1px solid #ddd;border-radius:8px;padding:8px;background:${s.bg}}figcaption{margin-top:6px;font-size:12px;color:${s.bg < '#8' ? '#ddd' : '#444'}}img{display:block}</style><h2>${s.prompt}</h2><div class="row">${cells.filter((c) => c.s === s).map((c) => `<figure><img width="${Math.round(s.w * (s.w > 400 ? 0.55 : 0.95))}" height="${Math.round(s.h * (s.w > 400 ? 0.55 : 0.95))}" src="data:image/svg+xml;base64,${Buffer.from(c.svg || '<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}"><figcaption>${c.arm.label} · ${c.seconds.toFixed(0)} s · $${c.usd.toFixed(3)}</figcaption></figure>`).join('')}</div>`;
const pages = { '/': '<!doctype html><title>start</title>' };
for (const s of SUBJECTS) pages[`/${s.name}`] = page(s);
const { page: tab, SITE, done } = await launch({ pages, port: 9357 });
try {
  await tab.cmd('Emulation.setDeviceMetricsOverride', { width: 1420, height: 620, deviceScaleFactor: 1, mobile: false });
  for (const s of SUBJECTS) {
    await tab.cmd('Page.navigate', { url: `${SITE}/${s.name}` });
    await sleep(1800);
    const shot = await tab.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 84, captureBeyondViewport: true });
    fs.writeFileSync(path.join(OUT, `sheet-${s.name}.jpg`), Buffer.from(shot.result.data, 'base64'));
  }
  console.log(`sheets: ${OUT}`);
} finally {
  await done(0);
}
