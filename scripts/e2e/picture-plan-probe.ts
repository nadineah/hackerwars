// Which pictures would the chat's AI make for a request? Asked cheaply: the real instructions and a real page are
// sent, but the AI is told not to design, only to say what it would make (a picture behind the whole page or not,
// which pictures, whether the site's own look stays). About a cent a question; no theme is made.
//
// It is for wording work on the picture rule (owner, 2026-12-30): a look or a mood gets a picture behind the page;
// things the user names to see are each shown; particular changes or additions get only what they name.
//
//   node scripts/e2e/picture-plan-probe.mjs [--instructions current|recorded] [--times 2] [--only name,name] [--level 2]
//
// "recorded" asks with the instructions as they were sent in the recorded run (to compare with before a change).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agentSettings } from '../../src/background/anthropic';
import { SHARED_PROMPT } from '../../src/background/sharedPrompt';
import { emptyAnswers, guidePrompt, type GuideAnswers } from '../../src/sidepanel/guidePrompt';

const argv = process.argv.slice(2);
const arg = (name: string, usual: string): string => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const RECORDED = arg('run', 'bench-out/flows/2026-12-30T22-00-01-guided-live');
const WHICH = arg('instructions', 'current');
const TIMES = Number(arg('times', '2'));
const ONLY = arg('only', '').split(',').filter(Boolean);
const LEVEL = Number(arg('level', '2'));
const PAGE_CHARS = 3500;
const PRICE = { input: 1.5, output: 7.5 }; // dollars per million tokens (server/src/core/money.ts)
const key = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'gemini.key'), 'utf8').trim();

const guided = (kind: Parameters<typeof guidePrompt>[0], change: Partial<GuideAnswers>, host = 'en.wikipedia.org') => guidePrompt(kind, { ...emptyAnswers(), ...change }, host);

interface Case {
  name: string;
  request: string;
  /** A picture behind the whole page: wanted (true), not wanted (false), either (null). */
  background: boolean | null;
  /** Things that must be among the pictures. */
  shows?: RegExp[];
  /** The site's own colours, fonts and backgrounds stay: wanted (true), not (false), either (null). */
  keeps: boolean | null;
  /** A photo goes with it (said in words: the picture itself is not sent). */
  photo?: string;
}

const CASES: Case[] = [
  // ---- a look or a mood: a picture behind the page
  { name: 'typed-look', request: 'A cozy mushroom cottage with warm lantern light, toadstools and mossy greens', background: true, shows: [/mushroom|toadstool|cottage/i], keeps: false },
  { name: 'typed-mood', request: 'Make it feel like a slow Sunday morning with tea, flowers and sunlight', background: true, keeps: false },
  { name: 'aesthetic-look-and-things', request: guided('aesthetic', { styles: ['cozy', 'romantic'], colors: ['pink', 'green', 'cream'], details: ['flowers', 'ribbons'], buttons: ['bows'] } as Partial<GuideAnswers>), background: true, shows: [/flower|rose|floral|bloom/i, /ribbon|lace|bow/i], keeps: false },
  { name: 'aesthetic-look-only', request: guided('aesthetic', { styles: ['academia', 'vintage'], colors: ['brown', 'cream'] }), background: true, keeps: false },
  { name: 'photo', request: guided('photo', { picture: {}, loves: ['colors', 'mood'], photoStyle: 'watercolor' }), photo: 'a bedroom with warm honey-coloured wooden walls and a bed with dark floral bedding', background: true, keeps: false },
  { name: 'pet-world', request: guided('pet', { picture: {}, petName: 'Mochi', petStyle: 'watercolor', petParts: ['companion', 'world'] }), photo: 'a cream-coloured golden retriever puppy lying on a fleece blanket', background: true, shows: [/mochi|puppy|dog|retriever/i], keeps: false },
  // ---- things added to the page as it is: only what is named
  { name: 'pet-companion', request: guided('pet', { picture: {}, petName: 'Mochi', petStyle: 'watercolor', petParts: ['companion'] }), photo: 'a cream-coloured golden retriever puppy lying on a fleece blanket', background: false, shows: [/mochi|puppy|dog|retriever/i], keeps: true },
  { name: 'pet-companion-decor', request: guided('pet', { picture: {}, petName: 'Mochi', petStyle: 'watercolor', petParts: ['companion', 'decor'], more: 'She loves sleeping in sunny spots and chasing butterflies' }), photo: 'a cream-coloured golden retriever puppy lying on a fleece blanket', background: false, shows: [/mochi|puppy|dog|retriever/i, /paw/i], keeps: true },
  { name: 'typed-add-things', request: 'Add little stars that twinkle around the headings', background: false, shows: [/star/i], keeps: true },
  { name: 'typed-bows', request: 'Little bows and ribbons on every card', background: false, shows: [/bow|ribbon/i], keeps: true },
  // ---- particular changes that name no picture: none
  { name: 'improve-side-by-side', request: guided('improve', { goals: ['side'], more: 'I want to read the comments while watching a video, without scrolling away from it' }, 'www.youtube.com'), background: false, keeps: true },
  { name: 'improve-read-cleaner', request: guided('improve', { goals: ['read', 'calm'], look: 'cleaner' }), background: false, keeps: null },
  { name: 'improve-fresh', request: guided('improve', { goals: ['read'], look: 'fresh' }), background: false, keeps: false },
  { name: 'typed-bigger-text', request: 'Make the text larger and easier to read with higher contrast', background: false, keeps: null },
  { name: 'typed-dark-mode', request: 'A gentle dark mode that is easy on the eyes at night', background: false, keeps: false },
  { name: 'typed-declutter', request: 'Declutter this page: hide the extras and keep the main content', background: false, keeps: true },
];

const ASK = `<question>Do not design anything now and call no tool. Say only what you WOULD make for this request, as one line of JSON and nothing else: {"background_picture": true or false (would the design have a picture behind the whole page?), "pictures": ["every picture you would declare, each in a few words; an empty list if none"], "keeps_site_look": true or false (do the site's own colours, fonts and backgrounds stay as they are, apart from what the request names?), "why": "one short sentence"}</question>`;

function opening(): { model: string; body: any } {
  const t = JSON.parse(fs.readFileSync(path.join(RECORDED, 'transcript.json'), 'utf8'));
  const sent = JSON.parse(t.find((e: { url: string }) => /\/ai\/gem/.test(e.url)).sent);
  return { model: sent.model, body: sent.body };
}

function requestFor(c: Case): { model: string; body: any } {
  const { model, body } = opening();
  const recorded = body.systemInstruction.parts.map((p: { text: string }) => p.text).join('');
  const settings = agentSettings({ provider: 'anthropic', apiKey: 'k', model: 'm', prompt: c.request, host: 'en.wikipedia.org', path: '/wiki/Tea', scope: 'site', pageContext: '', history: [], level: LEVEL, illustrations: true, javascript: 'on' } as never);
  // (the recorded instructions end with their own settings: the same join is used for the current ones)
  const at = recorded.lastIndexOf('REQUEST SETTINGS');
  const sharedEnds = 'according to these settings.';
  const joint = recorded.slice(recorded.lastIndexOf(sharedEnds, at) + sharedEnds.length, at);
  const system = WHICH === 'recorded' ? recorded : `${SHARED_PROMPT}${/^\s+$/.test(joint) ? joint : '\n\n'}${settings}`;
  const parts = body.contents[0].parts.filter((p: { inlineData?: unknown }) => !p.inlineData).map((p: { text: string }) => ({ text: p.text }));
  parts[0].text = parts[0].text.slice(0, PAGE_CHARS);
  const last = parts[parts.length - 1];
  last.text = last.text.replace(/<user_request>[\s\S]*<\/user_request>/, `<user_request>\n${c.request}\n</user_request>${c.photo ? `\n\n(A reference photo is attached to the request. It shows: ${c.photo}.)` : ''}`);
  if (!last.text.includes(c.request)) throw new Error('the request could not be put in');
  parts.push({ text: ASK });
  return { model, body: { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { ...body.generationConfig, maxOutputTokens: 2000 } } };
}

let usd = 0;
async function ask(c: Case): Promise<{ background?: boolean; pictures: string[]; keeps?: boolean; why: string; raw: string }> {
  const { model, body } = requestFor(c);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
  const j: any = await res.json();
  if (!res.ok) throw new Error(`${c.name}: ${res.status} ${JSON.stringify(j).slice(0, 300)}`);
  const u = j.usageMetadata ?? {};
  usd += ((u.promptTokenCount ?? 0) * PRICE.input + ((u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)) * PRICE.output) / 1e6;
  const raw = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim();
  try {
    const said = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    return { background: said.background_picture, pictures: Array.isArray(said.pictures) ? said.pictures.map(String) : [], keeps: said.keeps_site_look, why: String(said.why ?? ''), raw };
  } catch {
    return { pictures: [], why: '', raw };
  }
}

(async () => {
  const cases = CASES.filter((c) => !ONLY.length || ONLY.includes(c.name));
  console.log(`instructions: ${WHICH}; level ${LEVEL}; ${cases.length} requests, ${TIMES} time(s) each\n`);
  let right = 0;
  let all = 0;
  const rows: unknown[] = [];
  for (const c of cases) {
    console.log(`${c.name}: ${c.request.slice(0, 230)}${c.request.length > 230 ? '…' : ''}`);
    for (let i = 0; i < TIMES; i++) {
      const a = await ask(c);
      const wrong: string[] = [];
      if (c.background !== null && a.background !== c.background) wrong.push(c.background ? 'no picture behind the page' : 'a picture behind the page');
      for (const re of c.shows ?? []) if (!a.pictures.some((p) => re.test(p))) wrong.push(`no picture of ${re.source}`);
      if (c.keeps !== null && a.keeps !== c.keeps) wrong.push(c.keeps ? 'the site\'s look is changed' : 'the site\'s look is kept');
      all++;
      if (!wrong.length) right++;
      console.log(`  ${wrong.length ? 'WRONG' : 'right'}  background ${a.background}, keeps look ${a.keeps}, pictures [${a.pictures.join(' | ').slice(0, 260)}]${wrong.length ? `\n         → ${wrong.join('; ')}` : ''}\n         why: ${a.why.slice(0, 200) || a.raw.slice(0, 200)}`);
      rows.push({ case: c.name, ...a, wrong });
    }
  }
  console.log(`\n${right} of ${all} as wanted; about $${usd.toFixed(3)}`);
  fs.mkdirSync('bench-out/flows', { recursive: true });
  fs.writeFileSync(`bench-out/flows/picture-plan-${WHICH}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`, JSON.stringify(rows, null, 1));
})();
