// Credit when a request fails (server/src/core/ai.ts): what was set aside is always let go, a request that the
// provider did not answer costs nothing, one that broke off costs what had been written, trying again never charges
// twice, and nothing is left set aside under the ceilings on free use. No network, no database.
import { freshAccount, Refused, startMonth, type Account } from '../server/src/core/account';
import { cleanMessages, image, messages, type Ai } from '../server/src/core/ai';
import { freshFreeUse } from '../server/src/core/freecap';
import { imageCost, PLAN, textCost, usd } from '../server/src/core/money';
import type { Store } from '../server/src/core/store';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const NOW = Date.UTC(2026, 11, 16, 12);

function memory() {
  const accounts = new Map<string, Account>();
  const days = { spent: 0, free: 0 };
  const free = freshFreeUse();
  const warned: string[] = [];
  /** A database that fails on its nth write of an account (0: never). */
  const fail = { accountWrite: 0, freeUse: 0 };
  let writes = 0;
  let frees = 0;
  const store: Partial<Store> = {
    change: async (uid, fn) => {
      if (fail.accountWrite && ++writes === fail.accountWrite) throw new Error('database unavailable');
      const a = structuredClone(accounts.get(uid) ?? freshAccount());
      const r = fn(a);
      accounts.set(uid, a);
      return r;
    },
    spentOn: async () => days.spent,
    addSpend: async (_d, _u, _w, cost, as) => {
      days.spent += cost;
      days.free += as.free ?? 0;
    },
    freeUse: async (fn) => {
      if (fail.freeUse && ++frees === fail.freeUse) throw new Error('database unavailable');
      return fn(free);
    },
    note: async () => undefined,
    first: async () => true,
    hit: async () => undefined,
    limits: async () => ({ on: true, dailyCap: usd(25), freeDay: PLAN.freeCaps.day, freeWeek: PLAN.freeCaps.week }),
  };
  return { store: store as Store, accounts, days, free, warned, fail, reset: () => ((writes = 0), (frees = 0)) };
}

void (async () => {
  const m = memory();
  let reply: (init: any) => Response | Promise<Response> = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });
  let sent = 0;
  let n = 0;
  const ai: Ai = { store: m.store, keys: { anthropic: 'A', openai: 'O', gemini: 'G' }, fetch: (async (_url: string, init: any) => (sent++, reply(init))) as unknown as typeof fetch, now: () => NOW, newId: () => `id${n++}`, warn: (w) => void m.warned.push(w) };
  const ask = async (raw: unknown, uid: string, how: typeof messages = messages, gone = new AbortController()) => {
    const got = { status: 0, text: '', error: '' };
    await how(ai, uid, raw, { head: (s) => void (got.status = s), write: (c) => void (got.text += typeof c === 'string' ? c : new TextDecoder().decode(c)), end: () => undefined }, gone.signal).catch((e) => void (got.error = e instanceof Refused ? e.code : e.message));
    return got;
  };
  const claude = (more: object = {}) => ({ model: 'claude-opus-5-5', max_tokens: 2000, messages: [{ role: 'user', content: 'make it cosy' }], ...more });
  const cost = textCost('claude-opus-5-5', { input: 1000, output: 2000, cacheRead: 0, cacheWrite: 0 });
  const acc = (uid: string) => m.accounts.get(uid) ?? freshAccount();
  const clean = (uid: string) => Object.keys(acc(uid).holds).length === 0 && Object.keys(m.free.holds).length === 0;
  const stream = (events: object[], breakOff: boolean) =>
    new Response(new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join('')));
      },
      pull(c) {
        if (breakOff) c.error(new Error('lost'));
        else c.close();
      },
    }));
  const start = { type: 'message_start', message: { usage: { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1 } } };

  // ---- a free account (introductory AI: set aside in the account and under the ceilings)
  for (const [what, answer] of [
    ['the provider is overloaded', () => Response.json({ error: { message: 'Overloaded' } }, { status: 529 })],
    ['the provider has a fault', () => Response.json({ error: { message: 'boom' } }, { status: 500 })],
    ['the provider rate limits', () => Response.json({ error: { message: 'slow down' } }, { status: 429 })],
    ['the provider refuses our key', () => Response.json({ error: { message: 'invalid x-api-key' } }, { status: 401 })],
    ['there is no connection to the provider', () => Promise.reject(new TypeError('fetch failed'))],
    ['the provider answers with something that cannot be read', () => new Response('<html>bad gateway</html>', { status: 200 })],
  ] as const) {
    reply = answer as () => Response;
    const r = await ask(claude(), 'free1');
    ok(`${what}: it costs nothing, and nothing stays set aside (in the account, or under the ceilings on free use)`, acc('free1').intro === PLAN.intro && clean('free1') && m.days.spent === 0 && m.free.daySpent === 0, [r, acc('free1'), m.free]);
    ok(`...and our own key's trouble is not passed on`, !/x-api-key/.test(r.text), r.text);
  }
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });
  await ask(claude(), 'free1');
  ok('tried again after all those failures, it is charged once', acc('free1').intro === PLAN.intro - cost && m.days.spent === cost && m.free.daySpent === cost && clean('free1'), [acc('free1').intro, m.days]);

  // an answer that breaks off: what had been written is charged, once, and counted under the ceilings
  reply = () => stream([start, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'x'.repeat(5000) } }], true);
  const before = acc('free1').intro;
  const broke = await ask(claude({ stream: true }), 'free1');
  const partial = before - acc('free1').intro;
  ok('an answer that breaks off part way: what had been written is charged (less than a whole answer), nothing stays set aside', broke.status === 200 && partial > 0 && partial === textCost('claude-opus-5-5', { input: 100, output: 2000, cacheRead: 0, cacheWrite: 0 }) && clean('free1') && m.free.daySpent === cost + partial, [partial, m.free]);

  // the person stops it (or closes the panel) while it streams
  const gone = new AbortController();
  reply = (init) =>
    new Response(new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(`event: x\ndata: ${JSON.stringify(start)}\n\n`));
        init.signal.addEventListener('abort', () => c.error(new DOMException('Aborted', 'AbortError')));
        setTimeout(() => gone.abort(), 10);
      },
    }));
  const left = acc('free1').intro;
  await ask(claude({ stream: true }), 'free1', messages, gone);
  ok('stopped while it streams: only what was used so far is charged, and nothing stays set aside', left - acc('free1').intro === textCost('claude-opus-5-5', { input: 100, output: 1, cacheRead: 0, cacheWrite: 0 }) && clean('free1'), [left - acc('free1').intro]);

  // ---- credits run out in the middle of a piece of work
  await m.store.change('poor', (a) => void (a.intro = 30_000));
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });
  const first = await ask(claude(), 'poor');
  const sentBefore = sent;
  const second = await ask(claude(), 'poor');
  ok('credits run out between two requests of one piece of work: the first is answered and charged, the second is refused before anything is sent', first.status === 200 && second.error === 'no_allowance' && sent === sentBefore && clean('poor') && acc('poor').intro === 0, [first, second, acc('poor')]);

  // ---- someone paying: the same, out of what was paid for
  await m.store.change('sub', (a) => startMonth(a, NOW + 30 * 86_400_000));
  reply = () => Response.json({ error: { message: 'Overloaded' } }, { status: 529 });
  await ask(claude(), 'sub');
  await ask(claude(), 'sub');
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });
  await ask(claude(), 'sub');
  ok('paying: two failures and then an answer are charged once, and never as free use', acc('sub').monthly.left === PLAN.monthly - cost && acc('sub').intro === PLAN.intro && Object.keys(acc('sub').holds).length === 0 && m.free.daySpent === cost + partial + textCost('claude-opus-5-5', { input: 100, output: 1, cacheRead: 0, cacheWrite: 0 }) + cost, [acc('sub').monthly.left, m.free.daySpent]);

  // ---- pictures
  reply = () => Response.json({ error: { message: 'server error' } }, { status: 500 });
  const pic = { prompt: 'a lake', size: '1024x1024', quality: 'low' };
  const paid = acc('sub').monthly.left;
  await ask(pic, 'sub', image as typeof messages);
  ok('a picture the image model could not make costs nothing', acc('sub').monthly.left === paid && Object.keys(acc('sub').holds).length === 0);
  reply = () => Response.json({ data: [{ b64_json: 'AA' }] });
  await ask(pic, 'sub', image as typeof messages);
  ok('a picture that was made is charged, also when the answer does not say what it used (at what it can have used)', paid - acc('sub').monthly.left === imageCost(undefined, 272) && Object.keys(acc('sub').holds).length === 0, paid - acc('sub').monthly.left);

  // ---- our own database fails
  const m2 = memory();
  const ai2: Ai = { ...ai, store: m2.store, warn: (w) => void m2.warned.push(w) };
  const ask2 = async (uid: string) => {
    let error = '';
    await messages(ai2, uid, claude(), { head: () => undefined, write: () => undefined, end: () => undefined }, new AbortController().signal).catch((e) => void (error = e.message));
    return error;
  };
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });
  m2.fail.freeUse = 1;
  m2.reset();
  const noCeiling = await ask2('f');
  ok('the record of free use cannot be reached: the request is not made, and what was set aside in the account is let go', noCeiling === 'database unavailable' && Object.keys((m2.accounts.get('f') ?? freshAccount()).holds).length === 0 && (m2.accounts.get('f') ?? freshAccount()).intro === PLAN.intro, [noCeiling, m2.accounts.get('f')]);
  m2.fail.freeUse = 0;
  // (the account cannot be written when the answer is in: the request was made and paid for by us)
  m2.fail.accountWrite = 2;
  m2.reset();
  await ask2('g');
  m2.fail.accountWrite = 0;
  ok('the account cannot be written once the answer is in: it is noted for us, and still counted under the ceilings (never passed unseen)', m2.warned.some((w) => /not settled/.test(w)) && m2.free.daySpent === cost && Object.keys(m2.free.holds).length === 0, [m2.warned, m2.free]);
  void cleanMessages;

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
