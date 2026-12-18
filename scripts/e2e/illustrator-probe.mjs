// Which model draws best when a picture gets a request of its own? The same subjects are asked of each model through
// our server (signed in from %USERPROFILE%\.webwhimsy\account.txt), with the illustrator's instructions the design
// engine used; each drawing is saved, with what it cost and how long it took, and all of them are put on one sheet
// (a picture of it is taken in the test browser). A cent or two a drawing on Gemini and Sonnet, far less on Haiku.
// Run: node scripts/e2e/illustrator-probe.mjs [--low] [model ...]      (build first, as for live.mjs; the sheet needs the test browser)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep } from './harness.mjs';

const EFFORT = process.argv.includes('--low') ? 'low' : 'medium';
const MODELS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!MODELS.length) MODELS.push('claude-haiku-5-5', 'gemini-3.8-flash', 'claude-sonnet-5-5');
const PRICE = { 'gemini-3.8-flash': [0.75, 3.75], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
const SUBJECTS = [
  { name: 'sea', prompt: 'a banner of an underwater scene: a small submarine, two jellyfish, coral and seaweed on a sandy floor, a few fish', w: 800, h: 200, bg: '#eaf6fb', concept: 'under the sea' },
  { name: 'cat', prompt: 'a sleeping cat curled on a cushion, with a teacup and a few daisies beside it', w: 320, h: 220, bg: '#fbf6ec', concept: 'cozy cottagecore' },
  { name: 'forest', prompt: 'an enchanted forest canopy banner: tree trunks at both sides, hanging vines, mushrooms and fireflies', w: 800, h: 180, bg: '#eef3ea', concept: 'enchanted forest' },
];
const SYSTEM = 'You are an illustrator who writes SVG by hand.';
const ask = (s) => `Draw this as an SVG illustration: ${s.prompt}\nIt is shown on a web page coloured ${s.bg}, about ${s.w}px wide (viewBox 0 0 ${s.w} ${s.h}). For context, the site's theme is "${s.concept}".\nA detailed, charming illustration, not an icon; transparent background; no text. Put each part of the subject in its own <g id="…"> with a plain name (teapot, cup, steam), so a part can be changed later. Reply with the SVG only.`;

const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
const API = 'https://us-central1-web-whimsy.cloudfunctions.net/api';
const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
const signIn = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
if (!signIn.idToken) throw new Error('could not sign in with account.txt');
const post = (route, body) => fetch(`${API}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signIn.idToken}` }, body: JSON.stringify(body) });

async function draw(model, s) {
  const started = Date.now();
  let text = '', input = 0, output = 0;
  if (model.startsWith('gemini')) {
    const res = await post('/ai/gemini', { model, body: { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: ask(s) }] }], generationConfig: { maxOutputTokens: 12000, thinkingConfig: { thinkingLevel: 'low' } } } });
    const d = await res.json();
    text = (d.candidates?.[0]?.content?.parts ?? []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
    input = d.usageMetadata?.promptTokenCount ?? 0;
    output = (d.usageMetadata?.candidatesTokenCount ?? 0) + (d.usageMetadata?.thoughtsTokenCount ?? 0);
  } else {
    const res = await post('/ai/messages', { model, max_tokens: 12000, system: SYSTEM, messages: [{ role: 'user', content: ask(s) }], output_config: { effort: EFFORT } });
    const d = await res.json();
    text = (d.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    input = d.usage?.input_tokens ?? 0;
    output = d.usage?.output_tokens ?? 0;
    if (!text) console.log('   (no drawing:', JSON.stringify(d).slice(0, 200), ')');
  }
  const svg = /<svg[\s\S]*<\/svg>/i.exec(text)?.[0] ?? '';
  const [pin, pout] = PRICE[model] ?? [0, 0];
  return { svg, seconds: (Date.now() - started) / 1000, usd: (input * pin + output * pout) / 1e6, output };
}

const OUT = path.join('bench-out', 'illustrator');
fs.mkdirSync(OUT, { recursive: true });
const cells = [];
for (const s of SUBJECTS) {
  for (const model of MODELS) {
    const r = await draw(model, s).catch((e) => ({ svg: '', seconds: 0, usd: 0, output: 0, error: String(e) }));
    fs.writeFileSync(path.join(OUT, `${s.name}-${model}.svg`), r.svg);
    console.log(`${s.name.padEnd(7)} ${model.padEnd(18)} ${String(r.svg.length).padStart(6)} characters  ${r.seconds.toFixed(1).padStart(5)} s  $${r.usd.toFixed(4)}${r.svg ? '' : '  NO DRAWING'}`);
    cells.push({ s, model, ...r });
  }
}
const html = `<!doctype html><meta charset="utf-8"><title>sheet</title><style>body{margin:16px;font:14px system-ui;background:#fff;color:#222}h2{margin:18px 0 8px;font-size:16px}.row{display:flex;gap:14px;flex-wrap:wrap}figure{margin:0;border:1px solid #ddd;border-radius:8px;padding:8px}figcaption{margin-top:6px;font-size:12px;color:#555}img{display:block}</style>${SUBJECTS.map((s) => `<h2>${s.prompt}</h2><div class="row">${cells.filter((c) => c.s === s).map((c) => `<figure style="background:${s.bg}"><img width="${Math.round(s.w * (s.w > 400 ? 0.5 : 0.9))}" height="${Math.round(s.h * (s.w > 400 ? 0.5 : 0.9))}" src="data:image/svg+xml;base64,${Buffer.from(c.svg || '<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}"><figcaption>${c.model} · ${c.svg.length} characters · ${c.seconds.toFixed(0)} s · $${c.usd.toFixed(4)}</figcaption></figure>`).join('')}</div>`).join('')}`;
fs.writeFileSync(path.join(OUT, 'sheet.html'), html);
const { page, SITE, done } = await launch({ pages: { '/': '<!doctype html><title>start</title>', '/sheet': html }, port: 9356 });
try {
  await page.cmd('Page.navigate', { url: `${SITE}/sheet` });
  await sleep(2500);
  await page.cmd('Emulation.setDeviceMetricsOverride', { width: 1360, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
  const shot = await page.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
  fs.writeFileSync(path.join(OUT, 'sheet.jpg'), Buffer.from(shot.result.data, 'base64'));
  console.log(`sheet: ${path.join(OUT, 'sheet.jpg')}`);
} finally {
  await done(0);
}
