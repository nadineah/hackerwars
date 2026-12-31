// What does the chat's AI really make of a request? The real first request of a recorded run is sent again (the same
// page, the same picture of it, the person's own photo where there was one, the tools) with the CURRENT instructions
// and another request in it, and only the AI's first reply is read: the pictures it declares, the first lines of its
// CSS, and whether it says no picture behind the page is wanted (no_backdrop). Nothing is painted, saved or shown, so a
// question costs its reading and one reply (about 8 cents), not a theme.
//
// For wording work on which pictures a request gets (owner, 2026-12-30). Asking the AI "what would you make?" is not
// a faithful test (picture-plan-probe): it answers well and then does otherwise once the page's checks speak.
//
//   node scripts/e2e/first-reply-probe.mjs [--only name,name] [--level 2]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agentSettings, chatTools } from '../../src/background/anthropic';
import { SHARED_PROMPT } from '../../src/background/sharedPrompt';
import { emptyAnswers, guidePrompt, type GuideAnswers } from '../../src/sidepanel/guidePrompt';

const argv = process.argv.slice(2);
const arg = (name: string, usual: string): string => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const ONLY = arg('only', '').split(',').filter(Boolean);
const LEVEL = Number(arg('level', '2'));
const PRICE = { input: 1.5, output: 7.5 }; // dollars per million tokens (server/src/core/money.ts)
const key = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'gemini.key'), 'utf8').trim();

/** Recorded runs whose first request is used again: [folder, a word of its request, the site]. */
const BASES = {
  wiki: ['bench-out/flows/2026-12-30T22-00-01-guided-live', 'cottage garden', 'en.wikipedia.org'],
  news: ['bench-out/flows/2026-12-30T22-00-01-guided-live', 'attached photo', 'news.ycombinator.com'],
  pet: ['bench-out/flows/2026-12-30T22-05-40-guided-live', 'Mochi', 'www.gutenberg.org'],
  video: ['bench-out/flows/2026-12-30T22-10-39-guided-live', 'youtube.com', 'www.youtube.com'],
} as const;

const guided = (kind: Parameters<typeof guidePrompt>[0], change: Partial<GuideAnswers>, host: string) => guidePrompt(kind, { ...emptyAnswers(), ...change }, host);

interface Case {
  name: string;
  base: keyof typeof BASES;
  request: string;
  /** A picture behind the whole page: wanted or not. */
  background: boolean;
  /** Things that must be among the declared pictures or drawn in the CSS. */
  shows?: RegExp[];
}
const CASES: Case[] = [
  { name: 'aesthetic', base: 'wiki', request: guided('aesthetic', { styles: ['cozy', 'romantic'], ownStyle: 'cottage garden', colors: ['pink', 'green', 'cream'], details: ['flowers', 'ribbons'], buttons: ['bows'] }, 'en.wikipedia.org'), background: true, shows: [/flower|rose|floral|blossom|garland/i, /ribbon|lace/i, /bow/i] },
  // (a user who asks for more than the usual number of drawings gets them: owner, 2026-12-30)
  { name: 'asks-for-more', base: 'wiki', request: 'A cottage garden look with five different flowers, each drawn as its own picture: a rose, a tulip, a daisy, a lavender sprig and a sunflower', background: true, shows: [/rose/i, /tulip/i, /daisy/i, /lavender/i, /sunflower/i] },
  { name: 'typed-look', base: 'wiki', request: 'A cozy mushroom cottage with warm lantern light, toadstools and mossy greens', background: true },
  { name: 'typed-bows', base: 'wiki', request: 'Little bows and ribbons on every card', background: false, shows: [/bow|ribbon/i] },
  { name: 'pet-companion', base: 'pet', request: guided('pet', { picture: {}, petName: 'Mochi', petStyle: 'watercolor', petParts: ['companion'], petTraits: ['sleepy'] }, 'www.gutenberg.org'), background: false, shows: [/mochi|puppy|dog|retriever/i] },
  { name: 'pet-decor', base: 'pet', request: guided('pet', { picture: {}, petName: 'Mochi', petStyle: 'watercolor', petParts: ['companion', 'decor'], more: 'She loves sleeping in sunny spots and chasing butterflies' }, 'www.gutenberg.org'), background: false, shows: [/mochi|puppy|dog|retriever/i, /paw|bone/i] },
  { name: 'pet-world', base: 'pet', request: guided('pet', { picture: {}, petName: 'Mochi', petStyle: 'watercolor', petParts: ['companion', 'world'] }, 'www.gutenberg.org'), background: true, shows: [/mochi|puppy|dog|retriever/i] },
  { name: 'photo', base: 'news', request: guided('photo', { picture: {}, loves: ['colors', 'mood'], photoStyle: 'watercolor' }, 'news.ycombinator.com'), background: true },
  { name: 'improve', base: 'video', request: guided('improve', { goals: ['side'], more: 'I want to read the comments while watching a video, without scrolling away from it' }, 'www.youtube.com'), background: false },
];

/** The current tools, as Gemini takes them (the recorded request's own list has the tools as they were then). */
function toolsNow(recorded: any): any {
  const now = new Map(chatTools(true).map((t) => [t.name, t]));
  return recorded.map((group: any) => ({
    ...group,
    functionDeclarations: (group.functionDeclarations ?? []).map((d: any) => {
      const t: any = now.get(d.name);
      if (!t) return d;
      const schema = t.input_schema ?? t.parameters ?? {};
      const props = { ...(d.parameters?.properties ?? {}) };
      // (what the instructions name must be in the tool: fields added since, and those taken away)
      for (const [k, v] of Object.entries<any>(schema.properties ?? {})) props[k] = props[k] ? { ...props[k], description: v.description ?? props[k].description } : { type: v.type ?? 'string', description: v.description };
      for (const k of Object.keys(props)) if (!(k in (schema.properties ?? {}))) delete props[k];
      return { ...d, description: t.description ?? d.description, parameters: { ...d.parameters, properties: props } };
    }),
  }));
}

function requestFor(c: Case): { model: string; body: any } {
  const [dir, word, host] = BASES[c.base];
  const t = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
  const first = t.map((e: { url: string; sent: string }) => (/\/ai\/gem/.test(e.url) ? JSON.parse(e.sent) : null)).find((s: any) => s && s.body.contents.length === 1 && s.body.contents[0].parts.some((p: { text?: string }) => p.text?.includes(word)));
  if (!first) throw new Error(`no recorded first request with "${word}" in ${dir}`);
  const body = JSON.parse(JSON.stringify(first.body));
  const settings = agentSettings({ provider: 'anthropic', apiKey: 'k', model: 'm', prompt: c.request, host, path: '/', scope: 'site', pageContext: '', history: [], level: LEVEL, illustrations: true, javascript: 'on' } as never);
  body.systemInstruction = { parts: [{ text: `${SHARED_PROMPT}\n\n${settings}` }] };
  const parts = body.contents[0].parts;
  const last = [...parts].reverse().find((p: { text?: string }) => p.text?.includes('<user_request>'));
  last.text = last.text.replace(/<user_request>[\s\S]*<\/user_request>/, `<user_request>\n${c.request}\n</user_request>`);
  body.tools = toolsNow(body.tools);
  return { model: first.model, body };
}

let usd = 0;
async function ask(c: Case) {
  const { model, body } = requestFor(c);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
  const raw = await res.text();
  if (!res.ok) throw new Error(`${c.name}: ${res.status} ${raw.slice(0, 400)}`);
  let text = '';
  let call: { name: string; args: Record<string, unknown> } | null = null;
  let u: any = {};
  for (const line of raw.split('\n')) {
    if (!line.startsWith('data: ')) continue;
    try {
      const j = JSON.parse(line.slice(6));
      if (j.usageMetadata) u = j.usageMetadata;
      for (const p of j.candidates?.[0]?.content?.parts ?? []) {
        if (p.text) text += p.text;
        if (p.functionCall) call = p.functionCall;
      }
    } catch {
      /* not a whole piece */
    }
  }
  usd += ((u.promptTokenCount ?? 0) * PRICE.input + ((u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)) * PRICE.output) / 1e6;
  const pictures = [...text.matchAll(/<picture\s+([^>]*)>([\s\S]*?)<\/picture>/g)].map((m) => ({ name: /name="([^"]*)"/.exec(m[1])?.[1] ?? '', svg: /type="svg"/.test(m[1]), w: Number(/\bw="(\d+)"/.exec(m[1])?.[1] ?? 0), h: Number(/\bh="(\d+)"/.exec(m[1])?.[1] ?? 0), what: m[2].trim() }));
  const css = /<css>([\s\S]*?)(<\/css>|$)/.exec(text)?.[1] ?? '';
  const brief = /\/\*([\s\S]*?)\*\//.exec(css)?.[1]?.trim() ?? '';
  // a picture behind the whole page: one drawn wide for it, set on a layer that fills the window
  const backdrop = pictures.filter((p) => p.w >= 1000 && p.h >= 500);
  const fills = /(body|html)[^{}]*::?(before|after)[^{}]*\{[^}]*inset:\s*0[^}]*ww-picture:/i.test(css) || backdrop.some((p) => new RegExp(`inset:\\s*0[^}]*ww-picture:${p.name}|ww-picture:${p.name}[^}]*inset:\\s*0|ww-picture:${p.name}[^}]*(cover)`, 'i').test(css));
  return { pictures, brief, css, backdrop: backdrop.length > 0 || fills, noBackdrop: call?.args?.no_backdrop === true || call?.args?.no_picture === true, called: call?.name ?? '(no tool)', reply: String(call?.args?.reply ?? '').slice(0, 300), out: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
}

(async () => {
  const cases = CASES.filter((c) => !ONLY.length || ONLY.includes(c.name));
  console.log(`current instructions; level ${LEVEL}; ${cases.length} requests\n`);
  let right = 0;
  const rows: unknown[] = [];
  for (const c of cases) {
    const a = await ask(c);
    const wrong: string[] = [];
    if (a.backdrop !== c.background) wrong.push(c.background ? 'NO picture behind the page' : 'a picture behind the page');
    // (the page's checks ask for a picture behind the page unless the reply says none is wanted)
    if (!c.background && !a.noBackdrop) wrong.push('no_backdrop not said: the page\'s checks would ask for a picture behind the page');
    if (c.background && a.noBackdrop) wrong.push('no_backdrop said for a look');
    const seen = `${a.pictures.map((p) => `${p.name} ${p.what}`).join(' ')} ${a.css}`;
    for (const re of c.shows ?? []) {
      if (!a.pictures.some((p) => re.test(`${p.name} ${p.what}`) && !(p.w >= 1000 && p.h >= 500)) && !new RegExp(`/\\*[^*]*(${re.source})[^*]*\\*/`, 'i').test(a.css)) wrong.push(`${re.source}: not a picture of its own (only in the backdrop, or missing)${re.test(seen) ? '' : ' — not there at all'}`);
    }
    if (!wrong.length) right++;
    console.log(`${wrong.length ? 'WRONG' : 'right'}  ${c.name} (on ${BASES[c.base][2]})`);
    console.log(`  request: ${c.request}`);
    console.log(`  brief: ${a.brief.replace(/\s+/g, ' ').slice(0, 420)}`);
    for (const p of a.pictures) console.log(`  picture ${p.name} ${p.svg ? 'svg' : 'painted'} ${p.w}x${p.h}: ${p.what.replace(/\s+/g, ' ').slice(0, 150)}`);
    if (!a.pictures.length) console.log('  (no pictures declared)');
    console.log(`  no_backdrop: ${a.noBackdrop}; ${a.called}; wrote ${a.out} tokens`);
    console.log(`  reply: ${a.reply}`);
    for (const w of wrong) console.log(`  → ${w}`);
    console.log('');
    rows.push({ case: c.name, request: c.request, ...a, wrong });
  }
  console.log(`${right} of ${cases.length} as wanted; about $${usd.toFixed(2)}`);
  fs.writeFileSync(`bench-out/flows/first-reply-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`, JSON.stringify(rows, null, 1));
})();
