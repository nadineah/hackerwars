import { balance, hasPlan, hold, Refused, settle } from './account';
import { GEMINI_MODELS, IMAGE_MODEL, imageCost, MODELS, textCost, worstTextCost, type Micro, type Tokens } from './money';
import { dayOf, quietly, wasStopped } from './stats';
import type { Store } from './store';

/**
 * The AI gateway: the extension's requests go to Claude and the image model with OUR keys, and their real cost comes off
 * the person's allowance. Only what the extension needs is let through, so an account cannot be used for anything
 * that costs extra (other models, web search, priority) and is not priced here.
 */
export interface Ai {
  store: Store;
  keys: { anthropic: string; openai: string; gemini?: string };
  fetch: typeof fetch;
  now(): number;
  newId(): string;
  /** Something that should not happen (a request that could not be paid for): for the server's log. Never page content. */
  warn(message: string): void;
}

/** Where an answer goes. */
export interface Out {
  head(status: number, type: string): void;
  write(chunk: Uint8Array | string): void;
  end(): void;
}

const MAX_OUTPUT = 20_000;
const MAX_BODY = 25_000_000;
/** Generous: a request is never thought to be cheaper than it can be. */
const CHARS_PER_TOKEN = 2.5;
const TOKENS_PER_IMAGE = 2500;

export class BadRequest extends Error {}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** What of a Claude request is passed on: these fields only, checked. */
export function cleanMessages(raw: unknown): { body: Record<string, unknown>; model: string; stream: boolean; worst: Micro } {
  if (!isObject(raw)) throw new BadRequest('Not a request.');
  const model = String(raw.model);
  if (!Object.hasOwn(MODELS, model)) throw new BadRequest('That model is not available.');
  if (!Array.isArray(raw.messages) || !raw.messages.length) throw new BadRequest('No messages.');
  const tools = Array.isArray(raw.tools) ? raw.tools : [];
  // our own tools have no type; Anthropic's (web search, code) do, and are billed on top
  if (!tools.every((t) => isObject(t) && t.type === undefined && typeof t.name === 'string')) throw new BadRequest('That tool is not available.');
  const maxOutput = Math.min(MAX_OUTPUT, Math.max(1, Math.floor(Number(raw.max_tokens)) || MAX_OUTPUT));
  const effort = isObject(raw.output_config) ? raw.output_config.effort : undefined;
  const body = {
    model,
    max_tokens: maxOutput,
    messages: raw.messages,
    ...(raw.system !== undefined ? { system: raw.system } : {}),
    ...(tools.length ? { tools } : {}),
    ...(effort === 'low' || effort === 'medium' ? { output_config: { effort } } : {}),
    ...(raw.stream === true ? { stream: true } : {}),
  };
  let images = 0;
  let chars = 0;
  /** The picture bytes of a checked image attachment (counted as a picture, not as text). */
  const pictures = new WeakSet<object>();
  JSON.stringify(body, function (this: unknown, key, v: unknown) {
    // pictures only as the extension sends them: never an address Claude would fetch
    if (isObject(v) && (v.type === 'image' || v.type === 'document')) {
      if (v.type !== 'image' || !isObject(v.source) || v.source.type !== 'base64') throw new BadRequest('That kind of attachment is not available.');
      images++;
      pictures.add(v.source);
    }
    // the hour-long cache costs more than what is counted here
    if (key === 'cache_control' && isObject(v) && (v.type !== 'ephemeral' || 'ttl' in v)) throw new BadRequest('That cache is not available.');
    // (every other string is text that is read and billed, also a tool argument that happens to be called "data")
    if (typeof v === 'string' && !(key === 'data' && isObject(this) && pictures.has(this))) chars += v.length;
    return v;
  });
  const size = JSON.stringify(body).length;
  if (size > MAX_BODY) throw new BadRequest('That is too much at once.');
  return { body, model, stream: raw.stream === true, worst: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, maxOutput) };
}

const IMAGE_SIZES: Record<string, number> = { '1024x1024': 1, '1536x1024': 1.5, '1024x1536': 1.5, '1536x1536': 2.25, '2560x1440': 3.5, '1440x2560': 3.5 };
const IMAGE_TOKENS: Record<string, number> = { low: 272, medium: 1056, high: 4160 };

export function cleanImage(raw: unknown): { body: Record<string, unknown>; tokens: number } {
  if (!isObject(raw)) throw new BadRequest('Not a request.');
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.slice(0, 6000) : '';
  const size = String(raw.size);
  const quality = String(raw.quality);
  if (!prompt.trim() || !Object.hasOwn(IMAGE_SIZES, size) || !Object.hasOwn(IMAGE_TOKENS, quality)) throw new BadRequest('That picture is not available.');
  const transparent = raw.background === 'transparent';
  return {
    body: { model: IMAGE_MODEL, prompt, size, quality, n: 1, background: transparent ? 'transparent' : 'auto', output_format: transparent ? 'webp' : 'jpeg', output_compression: 95 },
    tokens: Math.ceil(IMAGE_TOKENS[quality] * IMAGE_SIZES[size]),
  };
}

/** Sets the money aside (or refuses), runs the request, and takes what it cost, whatever happens to it. */
async function paid(ai: Ai, uid: string, what: string, worst: Micro, run: () => Promise<Micro>): Promise<void> {
  const id = ai.newId();
  let plus = false;
  try {
    const limits = await ai.store.limits();
    if (!limits.on) throw new Refused('ai_off');
    if ((await ai.store.spentOn(dayOf(ai.now()))) >= limits.dailyCap) throw new Refused('busy_today');
    await ai.store.change(uid, (a) => {
      plus = hasPlan(a, ai.now());
      hold(a, id, worst, ai.now());
    });
  } catch (e) {
    if (e instanceof Refused) await quietly(wasStopped(ai.store, uid, e.code, plus, ai.now()), ai.warn);
    throw e;
  }
  let cost: Micro = 0;
  try {
    cost = await run();
  } catch (e) {
    // it is not known what it cost: a request that broke off part way may have been billed to us
    cost = e instanceof Broke ? e.cost : 0;
    if (!(e instanceof Broke)) throw e;
  } finally {
    const now = ai.now();
    await ai.store.change(uid, (a) => settle(a, id, cost, now)).catch((e: unknown) => ai.warn(`not settled: ${uid} ${what} ${cost} ${String(e)}`));
    if (cost > 0 && !plus) await quietly(ai.store.first(uid, 'freeAi', now), ai.warn);
    if (cost > 0) await ai.store.addSpend(dayOf(now), uid, what, cost, !plus).catch((e: unknown) => ai.warn(`not counted: ${uid} ${what} ${cost} ${String(e)}`));
  }
}

/**
 * Ends the answer only once it has been paid for: the server may be paused the moment an answer has ended, and whatever
 * was left to do (taking the money) would not be done. One that was refused before it began is left to the caller.
 */
async function answered(out: Out, work: (begin: Out['head']) => Promise<void>): Promise<void> {
  let begun = false;
  try {
    await work((status, type) => {
      begun = true;
      out.head(status, type);
    });
  } finally {
    if (begun) out.end();
  }
}

/** A request that broke off after it had begun to cost something. */
class Broke extends Error {
  constructor(readonly cost: Micro) {
    super('broke off');
  }
}

/** Reads what an answer used as it streams past. */
export class UsageReader {
  private buf = '';
  private decoder = new TextDecoder();
  private written = 0;
  readonly tokens: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  private finished = false;

  private take(u: unknown): void {
    if (!isObject(u)) return;
    const n = (k: string, was: number) => (typeof u[k] === 'number' ? (u[k] as number) : was);
    this.tokens.input = n('input_tokens', this.tokens.input);
    this.tokens.output = n('output_tokens', this.tokens.output);
    this.tokens.cacheRead = n('cache_read_input_tokens', this.tokens.cacheRead);
    this.tokens.cacheWrite = n('cache_creation_input_tokens', this.tokens.cacheWrite);
  }
  whole(json: unknown): void {
    this.take(isObject(json) ? json.usage : undefined);
    this.finished = true;
  }
  read(chunk: Uint8Array): void {
    this.buf += this.decoder.decode(chunk, { stream: true });
    for (let cut = this.buf.indexOf('\n'); cut >= 0; cut = this.buf.indexOf('\n')) {
      const line = this.buf.slice(0, cut).trim();
      this.buf = this.buf.slice(cut + 1);
      if (!line.startsWith('data:')) continue;
      let d: unknown;
      try {
        d = JSON.parse(line.slice(5));
      } catch {
        continue;
      }
      if (!isObject(d)) continue;
      if (d.type === 'message_start' && isObject(d.message)) this.take(d.message.usage);
      else if (d.type === 'message_delta') {
        this.take(d.usage);
        this.finished = true;
      } else if (d.type === 'content_block_delta' && isObject(d.delta)) this.written += Object.entries(d.delta).reduce((sum, [k, v]) => sum + (k !== 'type' && typeof v === 'string' ? v.length : 0), 0);
    }
  }
  /** What to charge for; an answer that broke off counts what had been written by then. */
  get total(): Tokens {
    return this.finished ? this.tokens : { ...this.tokens, output: Math.max(this.tokens.output, Math.ceil(this.written / CHARS_PER_TOKEN)) };
  }
}

/** Claude. The answer streams through as it comes. `gone` fires when the person stops it. */
export async function messages(ai: Ai, uid: string, raw: unknown, out: Out, gone: AbortSignal): Promise<void> {
  const { body, model, stream, worst } = cleanMessages(raw);
  await answered(out, (begin) => paid(ai, uid, model, worst, async () => {
    const res = await ai.fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: gone,
      headers: { 'content-type': 'application/json', 'x-api-key': ai.keys.anthropic, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      // what went wrong is said; our account's own troubles (its key, its credit) are not
      const ours = res.status === 401 || res.status === 403 || res.status === 402;
      if (ours) ai.warn(`Anthropic refused our key: ${res.status}`);
      const text = ours ? JSON.stringify({ error: { message: 'The AI is not available right now.' } }) : await res.text();
      begin(ours ? 503 : res.status, 'application/json');
      out.write(text);
      return 0;
    }
    const usage = new UsageReader();
    if (!stream) {
      const json: unknown = await res.json();
      usage.whole(json);
      begin(200, 'application/json');
      out.write(JSON.stringify(json));
      return textCost(model, usage.total);
    }
    begin(200, 'text/event-stream');
    try {
      const reader = res.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        usage.read(value);
        out.write(value);
      }
    } catch {
      throw new Broke(textCost(model, usage.total));
    }
    return textCost(model, usage.total);
  }));
}

// ---- Gemini (the design engine: docs/engine) -----------------------------------------------------------------------------

const THINKING = new Set(['minimal', 'low', 'medium', 'high']);

/**
 * What of a Gemini request is passed on: these fields only, checked. Only our own function declarations (Google's
 * built-in tools: search, code, URL reading, are billed on top and are never let through), only pictures sent as bytes
 * (never an address Google would fetch), no cached content of anyone's making.
 */
export function cleanGemini(raw: unknown, now = Date.now()): { model: string; body: Record<string, unknown>; worst: Micro } {
  if (!isObject(raw) || !isObject(raw.body)) throw new BadRequest('Not a request.');
  const model = String(raw.model);
  if (!Object.hasOwn(GEMINI_MODELS, model)) throw new BadRequest('That model is not available.');
  const b = raw.body;
  if (!Array.isArray(b.contents) || !b.contents.length) throw new BadRequest('No messages.');
  const tools = Array.isArray(b.tools) ? b.tools : [];
  if (!tools.every((t) => isObject(t) && Object.keys(t).every((k) => k === 'functionDeclarations') && Array.isArray(t.functionDeclarations))) throw new BadRequest('That tool is not available.');
  const g = isObject(b.generationConfig) ? b.generationConfig : {};
  const maxOutput = Math.min(MAX_OUTPUT, Math.max(1, Math.floor(Number(g.maxOutputTokens)) || MAX_OUTPUT));
  const level = isObject(g.thinkingConfig) ? g.thinkingConfig.thinkingLevel : undefined;
  const mode = isObject(b.toolConfig) && isObject(b.toolConfig.functionCallingConfig) ? b.toolConfig.functionCallingConfig.mode : undefined;
  const body: Record<string, unknown> = {
    contents: b.contents,
    ...(isObject(b.systemInstruction) ? { systemInstruction: b.systemInstruction } : {}),
    ...(tools.length ? { tools, toolConfig: { functionCallingConfig: { mode: mode === 'ANY' ? 'ANY' : 'AUTO' } } } : {}),
    generationConfig: {
      maxOutputTokens: maxOutput,
      ...(typeof level === 'string' && THINKING.has(level) ? { thinkingConfig: { thinkingLevel: level } } : {}),
      ...(g.responseMimeType === 'application/json' ? { responseMimeType: 'application/json', ...(isObject(g.responseJsonSchema) ? { responseJsonSchema: g.responseJsonSchema } : {}) } : {}),
    },
  };
  let images = 0;
  let chars = 0;
  /** The picture bytes of a checked image attachment (counted as a picture, not as text). */
  const pictures = new WeakSet<object>();
  JSON.stringify(body, function (this: unknown, key, v: unknown) {
    // nothing Google would go and fetch, run or look up
    if (key === 'fileData' || key === 'file_data' || key === 'cachedContent' || key === 'executableCode' || key === 'codeExecutionResult') throw new BadRequest('That kind of attachment is not available.');
    if ((key === 'inlineData' || key === 'inline_data') && isObject(v)) {
      if (!/^image\/(jpeg|png|webp)$/.test(String(v.mimeType ?? v.mime_type))) throw new BadRequest('That kind of attachment is not available.');
      images++;
      pictures.add(v);
    }
    // every other string is text Google reads and bills, also one that happens to be called "data" (a tool's argument)
    if (typeof v === 'string' && !(key === 'data' && isObject(this) && pictures.has(this))) chars += v.length;
    return v;
  });
  if (JSON.stringify(body).length > MAX_BODY) throw new BadRequest('That is too much at once.');
  return { model, body, worst: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, maxOutput, now) };
}

/** What a Gemini answer used: cached input is inside the prompt count, thinking beside the answer's (billed as output). */
export function geminiTokens(usage: unknown): Tokens {
  const u = isObject(usage) ? usage : {};
  const n = (k: string) => (typeof u[k] === 'number' && Number.isFinite(u[k]) && (u[k] as number) > 0 ? (u[k] as number) : 0);
  const cached = Math.min(n('cachedContentTokenCount'), n('promptTokenCount'));
  return { input: n('promptTokenCount') + n('toolUsePromptTokenCount') - cached, output: n('candidatesTokenCount') + n('thoughtsTokenCount'), cacheRead: cached, cacheWrite: 0 };
}

/** Reads what a streamed Gemini answer used as it goes past: every piece says the totals so far, the last one the whole. */
export class GeminiUsageReader {
  private buf = '';
  private decoder = new TextDecoder();
  /** The latest usage a piece carried (null: none yet). */
  usage: unknown = null;
  /** Whether anything of an answer came at all. */
  began = false;
  read(chunk: Uint8Array): void {
    this.buf += this.decoder.decode(chunk, { stream: true });
    for (let cut = this.buf.indexOf('\n'); cut >= 0; cut = this.buf.indexOf('\n')) {
      const line = this.buf.slice(0, cut).trim();
      this.buf = this.buf.slice(cut + 1);
      if (!line.startsWith('data:')) continue;
      this.began = true;
      try {
        const d: unknown = JSON.parse(line.slice(5));
        if (isObject(d) && isObject(d.usageMetadata) && typeof d.usageMetadata.promptTokenCount === 'number') this.usage = d.usageMetadata;
      } catch {
        /* a piece that is not whole yet, or not JSON: the next one says the totals again */
      }
    }
  }
}

/**
 * Gemini. The answer comes whole unless the request says `stream: true`: then it goes through as Google writes it
 * (server-sent events), so a design can be shown while it is written. `gone` fires when the person stops it.
 */
export async function gemini(ai: Ai, uid: string, raw: unknown, out: Out, gone: AbortSignal): Promise<void> {
  const { model, body, worst } = cleanGemini(raw, ai.now());
  const stream = isObject(raw) && raw.stream === true;
  const key = ai.keys.gemini ?? '';
  // (not set up yet: said plainly, and nothing is held or charged)
  if (!key || key === 'unset') throw new BadRequest('Gemini is not set up on this server yet.');
  await answered(out, (begin) => paid(ai, uid, model, worst, async () => {
    // (a request that never answers, or is stopped, costs the person nothing, as with Claude's whole answers)
    const res = await ai.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`, { method: 'POST', signal: gone, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
    if (!res.ok) {
      // what went wrong is said; our account's own troubles (its key, its credit, its limits) are not
      const ours = res.status === 401 || res.status === 403 || res.status === 402;
      if (ours) ai.warn(`Gemini refused our key: ${res.status}`);
      const text = ours ? JSON.stringify({ error: { message: 'The AI is not available right now.' } }) : await res.text();
      begin(ours ? 503 : res.status, 'application/json');
      out.write(text);
      // (Google does not bill a request it refused or failed)
      return 0;
    }
    // Google answered: from here on the request was made (and billed to us), whatever happens to the answer
    if (stream) {
      const used = new GeminiUsageReader();
      // (what it used by the last piece that said so; an answer that never said is charged at the most it could have,
      // and one of which nothing came at all, at nothing)
      const cost = () => (used.usage ? textCost(model, geminiTokens(used.usage), ai.now()) : used.began ? worst : 0);
      begin(200, 'text/event-stream');
      try {
        const reader = res.body!.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          used.read(value);
          out.write(value);
        }
      } catch {
        throw new Broke(cost());
      }
      return cost();
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new Broke(worst);
    }
    // (an answer that does not say what it used is charged at the most it could have: never at nothing)
    const usage = isObject(json) && isObject(json.usageMetadata) && typeof json.usageMetadata.promptTokenCount === 'number' ? json.usageMetadata : null;
    const cost = usage ? textCost(model, geminiTokens(usage), ai.now()) : worst;
    try {
      begin(200, 'application/json');
      out.write(JSON.stringify(json));
    } catch {
      // the person went away as it was handed over: it was made and billed all the same
      throw new Broke(cost);
    }
    return cost;
  }));
}

/** A painted picture. */
export async function image(ai: Ai, uid: string, raw: unknown, out: Out): Promise<void> {
  const { body, tokens } = cleanImage(raw);
  // once asked for, a picture is painted and billed: it is not stopped when the person leaves
  await answered(out, (begin) => paid(ai, uid, IMAGE_MODEL, imageCost(undefined, tokens), async () => {
    const res = await ai.fetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ai.keys.openai}` }, body: JSON.stringify(body) });
    const ours = res.status === 401 || res.status === 403;
    if (ours) ai.warn(`OpenAI refused our key: ${res.status}`);
    const text = ours ? JSON.stringify({ error: { message: 'Pictures are not available right now.' } }) : await res.text();
    begin(ours ? 503 : res.status, 'application/json');
    out.write(text);
    if (!res.ok) return 0;
    let usage: Parameters<typeof imageCost>[0];
    try {
      usage = (JSON.parse(text) as { usage?: typeof usage }).usage;
    } catch {
      /* it was painted all the same */
    }
    return imageCost(usage, tokens);
  }));
}

/** What the extension shows about an account. */
export const summary = (ai: Ai, uid: string) =>
  ai.store.change(uid, (a) => {
    const now = ai.now();
    return { plan: a.plan, frozen: a.frozen, left: Math.max(0, balance(a, now)), used: a.used.month, usedEver: a.used.ever, renews: now < a.monthly.until ? a.monthly.until : null };
  });
