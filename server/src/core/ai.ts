import { balance, hold, introLeft, paidLeft, paying, Refused, release, settle, themesLeft } from './account';
import { freeUsed, reached, reserveFree, resetsAt, settleFree } from './freecap';
import { GEMINI_MODELS, OPENAI_MODELS, IMAGE_MODEL, imageCost, MODELS, PLAN, textCost, worstTextCost, type Micro, type Tokens } from './money';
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

/** Who asks. An admin is held to no ceiling and nothing that comes with paying, and their use is counted apart. */
export interface Who {
  uid: string;
  admin?: boolean;
}
const whoIs = (who: string | Who): Who => (typeof who === 'string' ? { uid: who } : who);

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
export function cleanMessages(raw: unknown): { body: Record<string, unknown>; model: string; stream: boolean; worst: Micro; known: Micro } {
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
    ...(effort === 'low' || effort === 'medium' || effort === 'high' ? { output_config: { effort } } : {}),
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
  return { body, model, stream: raw.stream === true, worst: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, maxOutput), known: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, 0) };
}

const IMAGE_SIZES: Record<string, number> = { '1024x1024': 1, '1536x1024': 1.5, '1024x1536': 1.5, '1536x1536': 2.25, '2560x1440': 3.5, '1440x2560': 3.5 };
const IMAGE_TOKENS: Record<string, number> = { low: 272, medium: 1056, high: 4160 };

/**
 * A picture of the person's own that a painting is made from: a JPEG, as the extension sends it (made small first:
 * about 100 KB), base64. It is read by the image model and billed as input (money.ts imageCost).
 */
const MAX_REFERENCE_CHARS = 1_400_000;
/** What reading a reference picture is taken to cost before the answer says (generous: set aside, then settled at what it was). */
export const REFERENCE_TOKENS = 4_000;
function readReference(raw: unknown): Uint8Array | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > MAX_REFERENCE_CHARS || !/^[A-Za-z0-9+/]+=*$/.test(raw)) throw new BadRequest('That reference picture is not available.');
  const bytes = Uint8Array.from(Buffer.from(raw, 'base64'));
  // (a JPEG: FF D8 FF; nothing else is passed on)
  if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new BadRequest('That reference picture is not available.');
  return bytes;
}

export function cleanImage(raw: unknown): { body: Record<string, unknown>; tokens: number; reference: Uint8Array | null } {
  if (!isObject(raw)) throw new BadRequest('Not a request.');
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.slice(0, 6000) : '';
  const size = String(raw.size);
  const quality = String(raw.quality);
  if (!prompt.trim() || !Object.hasOwn(IMAGE_SIZES, size) || !Object.hasOwn(IMAGE_TOKENS, quality)) throw new BadRequest('That picture is not available.');
  const transparent = raw.background === 'transparent';
  return {
    body: { model: IMAGE_MODEL, prompt, size, quality, n: 1, background: transparent ? 'transparent' : 'auto', output_format: transparent ? 'webp' : 'jpeg', output_compression: 95 },
    tokens: Math.ceil(IMAGE_TOKENS[quality] * IMAGE_SIZES[size]),
    reference: readReference(raw.reference),
  };
}

/**
 * The intensity level a request says it is for (the extension says; 0: it does not). The fuller levels come with
 * paying. The words of a request are the asker's own, so this stops the extension's fuller levels, not what someone
 * writes for themselves with their own allowance.
 */
const levelAsked = (raw: unknown): number => (isObject(raw) && typeof raw.level === 'number' && Number.isFinite(raw.level) ? raw.level : 0);

/**
 * Sets the money aside (or refuses), runs the request, and takes what it cost, whatever happens to it. `run` is told
 * whether the asker has what comes with paying (`full`); without it a request thinks no harder than "low".
 */
async function paid(ai: Ai, asker: string | Who, what: string, worst: Micro, known: Micro, level: number, run: (full: boolean) => Promise<Micro>): Promise<void> {
  const { uid, admin = false } = whoIs(asker);
  const id = ai.newId();
  let plus = false;
  /** Out of the introductory AI, and so set aside under everyone's ceilings too. */
  let free = false;
  let reserved = false;
  try {
    const limits = await ai.store.limits();
    if (!limits.on) throw new Refused('ai_off');
    if (!admin && (await ai.store.spentOn(dayOf(ai.now()))) >= limits.dailyCap) throw new Refused('busy_today');
    free = await ai.store.change(uid, (a) => {
      plus = admin || paying(a, ai.now());
      if (!plus && level > PLAN.freeLevels) throw new Refused('plus_only');
      return hold(a, id, worst, ai.now(), known, plus).free;
    });
    if (free && !admin) {
      const now = ai.now();
      // (the worst case is set aside: requests arriving together cannot pass a ceiling between them)
      const fits = await ai.store.freeUse((u) => reserveFree(u, id, worst, now, { day: limits.freeDay, week: limits.freeWeek })).catch(async (e: unknown) => {
        await ai.store.change(uid, (a) => release(a, id)).catch(() => undefined);
        throw e;
      });
      if (fits !== 'ok') {
        // their credit stays as it is: it waits for the ceiling to start afresh
        await ai.store.change(uid, (a) => release(a, id));
        throw new Refused(fits === 'day' ? 'free_cap_day' : 'free_cap_week', resetsAt(fits, now));
      }
      reserved = true;
    }
  } catch (e) {
    if (e instanceof Refused) await quietly(wasStopped(ai.store, uid, e.code, plus, ai.now()), ai.warn);
    throw e;
  }
  let cost: Micro = 0;
  try {
    cost = await run(plus);
  } catch (e) {
    // it is not known what it cost: a request that broke off part way may have been billed to us
    cost = e instanceof Broke ? e.cost : 0;
    if (!(e instanceof Broke)) throw e;
  } finally {
    const now = ai.now();
    const took = await ai.store.change(uid, (a) => settle(a, id, cost, now)).catch((e: unknown) => void ai.warn(`not settled: ${uid} ${what} ${cost} ${String(e)}`));
    // (not settled: counted as given away if it was to come out of the introductory AI, so a ceiling is never passed unseen)
    const given = admin ? 0 : took ? took.given : free ? cost : 0;
    if (reserved || given > 0) await ai.store.freeUse((u) => settleFree(u, reserved ? id : null, given, now)).catch((e: unknown) => ai.warn(`free use not counted: ${uid} ${what} ${given} ${String(e)}`));
    if (cost > 0 && !plus) await quietly(ai.store.first(uid, 'freeAi', now), ai.warn);
    if (cost > 0) await ai.store.addSpend(dayOf(now), uid, what, cost, admin ? { admin: true } : { free: given }).catch((e: unknown) => ai.warn(`not counted: ${uid} ${what} ${cost} ${String(e)}`));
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

/** The Claude models that take a setting for how hard to think (all the ones priced here). */
const CLAUDE_EFFORT = /^claude-(fable|mythos|opus|sonnet|haiku)-5/i;
/** Thinking no harder than low ("minimal" and the like stay as they are). */
const QUIET = new Set(['minimal', 'none', 'low']);

/** Claude. The answer streams through as it comes. `gone` fires when the person stops it. */
export async function messages(ai: Ai, who: string | Who, raw: unknown, out: Out, gone: AbortSignal): Promise<void> {
  const { body, model, stream, worst, known } = cleanMessages(raw);
  await answered(out, (begin) => paid(ai, who, model, worst, known, levelAsked(raw), async (full) => {
    const res = await ai.fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: gone,
      headers: { 'content-type': 'application/json', 'x-api-key': ai.keys.anthropic, 'anthropic-version': '2023-06-01' },
      // (how hard to think is chosen only with paying: otherwise low, also when nothing was said, which would mean high)
      body: JSON.stringify(full || !CLAUDE_EFFORT.test(model) ? body : { ...body, output_config: { effort: 'low' } }),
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
export function cleanGemini(raw: unknown, now = Date.now()): { model: string; body: Record<string, unknown>; worst: Micro; known: Micro } {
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
  return { model, body, worst: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, maxOutput, now), known: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, 0, now) };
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
export async function gemini(ai: Ai, who: string | Who, raw: unknown, out: Out, gone: AbortSignal): Promise<void> {
  const { model, body: asked, worst, known } = cleanGemini(raw, ai.now());
  const stream = isObject(raw) && raw.stream === true;
  const key = ai.keys.gemini ?? '';
  // (not set up yet: said plainly, and nothing is held or charged)
  if (!key || key === 'unset') throw new BadRequest('Gemini is not set up on this server yet.');
  await answered(out, (begin) => paid(ai, who, model, worst, known, levelAsked(raw), async (full) => {
    // (how hard to think is chosen only with paying: otherwise low, also when nothing was said, which would mean high)
    const g = asked.generationConfig as { thinkingConfig?: { thinkingLevel?: string } };
    const body = full || QUIET.has(String(g.thinkingConfig?.thinkingLevel)) ? asked : { ...asked, generationConfig: { ...g, thinkingConfig: { thinkingLevel: 'low' } } };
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

// ---- OpenAI text models (the Responses API) ---------------------------------------------------------------------------

const REASONING = new Set(['low', 'medium', 'high']);
/** What an item of the conversation may be: a message, a call of one of our tools and its answer, the model's own sealed reasoning. */
const ITEM_TYPES = new Set(['message', 'function_call', 'function_call_output', 'reasoning']);
const DATA_IMAGE = /^data:image\/(jpeg|png|webp);base64,/;

/**
 * What of an OpenAI request is passed on: these fields only, checked. Only our own functions as tools (OpenAI's built-in
 * ones: web search, code, files, image generation, are billed on top and never let through), only pictures sent as
 * bytes (never an address OpenAI would fetch, never a stored file), nothing kept at OpenAI (store: false), no stored
 * conversation or prompt of anyone's making.
 */
export function cleanOpenAI(raw: unknown, now = Date.now()): { model: string; body: Record<string, unknown>; worst: Micro; known: Micro } {
  if (!isObject(raw) || !isObject(raw.body)) throw new BadRequest('Not a request.');
  const model = String(raw.model);
  if (!Object.hasOwn(OPENAI_MODELS, model)) throw new BadRequest('That model is not available.');
  const b = raw.body;
  if (!Array.isArray(b.input) || !b.input.length) throw new BadRequest('No messages.');
  if (!b.input.every((it) => isObject(it) && (it.type === undefined ? typeof it.role === 'string' : ITEM_TYPES.has(String(it.type))))) throw new BadRequest('That kind of message is not available.');
  const tools = Array.isArray(b.tools) ? b.tools : [];
  if (!tools.every((t) => isObject(t) && t.type === 'function' && typeof t.name === 'string')) throw new BadRequest('That tool is not available.');
  const maxOutput = Math.min(MAX_OUTPUT, Math.max(1, Math.floor(Number(b.max_output_tokens)) || MAX_OUTPUT));
  const effort = isObject(b.reasoning) ? b.reasoning.effort : undefined;
  const sealed = Array.isArray(b.include) && b.include.includes('reasoning.encrypted_content');
  const body: Record<string, unknown> = {
    model,
    input: b.input,
    ...(typeof b.instructions === 'string' ? { instructions: b.instructions } : {}),
    ...(tools.length ? { tools } : {}),
    max_output_tokens: maxOutput,
    store: false,
    ...(typeof effort === 'string' && REASONING.has(effort) ? { reasoning: { effort } } : {}),
    ...(sealed ? { include: ['reasoning.encrypted_content'] } : {}),
  };
  let images = 0;
  let chars = 0;
  JSON.stringify(body, (key, v: unknown) => {
    // nothing OpenAI would go and fetch, or has in store
    if (key === 'file_id' || key === 'file_url' || key === 'file_data' || key === 'previous_response_id' || key === 'conversation' || key === 'prompt') throw new BadRequest('That kind of attachment is not available.');
    if (key === 'image_url') {
      if (typeof v !== 'string' || !DATA_IMAGE.test(v)) throw new BadRequest('That kind of attachment is not available.');
      images++;
      return v;
    }
    // every other string is text OpenAI reads and bills (the model's sealed reasoning too: it is read again)
    if (typeof v === 'string') chars += v.length;
    return v;
  });
  if (JSON.stringify(body).length > MAX_BODY) throw new BadRequest('That is too much at once.');
  return { model, body, worst: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, maxOutput, now), known: worstTextCost(model, Math.ceil(chars / CHARS_PER_TOKEN) + images * TOKENS_PER_IMAGE, 0, now) };
}

/** What an OpenAI answer used: what it read from its cache and what it wrote to it are inside the input count; reasoning is inside the output's. */
export function openaiTokens(usage: unknown): Tokens {
  const u = isObject(usage) ? usage : {};
  const d = isObject(u.input_tokens_details) ? u.input_tokens_details : {};
  const n = (o: Record<string, unknown>, k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) && (o[k] as number) > 0 ? (o[k] as number) : 0);
  const all = n(u, 'input_tokens');
  const cached = Math.min(n(d, 'cached_tokens'), all);
  const written = Math.min(n(d, 'cache_write_tokens'), all - cached);
  return { input: all - cached - written, output: n(u, 'output_tokens'), cacheRead: cached, cacheWrite: written };
}

/** Reads what a streamed OpenAI answer used as it goes past: its last event (completed, or cut short) carries the whole response. */
export class OpenAIUsageReader {
  private buf = '';
  private decoder = new TextDecoder();
  /** The usage the finished response carried (null: not finished, or it did not say). */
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
      // (only the last events are looked into: the others are the text as it is written)
      if (!line.includes('"response.completed"') && !line.includes('"response.incomplete"')) continue;
      try {
        const d: unknown = JSON.parse(line.slice(5));
        if (isObject(d) && isObject(d.response) && isObject(d.response.usage) && typeof d.response.usage.input_tokens === 'number') this.usage = d.response.usage;
      } catch {
        /* not a whole event: nothing is known from it */
      }
    }
  }
}

/**
 * An OpenAI text model. The answer comes whole unless the request says `stream: true`: then it goes through as OpenAI
 * writes it (server-sent events), so a design can be shown while it is written. `gone` fires when the person stops it.
 */
export async function openai(ai: Ai, who: string | Who, raw: unknown, out: Out, gone: AbortSignal): Promise<void> {
  const { model, body: asked, worst, known } = cleanOpenAI(raw, ai.now());
  const stream = isObject(raw) && raw.stream === true;
  const key = ai.keys.openai ?? '';
  if (!key || key === 'unset') throw new BadRequest('OpenAI is not set up on this server yet.');
  await answered(out, (begin) => paid(ai, who, model, worst, known, levelAsked(raw), async (full) => {
    // (how hard to think is chosen only with paying: otherwise low, also when nothing was said, which would mean medium.
    // Every model priced here takes the setting.)
    const body = full || QUIET.has(String((asked.reasoning as { effort?: unknown } | undefined)?.effort)) ? asked : { ...asked, reasoning: { effort: 'low' } };
    const res = await ai.fetch('https://api.openai.com/v1/responses', { method: 'POST', signal: gone, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ ...body, ...(stream ? { stream: true } : {}) }) });
    if (!res.ok) {
      // what went wrong is said; our account's own troubles (its key, its credit) are not
      const ours = res.status === 401 || res.status === 403 || res.status === 402;
      if (ours) ai.warn(`OpenAI refused our key: ${res.status}`);
      const text = ours ? JSON.stringify({ error: { message: 'The AI is not available right now.' } }) : await res.text();
      begin(ours ? 503 : res.status, 'application/json');
      out.write(text);
      // (OpenAI does not bill a request it refused or failed)
      return 0;
    }
    // OpenAI answered: from here on the request was made (and billed to us), whatever happens to the answer
    if (stream) {
      const used = new OpenAIUsageReader();
      // (an answer that never said what it used is charged at the most it could have; one of which nothing came, at nothing)
      const cost = () => (used.usage ? textCost(model, openaiTokens(used.usage), ai.now()) : used.began ? worst : 0);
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
    const usage = isObject(json) && isObject(json.usage) && typeof json.usage.input_tokens === 'number' ? json.usage : null;
    const cost = usage ? textCost(model, openaiTokens(usage), ai.now()) : worst;
    try {
      begin(200, 'application/json');
      out.write(JSON.stringify(json));
    } catch {
      throw new Broke(cost);
    }
    return cost;
  }));
}

/** A painted picture. */
export async function image(ai: Ai, who: string | Who, raw: unknown, out: Out): Promise<void> {
  const { body, tokens, reference } = cleanImage(raw);
  /** What reading the person's own picture is taken to cost, until the answer says. */
  const read = reference ? REFERENCE_TOKENS : 0;
  // once asked for, a picture is painted and billed: it is not stopped when the person leaves
  await answered(out, (begin) => paid(ai, who, IMAGE_MODEL, imageCost(undefined, tokens, read), imageCost(undefined, tokens, read), 0, async () => {
    // (painted from the person's own picture: the image model's "edits" takes the picture with the words, as a form)
    const form = (): FormData => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(body)) fd.append(k, String(v));
      fd.append('image[]', new Blob([reference!], { type: 'image/jpeg' }), 'reference.jpg');
      return fd;
    };
    const res = reference
      ? await ai.fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { authorization: `Bearer ${ai.keys.openai}` }, body: form() })
      : await ai.fetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ai.keys.openai}` }, body: JSON.stringify(body) });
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
    return imageCost(usage, tokens, read);
  }));
}

/** Less than this left: a request is not started (account.ts). */
const MIN_TO_START: Micro = 20_000;

/**
 * What the extension shows about an account, and what it goes by to show what is locked (the server decides again at
 * every request). `paying`: has what comes with paying. `intro`: introductory AI left (inside `left`). `themesLeft`:
 * decorative themes they may still take without paying (null: no limit). `paused`: their next request would come out
 * of the introductory AI, and everyone's free use together is at its ceiling until `resets`.
 */
export async function summary(ai: Ai, asker: string | Who) {
  const { uid, admin = false } = whoIs(asker);
  const now = ai.now();
  const a = await ai.store.change(uid, (acc) => structuredClone(acc));
  const onIntro = !admin && paidLeft(a, now) < MIN_TO_START && introLeft(a) >= MIN_TO_START;
  let paused: { kind: 'day' | 'week'; resets: number } | null = null;
  if (onIntro) {
    const limits = await ai.store.limits();
    // (reached: not even the smallest request would fit any more)
    const kind = await ai.store.freeUse((u) => reached(u, { day: limits.freeDay, week: limits.freeWeek }, now, MIN_TO_START));
    if (kind) paused = { kind, resets: resetsAt(kind, now) };
  }
  return {
    plan: a.plan,
    frozen: a.frozen,
    left: Math.max(0, balance(a, now)),
    used: a.used.month,
    usedEver: a.used.ever,
    renews: now < a.monthly.until ? a.monthly.until : null,
    // (cancelled or paused: said only while there is a plan to say it of)
    ends: a.plan === 'plus' ? (a.sub?.ends ?? null) : null,
    planPaused: a.plan === 'plus' && a.sub?.paused ? { resumes: a.sub.paused.resumes } : null,
    paymentFailed: a.plan === 'plus' && !!a.sub?.unpaid,
    paying: admin || paying(a, now),
    admin,
    intro: introLeft(a),
    themesLeft: themesLeft(a, now, admin),
    paused,
  };
}

/** For the dashboard: everyone's free use today and this week, with what is set aside for requests under way. */
export const freeUseNow = (ai: Pick<Ai, 'store' | 'now'>) => ai.store.freeUse((u) => freeUsed(u, ai.now()));
