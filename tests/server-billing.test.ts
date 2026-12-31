// The server's money: allowances, the AI gateway and Stripe events (server/src/core), with no network and no database.
import { addTopup, adminMonth, balance, endPlan, takeTheme, freshAccount as newAccount, hasPlan, hold, paying, Refused, settle, startMonth, type Account } from '../server/src/core/account';
import { planWords } from '../server/src/core/planwords';
import { freshFreeUse } from '../server/src/core/freecap';
import { cleanImage, cleanMessages, image, messages, summary, type Ai } from '../server/src/core/ai';
import { onStripeEvent, type StripeEvent } from '../server/src/core/billing';
import { imageCost, PLAN, textCost, usd } from '../server/src/core/money';
import { contactFrom } from '../server/src/core/contact';
import { cleanSettings } from '../server/src/core/settings';
import { countVisit, joinWaitlist, letIn } from '../server/src/core/door';
import { lastDays, report, wasStopped } from '../server/src/core/stats';
import type { Store } from '../server/src/core/store';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};
const why = (fn: () => unknown): string => {
  try {
    fn();
    return '';
  } catch (e) {
    return e instanceof Refused ? e.code : e instanceof Error ? e.message : String(e);
  }
};
const whyAsync = async (p: Promise<unknown>): Promise<string> => p.then(() => '', (e) => (e instanceof Refused ? e.code : e.message));

/** An account whose introductory AI is used up (what it gives is tested in server-free.test.ts). */
const freshAccount = (): Account => ({ ...newAccount(), intro: 0 });

const NOW = Date.UTC(2026, 11, 7, 12);
const MONTH = NOW + 30 * 86_400_000;
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

function memory() {
  const accounts = new Map<string, Account>();
  const events = new Set<string>();
  const customers = new Map([['cus_1', 'u1']]);
  const days: Record<string, number> = {};
  const limits = { on: true, dailyCap: usd(25), freeDay: usd(15), freeWeek: usd(75) };
  const freeUse = freshFreeUse();
  const waitlist = new Set<string>();
  const counts: Record<string, number> = {};
  const seen: string[] = [];
  const firsts = new Set<string>();
  const get = (uid: string) => structuredClone(accounts.get(uid) ?? freshAccount());
  const store: Store = {
    change: async (uid, fn) => {
      const a = get(uid);
      const r = fn(a);
      accounts.set(uid, a);
      return r;
    },
    changeOnce: async (id, uid, fn) => {
      if (events.has(id)) return false;
      events.add(id);
      const a = get(uid);
      fn(a);
      accounts.set(uid, a);
      return true;
    },
    uidOf: async (c) => customers.get(c) ?? null,
    customerOf: async () => 'cus_1',
    linkCustomer: async () => undefined,
    spentOn: async (d) => days[d] ?? 0,
    addSpend: async (d, _u, _w, cost, as) => {
      days[d] = (days[d] ?? 0) + cost;
      if (as.free) seen.push('free spending');
    },
    freeUse: async (fn) => fn(freeUse),
    claim: async () => undefined,
    note: async (_d, what) => void seen.push(what),
    income: async (_d, amount) => void seen.push(`income ${amount}`),
    first: async (uid, step) => {
      if (firsts.has(`${uid} ${step}`)) return false;
      firsts.add(`${uid} ${step}`);
      return true;
    },
    hit: async (uid, limit) => void seen.push(`hit ${uid} ${limit}`),
    limits: async () => limits,
    door: async () => ({ open: false, emails: [] }),
    addToWaitlist: async (e) => !waitlist.has(e) && !!waitlist.add(e),
    invited: async () => false,
    stopMail: async () => false,
    count: async (what, from) => (counts[what + from] = (counts[what + from] ?? 0) + 1),
  };
  return { store, accounts, days, limits, waitlist, seen, firsts };
}

(async () => {
  // ---- prices
  ok('prices: a dollar is a dollar', textCost('claude-opus-5-5', { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 }) === usd(4) && textCost('claude-opus-5-5', { input: 0, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 0 }) === usd(20.2));
  ok('prices: Haiku costs more over 100k tokens', textCost('claude-haiku-5-5', { input: 100_001, output: 0, cacheRead: 0, cacheWrite: 0 }) > 4 * textCost('claude-haiku-5-5', { input: 100_000, output: 0, cacheRead: 0, cacheWrite: 0 }));
  ok('prices: a picture that reports nothing is never free', imageCost(undefined, 1000) === usd(0.03) && imageCost({ output_tokens: 2000 }, 1000) === usd(0.06));

  // ---- an account
  const a = freshAccount();
  ok('a free account cannot use AI', why(() => hold(a, 'r', usd(0.1), NOW)) === 'no_allowance');
  startMonth(a, MONTH);
  addTopup(a, '5');
  ok('a paid month and a top-up add up', a.plan === 'plus' && balance(a, NOW) === PLAN.monthly + PLAN.topup['5']);
  hold(a, 'r1', usd(0.5), NOW);
  settle(a, 'r1', usd(0.2), NOW);
  ok('a request costs what it really cost, this month’s AI first', a.monthly.left === PLAN.monthly - usd(0.2) && a.topup === PLAN.topup['5']);
  ok('what was used is counted', a.used.month === usd(0.2) && a.used.ever === usd(0.2));
  ok('a request is paid for once', settle(a, 'r1', usd(0.2), NOW) === false && a.monthly.left === PLAN.monthly - usd(0.2));
  ok('the month’s AI ends with it; a top-up stays', balance(a, MONTH) === PLAN.topup['5']);
  startMonth(a, MONTH - 1);
  ok('an old payment reported late does not refill the month', a.monthly.left === PLAN.monthly - usd(0.2));

  const poor = freshAccount();
  startMonth(poor, MONTH);
  poor.monthly.left = usd(0.1);
  hold(poor, 'x', PLAN.intro, NOW);
  ok('two requests at once cannot spend the same money: the second is told to wait (the money is only set aside, not gone)', why(() => hold(poor, 'y', PLAN.intro, NOW)) === 'wait');
  settle(poor, 'x', usd(0.3), NOW);
  ok('the last request may go a little under; nothing more can start', balance(poor, NOW) === -usd(0.2) && why(() => hold(poor, 'z', 1, NOW)) === 'no_allowance');
  startMonth(poor, MONTH + 1000);
  ok('...a new month starts counting again', poor.used.month === 0 && poor.used.ever === usd(0.3));

  // an admin: AI each calendar month with no plan or top-up
  const boss = freshAccount();
  const dec18 = Date.UTC(2026, 11, 18, 12);
  adminMonth(boss, usd(100), dec18);
  ok('an admin has their monthly AI without a plan', balance(boss, dec18) === usd(100) && boss.plan === 'free' && boss.monthly.until === Date.UTC(2027, 0, 1));
  hold(boss, 'a', usd(1), dec18);
  settle(boss, 'a', usd(30), dec18);
  adminMonth(boss, usd(100), dec18 + 3600_000);
  ok('...given once a month: what they used stays used', balance(boss, dec18) === usd(70));
  adminMonth(boss, usd(100), Date.UTC(2027, 0, 1));
  ok('...and afresh the next month', balance(boss, Date.UTC(2027, 0, 1)) === usd(100) && boss.used.month === 0);
  ok('...and the next month makes up for it', balance(poor, NOW) === PLAN.monthly - usd(0.2) && poor.topup === 0);

  const busy = freshAccount();
  startMonth(busy, MONTH);
  for (let i = 0; i < 4; i++) hold(busy, `b${i}`, 1000, NOW, 0, false);
  ok('only a few requests at once: four for an account that does not pay', why(() => hold(busy, 'b5', 1000, NOW, 0, false)) === 'too_many');
  for (let i = 4; i < 8; i++) hold(busy, `b${i}`, 1000, NOW);
  ok('...eight for one that pays (an Ultra design has six pictures made together)', why(() => hold(busy, 'b9', 1000, NOW)) === 'too_many' && Object.keys(busy.holds).length === 8);
  // not enough left: "wait" while it is only set aside for requests still running, "no_allowance" when it is used up
  const tied = freshAccount();
  startMonth(tied, MONTH);
  tied.monthly.left = usd(0.5);
  for (let i = 0; i < 3; i++) hold(tied, `t${i}`, usd(0.16), NOW);
  ok('a request still starts with two cents left to set aside', why(() => hold(tied, 't3', usd(0.16), NOW)) === '' && tied.holds.t3.amount === usd(0.02));
  ok('...the next is told to wait, not that the credits are used up', why(() => hold(tied, 't4', usd(0.16), NOW)) === 'wait');
  settle(tied, 't0', usd(0.02), NOW);
  ok('...and starts once one has ended (what it set aside is free again)', why(() => hold(tied, 't4', usd(0.16), NOW)) === '');
  const spent = freshAccount();
  startMonth(spent, MONTH);
  spent.monthly.left = usd(0.01);
  spent.intro = 0;
  ok('nothing left and nothing running: the credits are used up', why(() => hold(spent, 's', usd(0.16), NOW)) === 'no_allowance');
  ok('one that never reported back is let go after a while', why(() => hold(busy, 'b6', 1000, NOW + 16 * 60_000)) === '');
  const fast = freshAccount();
  startMonth(fast, MONTH);
  for (let i = 0; i < 40; i++) (hold(fast, `f${i}`, 1, NOW), settle(fast, `f${i}`, 1, NOW));
  ok('only so many a minute', why(() => hold(fast, 'f', 1, NOW)) === 'too_many' && why(() => hold(fast, 'f', 1, NOW + 60_000)) === '');

  // ---- what is let through
  const good = { model: 'claude-opus-5-5', max_tokens: 20_000, messages: [{ role: 'user', content: [{ type: 'text', text: 'hi', cache_control: { type: 'ephemeral' } }] }], tools: [{ name: 'submit_design', input_schema: {} }], output_config: { effort: 'medium' }, stream: true };
  ok('the extension’s own request passes unchanged', JSON.stringify(Object.entries(cleanMessages(good).body).sort()) === JSON.stringify(Object.entries(good).sort()), cleanMessages(good).body);
  const bad = (over: object) => why(() => cleanMessages({ ...good, ...over }));
  ok('another model, a built-in tool, a fetched picture or the long cache is refused', !!bad({ model: 'claude-mythos-5-2' }) && !!bad({ model: '__proto__' }) && !!bad({ tools: [{ type: 'web_search_20260209', name: 'web_search' }] }) && !!bad({ messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'url', url: 'https://x' } }] }] }) && !!bad({ system: [{ type: 'text', text: 'x', cache_control: { type: 'ephemeral', ttl: '1h' } }] }));
  const extra = cleanMessages({ ...good, speed: 'fast', service_tier: 'auto', mcp_servers: [{}], max_tokens: 999_999, output_config: { effort: 'max' } }).body;
  ok('anything that costs extra is dropped', !('speed' in extra) && !('service_tier' in extra) && !('mcp_servers' in extra) && extra.max_tokens === 20_000 && !('output_config' in extra), extra);
  ok('a picture: only sizes and qualities that have a price, one at a time', cleanImage({ prompt: 'x', size: '2560x1440', quality: 'medium', n: 10, model: 'other' }).body.n === 1 && !!why(() => cleanImage({ prompt: 'x', size: '3840x2160', quality: 'medium' })) && !!why(() => cleanImage({ prompt: 'x', size: '1024x1024', quality: 'max' })));

  // ---- the gateway
  const m = memory();
  const sent: { url: string; init: any }[] = [];
  let reply: () => Response = () => new Response('{}');
  let n = 0;
  const ai: Ai = { store: m.store, keys: { anthropic: 'SECRET-A', openai: 'SECRET-O' }, fetch: (async (url: string, init: any) => (sent.push({ url, init }), reply())) as unknown as typeof fetch, now: () => NOW, newId: () => `id${n++}`, warn: () => undefined };
  const ask = async (raw: unknown, uid = 'u1', how = messages) => {
    const got = { status: 0, text: '', heldAtEnd: -1 };
    const error = await whyAsync(how(ai, uid, raw, { head: (s) => void (got.status = s), write: (c) => void (got.text += typeof c === 'string' ? c : new TextDecoder().decode(c)), end: () => void (got.heldAtEnd = Object.keys(m.accounts.get(uid)?.holds ?? {}).length) }, new AbortController().signal));
    return { ...got, error };
  };
  const stream = (events: object[], breakOff = false) =>
    new Response(new ReadableStream({
      start(c) {
        // cut in awkward places, as a network does
        const bytes = new TextEncoder().encode(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''));
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
      },
      pull(c) {
        if (breakOff) c.error(new Error('lost'));
        else c.close();
      },
    }));
  const start = { type: 'message_start', message: { usage: { input_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10_000, output_tokens: 1 } } };

  ok('without an allowance nothing is sent to Claude', (await ask(good)).error === 'no_allowance' && sent.length === 0);
  await m.store.change('u1', (x) => startMonth(x, MONTH));
  reply = () => stream([start, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'héllo' } }, { type: 'message_delta', usage: { output_tokens: 2000 } }, { type: 'message_stop' }]);
  const streamed = await ask(good);
  const cost = textCost('claude-opus-5-5', { input: 100, output: 2000, cacheRead: 10_000, cacheWrite: 1000 });
  ok('the answer streams through whole, and its real cost comes off', streamed.status === 200 && streamed.text.includes('héllo') && streamed.text.includes('message_stop') && balance(m.accounts.get('u1')!, NOW) === PLAN.monthly - cost && sum(m.days) === cost, [streamed.error, balance(m.accounts.get('u1')!, NOW), cost]);
  ok('our key goes to Claude and never to the person', sent[0].init.headers['x-api-key'] === 'SECRET-A' && !streamed.text.includes('SECRET'));
  ok('it is paid for before the answer ends (the server may be paused right after)', streamed.heldAtEnd === 0, streamed.heldAtEnd);
  ok('nothing stays set aside', Object.keys(m.accounts.get('u1')!.holds).length === 0);

  const before = balance(m.accounts.get('u1')!, NOW);
  reply = () => stream([start, { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: 'x'.repeat(5000) } }], true);
  await ask(good);
  const broke = before - balance(m.accounts.get('u1')!, NOW);
  ok('an answer that breaks off (or is stopped) still costs what was written', broke === textCost('claude-opus-5-5', { input: 100, output: 2000, cacheRead: 10_000, cacheWrite: 1000 }), broke);

  const still = balance(m.accounts.get('u1')!, NOW);
  reply = () => new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 529 });
  const over = await ask(good);
  ok('an error from Claude is passed on, and free', over.status === 529 && over.text.includes('overloaded') && balance(m.accounts.get('u1')!, NOW) === still);
  reply = () => new Response(JSON.stringify({ error: { message: 'invalid x-api-key SECRET-A' } }), { status: 401 });
  const ours = await ask(good);
  ok('trouble with our own key is not shown', ours.status === 503 && !ours.text.includes('SECRET'));
  reply = () => {
    throw new Error('network');
  };
  ok('no connection: free, and nothing stays set aside', (await ask(good)).error === 'network' && balance(m.accounts.get('u1')!, NOW) === still && Object.keys(m.accounts.get('u1')!.holds).length === 0);

  reply = () => Response.json({ data: [{ b64_json: 'AA' }], usage: { input_tokens: 50, input_tokens_details: { text_tokens: 50 }, output_tokens: 3700 } });
  const pic = await ask({ prompt: 'a lake', size: '2560x1440', quality: 'medium' }, 'u1', image as typeof messages);
  ok('a picture costs what it used', pic.status === 200 && still - balance(m.accounts.get('u1')!, NOW) === imageCost({ input_tokens: 50, input_tokens_details: { text_tokens: 50 }, output_tokens: 3700 }, 0), pic);

  // ---- a picture painted from the person's own photo (owner, 2026-12-31): the photo goes to the image model, and what reading it cost is charged
  {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]).toString('base64');
    ok('a reference picture: a JPEG as the extension sends it is taken; anything else is refused', cleanImage({ prompt: 'x', size: '1024x1024', quality: 'medium', reference: jpeg }).reference?.length === 404 && cleanImage({ prompt: 'x', size: '1024x1024', quality: 'medium' }).reference === null && !!why(() => cleanImage({ prompt: 'x', size: '1024x1024', quality: 'medium', reference: Buffer.alloc(400, 1).toString('base64') })) && !!why(() => cleanImage({ prompt: 'x', size: '1024x1024', quality: 'medium', reference: 'https://example.com/a.jpg' })) && !!why(() => cleanImage({ prompt: 'x', size: '1024x1024', quality: 'medium', reference: { url: 'x' } })) && !!why(() => cleanImage({ prompt: 'x', size: '1024x1024', quality: 'medium', reference: 'A'.repeat(1_400_004) })));
    const had = balance(m.accounts.get('u1')!, NOW);
    sent.length = 0;
    const used = { input_tokens: 1250, input_tokens_details: { text_tokens: 50 }, output_tokens: 1056 };
    reply = () => Response.json({ data: [{ b64_json: 'AA' }], usage: used });
    const fromPhoto = await ask({ prompt: 'the puppy, in watercolor', size: '1024x1024', quality: 'medium', background: 'transparent', reference: jpeg }, 'u1', image as typeof messages);
    const call = sent[0];
    const form = call?.init?.body as FormData;
    ok('painted from a photo: the image model\'s edits is asked, with the photo and the same words and settings', fromPhoto.status === 200 && sent.length === 1 && call.url === 'https://api.openai.com/v1/images/edits' && form instanceof FormData && (form.get('image[]') as Blob).size === 404 && (form.get('image[]') as Blob).type === 'image/jpeg' && form.get('prompt') === 'the puppy, in watercolor' && form.get('size') === '1024x1024' && form.get('n') === '1' && form.get('background') === 'transparent' && form.get('output_format') === 'webp' && !('content-type' in call.init.headers), [fromPhoto, call?.url]);
    ok('...and it costs what was used, the photo read at the picture price', had - balance(m.accounts.get('u1')!, NOW) === imageCost(used, 0) && imageCost(used, 0) === 50 * 5 + 1200 * 8 + 1056 * 30, had - balance(m.accounts.get('u1')!, NOW));
    reply = () => Response.json({ data: [{ b64_json: 'AA' }] });
    const before2 = balance(m.accounts.get('u1')!, NOW);
    await ask({ prompt: 'the puppy', size: '1024x1024', quality: 'medium', reference: jpeg }, 'u1', image as typeof messages);
    ok('an answer that does not say what it read is charged for the photo all the same', before2 - balance(m.accounts.get('u1')!, NOW) === imageCost(undefined, 1056, 4000) && imageCost(undefined, 1056, 4000) === 4000 * 8 + 1056 * 30, before2 - balance(m.accounts.get('u1')!, NOW));
    sent.length = 0;
  }

  m.limits.on = false;
  ok('the off switch stops AI for everyone', (await ask(good)).error === 'ai_off');
  m.limits.on = true;
  m.limits.dailyCap = 1;
  const count = sent.length;
  ok('so does the daily cap, before anything is sent', (await ask(good)).error === 'busy_today' && sent.length === count);
  m.limits.dailyCap = usd(25);

  // ---- Stripe
  const s = memory();
  const send = (id: string, type: string, object: object) => onStripeEvent(s.store, { id, type, data: { object: { customer: 'cus_1', ...object } } } as StripeEvent, 'price_plan');
  const invoice = (until: number, more: object = {}) => ({ amount_paid: 750, lines: { data: [{ pricing: { price_details: { price: 'price_plan' } }, period: { end: until / 1000 } }] }, ...more });
  const left = () => balance(s.accounts.get('u1') ?? freshAccount(), NOW);
  ok('a paid invoice starts the month', (await send('e1', 'invoice.paid', invoice(MONTH))) === 'done' && left() === PLAN.monthly);
  ok('the same event again changes nothing', (await send('e1', 'invoice.paid', invoice(MONTH))) === 'again' && left() === PLAN.monthly);
  ok('an invoice for nothing, for something else, or someone else’s gives nothing', (await send('e2', 'invoice.paid', invoice(MONTH + 1e9, { amount_paid: 0 }))) === 'not ours' && (await send('e3', 'invoice.paid', { amount_paid: 750, lines: { data: [{ price: 'other', period: { end: 9e9 } }] } })) === 'not ours' && (await send('e4', 'invoice.paid', invoice(MONTH + 1e9, { customer: 'cus_other' }))) === 'not ours' && left() === PLAN.monthly);
  const session = { mode: 'payment', payment_status: 'paid', metadata: { topup: '5' } };
  await send('e5', 'checkout.session.completed', { ...session, payment_status: 'unpaid' });
  await send('e6', 'checkout.session.completed', { ...session, mode: 'subscription' });
  ok('an unpaid top-up gives nothing (nor does a subscription’s checkout)', left() === PLAN.monthly);
  await send('e7', 'checkout.session.completed', session);
  ok('a paid top-up is added', left() === PLAN.monthly + PLAN.topup['5']);
  await send('e8', 'charge.refunded', { refunded: true, metadata: { topup: '5' } });
  ok('a refunded one is taken back', left() === PLAN.monthly);
  await send('t1', 'checkout.session.completed', { ...session, metadata: { topup: '10' } });
  ok('the $10 one gives its own amount', left() === PLAN.monthly + PLAN.topup['10']);
  await send('t2', 'checkout.session.completed', { ...session, metadata: { topup: '1000' } });
  await send('t3', 'charge.refunded', { refunded: true, metadata: { topup: '10' } });
  ok('a size that is not sold gives nothing; refunding the $10 one takes it all back', left() === PLAN.monthly);
  const refund = (id: string, all: number, before: number | undefined, refunded: boolean) => onStripeEvent(s.store, { id, type: 'charge.refunded', data: { object: { customer: 'cus_1', amount: 750, amount_refunded: all, refunded }, previous_attributes: { amount_refunded: before } } } as StripeEvent, 'price_plan');
  const had = left();
  const was = s.seen.length;
  await refund('p1', 250, 0, false);
  await refund('p2', 750, 250, true);
  ok('money sent back a part at a time is counted as it goes', s.seen.slice(was).join() === 'income -2500000,income -5000000' && left() === had, s.seen.slice(was));
  // a top-up refunded after some of it was used: what is left of it goes, and nothing is owed for the rest
  {
    const r = memory();
    const tell = (id: string, type: string, object: object) => onStripeEvent(r.store, { id, type, data: { object: { customer: 'cus_1', ...object } } } as StripeEvent, 'price_plan', NOW);
    await tell('u1', 'checkout.session.completed', session);
    const acct = () => r.accounts.get('u1')!;
    acct().topup -= 3_000_000; // (300 of its 400 credits are used)
    await tell('u2', 'charge.refunded', { refunded: true, metadata: { topup: '5' } });
    ok('a top-up refunded after 300 of its 400 credits were used leaves none of it, and nothing owed', acct().topup === 0, acct().topup);
    acct().topup = -20_000; // (a last request cost a little more than was left)
    await tell('u3', 'charge.refunded', { refunded: true, metadata: { topup: '10' } });
    ok('...and a balance already a little below zero is neither made worse nor forgiven', acct().topup === -20_000, acct().topup);
    await tell('u4', 'checkout.session.completed', { ...session, metadata: { topup: '10' } });
    await tell('u5', 'checkout.session.completed', session);
    await tell('u6', 'charge.refunded', { refunded: true, metadata: { topup: '5' } });
    ok('...with credits to spare, exactly the refunded top-up’s credits go', acct().topup === -20_000 + PLAN.topup['10'], acct().topup);
  }
  // the plan's own payment refunded in full: what is left of the month it paid for goes; credits bought on top stay
  {
    const r = memory();
    const tell = (id: string, type: string, object: object, created?: number) => onStripeEvent(r.store, { id, type, created, data: { object: { customer: 'cus_1', ...object } } } as StripeEvent, 'price_plan', NOW);
    const has = () => balance(r.accounts.get('u1') ?? freshAccount(), NOW);
    await tell('m1', 'invoice.paid', invoice(MONTH, { status_transitions: { paid_at: NOW / 1000 } }));
    await tell('m2', 'checkout.session.completed', session);
    r.accounts.get('u1')!.monthly.left -= 1_000_000; // (100 credits of the month are used)
    await tell('m3', 'charge.refunded', { amount: 699, amount_refunded: 300, refunded: false, created: NOW / 1000 });
    ok('part of the plan’s payment sent back takes no credits', has() === PLAN.monthly - 1_000_000 + PLAN.topup['5']);
    await tell('m4', 'charge.refunded', { amount: 699, amount_refunded: 699, refunded: true, created: (MONTH - 400 * 86_400_000) / 1000 });
    ok('an old month’s payment refunded late leaves the month now running alone', has() === PLAN.monthly - 1_000_000 + PLAN.topup['5']);
    await tell('m5', 'charge.refunded', { amount: 699, amount_refunded: 699, refunded: true, created: NOW / 1000 });
    const after = r.accounts.get('u1')!;
    ok('the running month’s payment refunded in full takes what is left of its credits (never below zero) and ends the paid month; top-up credits stay', has() === PLAN.topup['5'] && after.monthly.left === 0 && !(NOW < after.monthly.until), after.monthly);
    await tell('m6', 'customer.subscription.deleted', {});
    const told = await summary({ ...ai, store: r.store }, 'u1');
    ok('...and cancelled at once as well, the account is a free one with no month still to run', told.plan === 'free' && told.renews === null, told);
    await tell('m7', 'invoice.paid', invoice(MONTH + 31 * 86_400_000));
    ok('...subscribing again starts a full month', has() === PLAN.monthly + PLAN.topup['5']);
    await tell('m8', 'charge.refunded', { amount: 699, amount_refunded: 699, refunded: true, created: NOW / 1000 });
    ok('a month whose payment time Stripe did not say keeps its credits on a refund (nothing is guessed)', has() === PLAN.monthly + PLAN.topup['5']);
  }
  // top-ups are found by Stripe's payment id: a refund told of before the payment, and what is owed
  {
    const r = memory();
    const tell = (id: string, type: string, object: object) => onStripeEvent(r.store, { id, type, data: { object: { customer: 'cus_1', ...object } } } as StripeEvent, 'price_plan', NOW);
    const acct = () => r.accounts.get('u1')!;
    await tell('v0', 'checkout.session.completed', { ...session, payment_intent: 'pi_0' });
    await tell('v1', 'charge.refunded', { refunded: true, metadata: { topup: '5' }, payment_intent: 'pi_1' });
    ok('a top-up refund told of before its payment takes nothing from other credits', acct().topup === PLAN.topup['5'], acct());
    await tell('v2', 'checkout.session.completed', { ...session, payment_intent: 'pi_1' });
    ok('...and that payment gives no credits when Stripe tells of it afterwards', acct().topup === PLAN.topup['5'], acct());
    await tell('v3', 'charge.refunded', { refunded: true, metadata: { topup: '5' }, payment_intent: 'pi_0' });
    ok('a counted top-up refunded: its credits go', acct().topup === 0, acct());
    // a refund of the plan's payment told of first, with something owed
    acct().topup = -30_000;
    await tell('v4', 'charge.refunded', { amount: 699, amount_refunded: 699, refunded: true, created: NOW / 1000 });
    await tell('v5', 'invoice.paid', invoice(MONTH, { status_transitions: { paid_at: NOW / 1000 } }));
    ok('a month refunded before Stripe told of its payment gives nothing, and what was owed is still owed', acct().topup === -30_000 && acct().monthly.left === 0 && acct().plan === 'plus', acct());
  }
  // which payment a refund is of is told by when the payment was made (Stripe says when an invoice was paid)
  {
    const r = memory();
    const tell = (id: string, type: string, object: object) => onStripeEvent(r.store, { id, type, data: { object: { customer: 'cus_1', ...object } } } as StripeEvent, 'price_plan', NOW);
    const has = () => balance(r.accounts.get('u1') ?? freshAccount(), NOW);
    const paid = (at: number) => ({ status_transitions: { paid_at: at / 1000 } });
    const DAY = 86_400_000;
    // the month before was paid late, four days before this month's payment
    await tell('x1', 'invoice.paid', invoice(NOW - 2 * DAY, paid(NOW - 6 * DAY)));
    await tell('x2', 'invoice.paid', invoice(MONTH, paid(NOW - 2 * DAY)));
    await tell('x3', 'charge.refunded', { amount: 699, amount_refunded: 699, refunded: true, created: (NOW - 6 * DAY) / 1000 });
    ok('the month before’s payment (made days earlier, even late) refunded: the month now running keeps its credits', has() === PLAN.monthly, r.accounts.get('u1')!.monthly);
    await tell('x4', 'charge.refunded', { amount: 699, amount_refunded: 699, refunded: true, created: (NOW - 2 * DAY - 3000) / 1000 });
    ok('this month’s own payment refunded: its credits go', has() === 0, r.accounts.get('u1')!.monthly);
    // Stripe tells of a refund before the payment it is of
    await tell('x5', 'charge.refunded', { amount: 699, amount_refunded: 699, refunded: true, created: (NOW - 1000) / 1000 });
    await tell('x6', 'invoice.paid', invoice(MONTH + 31 * DAY, paid(NOW)));
    ok('a refund told of before its payment: the payment gives no month afterwards', has() === 0, r.accounts.get('u1')!.monthly);
    await tell('x7', 'invoice.paid', invoice(MONTH + 62 * DAY, paid(NOW + 31 * DAY)));
    ok('...and the next payment gives a month as usual', balance(r.accounts.get('u1')!, NOW + 31 * DAY + 1000) === PLAN.monthly, r.accounts.get('u1')!.monthly);
  }
  // cancelled or paused in Stripe's portal (customer.subscription.updated)
  const subEvent = (id: string, created: number, more: object) => onStripeEvent(s.store, { id, type: 'customer.subscription.updated', created, data: { object: { customer: 'cus_1', status: 'active', items: { data: [{ price: { id: 'price_plan' }, current_period_end: MONTH / 1000 }] }, cancel_at_period_end: false, cancel_at: null, pause_collection: null, ...more } } } as StripeEvent, 'price_plan');
  const said = async () => summary({ ...ai, store: s.store }, 'u1');
  await subEvent('c1', 100, { cancel_at_period_end: true });
  const cancelled = await said();
  ok('cancelled to stop at the month’s end: said, with when', cancelled.ends === MONTH && cancelled.planPaused === null && cancelled.renews === MONTH, cancelled);
  ok('...in the words both apps show', planWords(cancelled, () => 'D') === 'Your plan is cancelled and ends on D. Until then you keep its credits, Bold and Ultra.');
  await subEvent('c2', 99, { cancel_at_period_end: false });
  ok('...a late message never undoes a newer one', (await said()).ends === MONTH);
  await subEvent('c3', 101, { cancel_at_period_end: false });
  ok('...undone (renewed again): renews', (await said()).ends === null && planWords(await said(), () => 'D') === 'Your plan renews on D.');
  await subEvent('c4', 102, { pause_collection: { behavior: 'void', resumes_at: (MONTH + 30 * 86_400_000) / 1000 } });
  const pausedNow = await said();
  ok('paused: said, with when it resumes', pausedNow.planPaused?.resumes === MONTH + 30 * 86_400_000 && /^Your plan is paused until R: no payments are taken and no new monthly credits come\. This month’s credits, Bold and Ultra last until M\.$/.test(planWords(pausedNow, (ms) => (ms === MONTH ? 'M' : 'R'))), pausedNow);
  const pausedAcc = s.accounts.get('u1')!;
  ok('...a paused plan keeps its paid month', paying(pausedAcc, NOW) && hasPlan(pausedAcc, MONTH - 1));
  ok('...but nothing after it', !hasPlan(pausedAcc, MONTH + 1));
  ok('...while a plan that is not paused is still had between its months (the next payment is on its way)', hasPlan({ ...pausedAcc, sub: undefined }, MONTH + 1));
  await subEvent('c5', 103, { pause_collection: null });
  ok('...resumed: renews again', (await said()).planPaused === null && hasPlan(s.accounts.get('u1')!, MONTH + 1));
  // a renewal whose payment failed: Stripe tries again (past_due), and may stop trying (unpaid)
  await subEvent('f1', 110, { status: 'past_due' });
  const failed = await said();
  ok('a failed renewal payment is said, with what to do', failed.paymentFailed === true && /^Your last payment didn’t go through\. Update your card under Manage or cancel plan to keep your plan\. This month’s credits, Bold and Ultra last until M\.$/.test(planWords(failed, () => 'M')), failed);
  ok('...past the paid month: nothing, and said so', !hasPlan(s.accounts.get('u1')!, MONTH + 1) && planWords({ ...failed, renews: null }, () => 'M') === 'Your last payment didn’t go through. Update your card under Manage or cancel plan to keep your plan. Bold, Ultra and new monthly credits are on hold until a payment goes through.');
  await subEvent('f2', 111, { status: 'unpaid' });
  ok('...still so once Stripe stops trying', (await said()).paymentFailed === true);
  await subEvent('f3', 112, { status: 'active' });
  ok('...paid after all: renews again', (await said()).paymentFailed === false && hasPlan(s.accounts.get('u1')!, MONTH + 1));
  ok('another product’s subscription is not ours', (await subEvent('c6', 104, { items: { data: [{ price: { id: 'price_other' } }] } })) === 'not ours');
  await send('e9', 'customer.subscription.deleted', {});
  ok('...a plan that has ended says nothing of being cancelled or paused', (await said()).ends === null && (await said()).planPaused === null);
  ok('after cancelling, the month already paid for stays usable', s.accounts.get('u1')!.plan === 'free' && left() === PLAN.monthly);
  await send('e10', 'charge.dispute.created', {});
  ok('a disputed payment freezes the account', why(() => hold(s.accounts.get('u1')!, 'q', 1, NOW)) === 'frozen');
  ok('the dashboard hears of payments, once each', s.seen.filter((x) => x === 'subscribed').length === 1 && s.seen.filter((x) => x === 'income 7500000').length === 1 && s.seen.includes('topups') && s.seen.includes('cancelled'), s.seen);
  const shown = await summary({ ...ai, store: s.store }, 'u1');
  ok('the extension is told the plan and what is left', shown.frozen && shown.plan === 'free' && shown.left === PLAN.monthly && shown.renews === MONTH, shown);

  // ---- themes from the library
  const lib = freshAccount();
  takeTheme(lib, 't1', NOW);
  takeTheme(lib, 't2', NOW);
  ok('without paying: two decorative themes, ever', why(() => takeTheme(lib, 't3', NOW)) === 'theme_limit');
  ok('...getting one of them again is free', why(() => takeTheme(lib, 't1', NOW)) === '' && lib.themes.had.length === 2);
  ok('...and a new month gives no more', why(() => takeTheme(lib, 't3', Date.UTC(2027, 0, 1))) === 'theme_limit' && why(() => takeTheme(lib, 't2', Date.UTC(2027, 0, 2))) === '');
  const sub = freshAccount();
  startMonth(sub, MONTH);
  for (let i = 0; i < 200; i++) takeTheme(sub, `s${i}`, NOW);
  ok('subscribers: as good as unlimited, not the whole library at once', why(() => takeTheme(sub, 'more', NOW)) === 'theme_limit');
  const left2 = freshAccount();
  startMonth(left2, MONTH);
  endPlan(left2);
  takeTheme(left2, 'a', NOW);
  ok('after cancelling, the month paid for still counts', why(() => takeTheme(left2, 'b', NOW)) === '');

  // ---- the dashboard's numbers
  const q = memory();
  await wasStopped(q.store, 'u', 'no_allowance', false, NOW);
  await wasStopped(q.store, 'v', 'no_allowance', true, NOW);
  await wasStopped(q.store, 'v', 'theme_limit', true, NOW);
  await wasStopped(q.store, 'v', 'frozen', true, NOW);
  ok('running into a limit is counted: no plan is not the same as a plan used up', q.seen.join() === 'noPlan,hit u noPlan,ranOut,hit v ranOut' && q.firsts.has('u noPlan') && q.firsts.size === 1, q.seen);
  const broken = { ...ai, store: { ...memory().store, note: async () => Promise.reject(new Error('x')), hit: async () => Promise.reject(new Error('x')) } as Store };
  const refusedAs = await messages(broken, 'nobody', { model: 'claude-sonnet-5-5', messages: [{ role: 'user', content: 'x' }] }, { head() {}, write() {}, end() {} }, new AbortController().signal).then(() => '', (e: { code?: string }) => e.code);
  ok('counting that fails changes nothing', refusedAs === 'no_allowance', refusedAs);
  for (let i = 0; i < 3; i++) await countVisit(q.store, 'a', i === 1, NOW);
  await countVisit(q.store, 'b', false, NOW);
  const times = (x: string) => q.seen.filter((y) => y === x).length;
  ok('visitors are counted once a day, pages each time', times('visitors') === 2 && times('views') === 4 && times('themeViews') === 1);
  const days = lastDays(30, NOW);
  const at = (d: number) => NOW - d * 86_400_000;
  const r = report(days, new Map([[days[29], { spent: 5, freeSpent: 2, revenue: 9, models: { a: 3, b: 2 }, n: { visitors: 4 } }], [days[0], { spent: 1, models: { b: 4 }, n: { visitors: 1 } }], ['2020-01-01', { spent: 1000 }]]), [
    { joined: at(9), previewed: at(8), downloaded: at(7), paid: at(6) },
    { joined: at(9), previewed: at(8) },
    { joined: at(9), paid: at(8), previewed: at(5) },
    { joined: at(400), previewed: at(300), paid: at(3) },
  ]);
  ok('days add up, and others do not count', days.length === 30 && days[29] === '2026-12-07' && r.spent === 6 && r.freeSpent === 2 && r.revenue === 9 && r.n.visitors === 5 && r.models[0].join() === 'b,6', r);
  ok('what led to subscribing: of those who did it lately, not those who had subscribed already', r.led.previewedPaid.of === 2 && r.led.previewedPaid.became === 1 && r.led.previewedDownloaded.became === 1 && r.led.joinedPaid.of === 3 && r.led.joinedPaid.became === 2 && r.led.freeAiPaid.of === 0, r.led);

  // ---- before it opens
  const door = { open: false, emails: ['me@example.com'] };
  ok('closed: only those on the list, however they write their address', letIn(door, ' Me@Example.com ') && !letIn(door, 'you@example.com') && !letIn(door, '') && letIn({ ...door, open: true }, 'you@example.com'));
  const w = memory();
  const join = (e: unknown, who = 'v') => joinWaitlist(w.store, e, who, NOW);
  ok('the waitlist takes an address once', (await join('A@b.co')) === 'ok' && (await join('a@B.co')) === 'ok' && w.waitlist.size === 1);
  ok('...and nothing that is not one', (await join('nope', 'x')) === 'bad' && (await join({ a: 1 }, 'x')) === 'bad' && (await join('a@b', 'x')) === 'bad' && w.waitlist.size === 1);
  for (let i = 0; i < 4; i++) await join(`n${i}@b.co`);
  ok('one visitor cannot fill it', (await join('more@b.co')) === 'too_many' && (await join('more@b.co', 'other')) === 'ok');

  // ---- the admin dashboard’s settings
  const admin = (raw: unknown) => cleanSettings(raw, 'Me@example.com');
  ok('only what is given changes; addresses are tidied', JSON.stringify(admin({ open: true, emails: [' A@b.co', 'a@b.co', ''], other: 1 })) === JSON.stringify({ open: true, emails: ['a@b.co'] }));
  ok('nonsense is refused, with why', [{ open: 'yes' }, { dailyCapUsd: -1 }, { dailyCapUsd: NaN }, { dailyCapUsd: 1e9 }, { emails: 'a@b.co' }, { emails: ['nope'] }].every((r) => typeof admin(r) === 'string'));
  const asked = admin({ contact: { support: ' Help@Example.com ', safety: '', agent: ' A. Gent ' } });
  ok('addresses to write to: any left empty is the usual one', typeof asked === 'object' && JSON.stringify(asked.contact) === JSON.stringify({ support: 'help@example.com', safety: 'abuse@webwhimsy.com', copyright: 'abuse@webwhimsy.com', waitlist: 'hello@webwhimsy.com', address: '', agent: 'A. Gent' }), asked);
  ok('...which have to be addresses', [{ contact: { support: 'x' } }, { contact: { support: 'a@b.co', safety: '"><x@y.zz' } }].every((r) => typeof admin(r) === 'string'));
  ok('until they are set, there are the usual ones', contactFrom(undefined).support === 'help@webwhimsy.com' && contactFrom(undefined).safety === 'abuse@webwhimsy.com' && contactFrom(undefined).waitlist === 'hello@webwhimsy.com' && contactFrom({ support: 'nonsense', copyright: 'c@d.co' }).support === 'help@webwhimsy.com' && contactFrom({ support: 'nonsense', copyright: 'c@d.co' }).copyright === 'c@d.co');
  ok('an admin cannot remove themselves', typeof admin({ admins: ['x@y.co'] }) === 'string' && typeof admin({ admins: ['me@example.com', 'x@y.co'] }) === 'object');

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
