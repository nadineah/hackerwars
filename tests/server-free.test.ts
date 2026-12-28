// The free tier (server/src/core): the introductory AI, the ceilings on everyone's free use together, what comes with
// paying, themes without paying, admins. With no network and no database; requests are sent as someone would send them
// straight to the server, past the extension.
import { sortThemes, balance, decorativeHad, freshAccount, hold, introLeft, paying, Refused, release, settle, startMonth, addTopup, adminMonth, endPlan, takeTheme, themesLeft, type Account } from '../server/src/core/account';
import { cleanGemini, cleanMessages, cleanOpenAI, gemini, image, messages, openai, summary, type Ai, type Who } from '../server/src/core/ai';
import { freeUsed, freshFreeUse, reached, reserveFree, resetsAt, settleFree } from '../server/src/core/freecap';
import { imageCost, PLAN, textCost, usd } from '../server/src/core/money';
import { cleanSettings } from '../server/src/core/settings';
import { report, wasStopped } from '../server/src/core/stats';
import type { Store } from '../server/src/core/store';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const why = (fn: () => unknown): string => {
  try {
    fn();
    return '';
  } catch (e) {
    return e instanceof Refused ? e.code : e instanceof Error ? e.message : String(e);
  }
};

const DAY = 86_400_000;
/** Wednesday 16 December 2026, noon (UTC). The week began on Monday the 14th and ends with Sunday the 20th. */
const WED = Date.UTC(2026, 11, 16, 12);
const MONTH = WED + 30 * DAY;

function memory() {
  const accounts = new Map<string, Account>();
  const days: Record<string, { spent: number; free: number; admin: number }> = {};
  const limits = { on: true, dailyCap: usd(25), freeDay: PLAN.freeCaps.day, freeWeek: PLAN.freeCaps.week };
  const free = freshFreeUse();
  const seen: string[] = [];
  const firsts = new Set<string>();
  const get = (uid: string) => structuredClone(accounts.get(uid) ?? freshAccount());
  const day = (d: string) => (days[d] ??= { spent: 0, free: 0, admin: 0 });
  const store: Partial<Store> = {
    change: async (uid, fn) => {
      const a = get(uid);
      const r = fn(a);
      accounts.set(uid, a);
      return r;
    },
    spentOn: async (d) => day(d).spent,
    addSpend: async (d, _u, _w, cost, as) => {
      if (as.admin) day(d).admin += cost;
      else {
        day(d).spent += cost;
        day(d).free += as.free ?? 0;
      }
    },
    // (read, changed and saved in one go: what a transaction gives)
    freeUse: async (fn) => fn(free),
    note: async (_d, what) => void seen.push(what),
    first: async (uid, step) => !firsts.has(`${uid} ${step}`) && !!firsts.add(`${uid} ${step}`),
    hit: async (uid, limit) => void seen.push(`hit ${uid} ${limit}`),
    limits: async () => limits,
  };
  return { store: store as Store, accounts, days, limits, free, seen };
}

void (async () => {
  // ---------------------------------------------------------------- the introductory AI, in an account
  const a = freshAccount();
  ok('a new account has $0.50 of introductory AI, once', a.intro === PLAN.intro && balance(a, WED) === PLAN.intro && PLAN.intro === usd(0.5));
  ok('...and does not count as paying', !paying(a, WED));
  ok('a request of theirs comes out of it', hold(a, 'r1', usd(0.1), WED).free === true && a.holds.r1.free === true);
  const took = settle(a, 'r1', usd(0.25), WED);
  ok('...what it really cost is taken, and counted as given away', !!took && took.given === usd(0.25) && a.intro === PLAN.intro - usd(0.25) && a.topup === 0 && a.used.ever === usd(0.25), [took, a.intro]);
  ok('...and it is paid for once', settle(a, 'r1', usd(0.25), WED) === false && a.intro === PLAN.intro - usd(0.25));
  hold(a, 'r2', usd(1), WED);
  ok('two requests at once cannot spend the same introductory AI: the second is told to wait while the first runs', a.holds.r2.amount === PLAN.intro - usd(0.25) && why(() => hold(a, 'r3', usd(0.1), WED)) === 'wait');
  settle(a, 'r2', PLAN.intro - usd(0.26), WED);
  ok('with less than a request’s worth left, nothing more starts', a.intro === usd(0.01) && why(() => hold(a, 'r4', 1, WED)) === 'no_allowance');
  ok('it never comes back: not next month, not next year', why(() => hold(a, 'r5', 1, WED + 40 * DAY)) === 'no_allowance' && why(() => hold(a, 'r6', 1, WED + 400 * DAY)) === 'no_allowance' && a.intro === usd(0.01));

  // what a request is known to cost before it starts (what it sends, a picture's price) has to be covered
  const tight = freshAccount();
  ok('a request that sends more than the introductory AI covers does not start', why(() => hold(tight, 'big', usd(3), WED, PLAN.intro + usd(0.01))) === 'no_allowance' && !tight.holds.big && tight.intro === PLAN.intro);
  ok('...one whose sending is covered does, though what it writes back might still go over', hold(tight, 'fits', usd(3), WED, PLAN.intro).free === true && tight.holds.fits.amount === PLAN.intro);
  settle(tight, 'fits', PLAN.intro - usd(0.05), WED);
  ok('...and with little left, a small request still starts while a larger one does not', why(() => hold(tight, 'more', usd(1), WED, usd(0.06))) === 'no_allowance' && hold(tight, 'less', usd(1), WED, usd(0.04)).free === true);

  // subscribing after using some of the free credits: that use is still this month's
  const joiner = freshAccount();
  hold(joiner, 's1', usd(0.1), WED);
  settle(joiner, 's1', usd(0.04), WED);
  startMonth(joiner, WED + 30 * DAY);
  ok('the first month of a plan still counts what was used on the free credits before it', joiner.used.month === usd(0.04) && joiner.used.ever === usd(0.04) && balance(joiner, WED) === PLAN.monthly + PLAN.intro - usd(0.04), joiner.used);
  startMonth(joiner, WED + 60 * DAY);
  ok('...and a renewal starts the count afresh', joiner.used.month === 0 && joiner.used.ever === usd(0.04));

  const over = freshAccount();
  hold(over, 'x', PLAN.intro, WED);
  const overTook = settle(over, 'x', usd(0.75), WED);
  ok('a last request that cost more than was left: all of it was given away, the rest is owed', !!overTook && overTook.given === usd(0.75) && over.intro === 0 && over.topup === PLAN.intro - usd(0.75) && balance(over, WED) === PLAN.intro - usd(0.75), [overTook, over]);

  const sub = freshAccount();
  startMonth(sub, MONTH);
  ok('with a plan: paying, and what was paid for is used first', paying(sub, WED) && hold(sub, 'p', usd(1), WED).free === false);
  settle(sub, 'p', usd(1), WED);
  ok('...the introductory AI is untouched meanwhile', sub.intro === PLAN.intro && sub.monthly.left === PLAN.monthly - usd(1));
  sub.monthly.left = usd(0.05);
  hold(sub, 'q', usd(1), WED);
  const spill = settle(sub, 'q', usd(0.2), WED);
  ok('a paid request that cost more than was left is owed: it never goes on into the introductory AI (which only requests set aside under the ceilings spend)', !!spill && spill.given === 0 && sub.monthly.left === 0 && sub.intro === PLAN.intro && sub.topup === -usd(0.15), [spill, sub]);
  ok('...and then requests come out of the introductory AI', hold(sub, 'q2', usd(0.1), WED).free === true);
  release(sub, 'q2');
  ok('a request that was not begun leaves nothing set aside', Object.keys(sub.holds).length === 0);

  const bought = freshAccount();
  addTopup(bought, '5');
  ok('AI bought on top counts as paying, until it is used up', paying(bought, WED) && (bought.topup = 0) === 0 && !paying(bought, WED));
  const ended = freshAccount();
  startMonth(ended, MONTH);
  endPlan(ended);
  ok('after cancelling: paying until the month paid for is over, then not', paying(ended, WED) && !paying(ended, MONTH + 1));
  ok('an account from before (no introductory AI recorded) is read as having none taken yet', introLeft({ ...freshAccount(), intro: undefined as unknown as number }) === 0);

  // ---------------------------------------------------------------- the ceilings, by themselves
  const caps = { day: usd(15), week: usd(75) };
  ok('a ceiling starts afresh at midnight (UTC); the week on Monday', resetsAt('day', WED) === Date.UTC(2026, 11, 17) && resetsAt('week', WED) === Date.UTC(2026, 11, 21) && resetsAt('week', Date.UTC(2026, 11, 20, 23, 59)) === Date.UTC(2026, 11, 21) && resetsAt('week', Date.UTC(2026, 11, 21)) === Date.UTC(2026, 11, 28));
  const u = freshFreeUse();
  ok('under the ceilings a request is let in, its worst case set aside', reserveFree(u, 'a', usd(0.5), WED, caps) === 'ok' && freeUsed(u, WED).held === usd(0.5));
  settleFree(u, 'a', usd(0.2), WED);
  ok('...and afterwards only what it really cost counts', JSON.stringify(freeUsed(u, WED)) === JSON.stringify({ day: usd(0.2), week: usd(0.2), held: 0 }));
  settleFree(u, null, usd(14.5), WED);
  ok('one that would pass the day’s ceiling is refused; one that still fits is not', reserveFree(u, 'b', usd(0.31), WED, caps) === 'day' && reserveFree(u, 'c', usd(0.3), WED, caps) === 'ok');
  ok('...what is set aside for requests under way counts too', reserveFree(u, 'd', 1, WED, caps) === 'day' && reached(u, caps, WED) === null);
  ok('a request that never reported back is let go after a while', reserveFree(u, 'e', usd(0.3), WED + 16 * 60_000, caps) === 'ok');
  settleFree(u, 'e', usd(0.3), WED + 16 * 60_000);
  ok('at the ceiling nothing more starts, however small', reached(u, caps, WED + 17 * 60_000) === 'day' && reserveFree(u, 'f', 0, WED + 17 * 60_000, caps) === 'day');
  const thu = WED + DAY;
  ok('the next day starts at nothing; the week goes on', reserveFree(u, 'g', usd(1), thu, caps) === 'ok' && freeUsed(u, thu).day === 0 && freeUsed(u, thu).week === usd(15));
  settleFree(u, 'g', usd(60), thu);
  ok('at the week’s ceiling nothing more starts, also on a new day', reached(u, caps, thu) === 'week' && reserveFree(u, 'h', 1, thu + DAY, caps) === 'week' && reserveFree(u, 'h', 1, Date.UTC(2026, 11, 20, 23, 59), caps) === 'week');
  ok('...until Monday', reserveFree(u, 'i', usd(1), Date.UTC(2026, 11, 21, 0, 0, 1), caps) === 'ok' && freeUsed(u, Date.UTC(2026, 11, 21, 0, 0, 1)).week === 0);
  ok('a ceiling of nothing stops all free use', reserveFree(freshFreeUse(), 'z', 0, WED, { day: 0, week: usd(75) }) === 'day' && reserveFree(freshFreeUse(), 'z', 1, WED, { day: usd(15), week: 0 }) === 'week');

  // ---------------------------------------------------------------- the gateway
  const m = memory();
  let now = WED;
  const sent: { url: string; body: any }[] = [];
  let reply: () => Response | Promise<Response> = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });
  let n = 0;
  const ai: Ai = { store: m.store, keys: { anthropic: 'SECRET-A', openai: 'SECRET-O', gemini: 'SECRET-G' }, fetch: (async (url: string, init: any) => (sent.push({ url, body: JSON.parse(init.body) }), reply())) as unknown as typeof fetch, now: () => now, newId: () => `id${n++}`, warn: (w) => void m.seen.push(`warn ${w}`) };
  type Asked = { status: number; text: string; error: string; resets?: number };
  const ask = async (raw: unknown, who: string | Who = 'free1', how: typeof messages = messages): Promise<Asked> => {
    const got: Asked = { status: 0, text: '', error: '' };
    await how(ai, who, raw, { head: (s) => void (got.status = s), write: (c) => void (got.text += typeof c === 'string' ? c : new TextDecoder().decode(c)), end: () => undefined }, new AbortController().signal).catch((e) => {
      got.error = e instanceof Refused ? e.code : e.message;
      if (e instanceof Refused) got.resets = e.resets;
    });
    return got;
  };
  /** A Claude request as the extension sends it for the designer, on Opus: about 4 cents as answered above. */
  const claude = (more: object = {}) => ({ model: 'claude-opus-5-5', max_tokens: 2000, messages: [{ role: 'user', content: 'make it cosy' }], output_config: { effort: 'low' }, ...more });
  const cost = textCost('claude-opus-5-5', { input: 1000, output: 2000, cacheRead: 0, cacheWrite: 0 });
  const worst = cleanMessages(claude()).worst;
  const acc = (uid: string) => m.accounts.get(uid) ?? freshAccount();
  const today = () => m.days[new Date(now).toISOString().slice(0, 10)] ?? { spent: 0, free: 0, admin: 0 };

  const first = await ask(claude({ level: 2 }));
  ok('someone who never paid can use AI at once, out of their introductory AI', first.status === 200 && !first.error && acc('free1').intro === PLAN.intro - cost && sent.length === 1, [first, acc('free1')]);
  ok('...it is counted as free use: in the day’s numbers and under the ceilings, and nothing stays set aside', today().spent === cost && today().free === cost && m.free.daySpent === cost && m.free.weekSpent === cost && Object.keys(m.free.holds).length === 0 && Object.keys(acc('free1').holds).length === 0, [today(), m.free]);
  ok('the first two intensity levels are free (and a request that names none)', !(await ask(claude({ level: 1 }))).error && !(await ask(claude())).error);

  // what comes with paying, asked for straight at the server
  const before = sent.length;
  const bold = await ask(claude({ level: 3 }));
  const ultra = await ask(claude({ level: 4 }));
  ok('Bold and Ultra are refused without paying, before anything is sent or set aside', bold.error === 'plus_only' && ultra.error === 'plus_only' && sent.length === before && Object.keys(acc('free1').holds).length === 0 && Object.keys(m.free.holds).length === 0);
  ok('...and the refusal is counted for the dashboard', m.seen.includes('plusOnly') && m.seen.includes('hit free1 plusOnly'));
  ok('...on every provider', (await ask({ model: 'gemini-helium', level: 4, body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }] } }, 'free1', gemini)).error === 'plus_only' && (await ask({ model: 'gpt-6.2-sol', level: 3, body: { input: [{ role: 'user', content: 'hi' }] } }, 'free1', openai)).error === 'plus_only' && sent.length === before);
  ok('saying one is an admin, or someone else, in the request changes nothing', (await ask(claude({ level: 4, admin: true, uid: 'boss', plan: 'plus', paying: true }))).error === 'plus_only');

  await ask(claude({ output_config: { effort: 'high' } }));
  ok('asking to think harder without paying: it is sent on as low', sent.at(-1)!.body.output_config.effort === 'low', sent.at(-1)!.body);
  const { output_config: _none, ...silent } = claude();
  await ask(silent);
  ok('...also when nothing is said (which would mean high)', sent.at(-1)!.body.output_config?.effort === 'low', sent.at(-1)!.body);
  reply = () => Response.json({ usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 100 } });
  await ask({ model: 'gemini-helium', body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'high' } } } }, 'free1', gemini);
  const gHigh = sent.at(-1)!.body.generationConfig;
  await ask({ model: 'gemini-helium', body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }] } }, 'free1', gemini);
  const gNone = sent.at(-1)!.body.generationConfig;
  await ask({ model: 'gemini-helium', body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } } } }, 'free1', gemini);
  ok('the same on Gemini (less than low stays as it is)', gHigh.thinkingConfig.thinkingLevel === 'low' && gNone.thinkingConfig.thinkingLevel === 'low' && sent.at(-1)!.body.generationConfig.thinkingConfig.thinkingLevel === 'minimal', [gHigh, gNone]);
  reply = () => Response.json({ usage: { input_tokens: 100, output_tokens: 100 } });
  await ask({ model: 'gpt-6.2-sol', body: { input: [{ role: 'user', content: 'hi' }], reasoning: { effort: 'high' }, include: ['reasoning.encrypted_content'] } }, 'free1', openai);
  const oHigh = sent.at(-1)!.body;
  await ask({ model: 'gpt-6.2-sol', body: { input: [{ role: 'user', content: 'hi' }] } }, 'free1', openai);
  ok('...and on OpenAI', oHigh.reasoning.effort === 'low' && oHigh.include?.[0] === 'reasoning.encrypted_content' && sent.at(-1)!.body.reasoning.effort === 'low', [oHigh, sent.at(-1)!.body]);
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });

  // paying
  await m.store.change('sub1', (x) => startMonth(x, MONTH));
  const paidBefore = { ...m.free };
  const full = await ask(claude({ level: 4, output_config: { effort: 'high' } }), 'sub1');
  ok('paying: every level, and thinking as hard as asked', !full.error && sent.at(-1)!.body.output_config.effort === 'high');
  ok('...what was paid for is no free use: not under the ceilings', m.free.daySpent === paidBefore.daySpent && acc('sub1').intro === PLAN.intro && acc('sub1').monthly.left === PLAN.monthly - cost);
  await ask({ model: 'gemini-helium', level: 3, body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'high' } } } }, 'sub1', gemini);
  ok('...on Gemini too', sent.at(-1)!.body.generationConfig.thinkingConfig.thinkingLevel === 'high');
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });

  // using it up
  let asked = 0;
  let last: Asked = first;
  while (!last.error && asked < 40) (last = await ask(claude(), 'free2')), asked++;
  ok('the introductory AI is used up after about 50 cents; then nothing more is sent', last.error === 'no_allowance' && asked === Math.ceil((PLAN.intro - 20_000) / cost) + 1 && acc('free2').intro < 20_000 + cost, [asked, last, acc('free2').intro]);
  ok('...and a request that asks for nothing free (a picture) is refused the same', (await ask({ prompt: 'a lake', size: '1024x1024', quality: 'low' }, 'free2', image as typeof messages)).error === 'no_allowance');

  // the ceilings on everyone's free use together
  const dayUsed = m.free.daySpent;
  m.limits.freeDay = dayUsed + worst - 1;
  const sentBefore = sent.length;
  const introBefore = acc('free3').intro;
  const capped = await ask(claude(), 'free3');
  ok('at the day’s ceiling a free request is refused before anything is sent, and says when it starts afresh', capped.error === 'free_cap_day' && capped.resets === Date.UTC(2026, 11, 17) && sent.length === sentBefore, capped);
  ok('...their credit is safe, and nothing stays set aside', acc('free3').intro === introBefore && Object.keys(acc('free3').holds).length === 0 && Object.keys(m.free.holds).length === 0);
  ok('...the dashboard hears of it', m.seen.includes('freeCap'));
  ok('...a picture is held to it too', (await ask({ prompt: 'a lake', size: '2560x1440', quality: 'high' }, 'free3', image as typeof messages)).error === 'free_cap_day');
  ok('...someone paying is not held to it', !(await ask(claude({ level: 4 }), 'sub1')).error);
  m.limits.freeDay = dayUsed;
  const told = await summary(ai, 'free3');
  ok('...and the extension is told, with the time', told.paused?.kind === 'day' && told.paused.resets === Date.UTC(2026, 11, 17) && told.intro === PLAN.intro && told.left === PLAN.intro, told);
  ok('...someone paying, or with nothing free left, is not told so', (await summary(ai, 'sub1')).paused === null && (await summary(ai, 'free2')).paused === null);
  now = Date.UTC(2026, 11, 17, 0, 0, 1);
  ok('after midnight (UTC) it goes on', !(await ask(claude(), 'free3')).error && acc('free3').intro === PLAN.intro - cost && (await summary(ai, 'free3')).paused === null);
  m.limits.freeDay = usd(15);
  m.limits.freeWeek = m.free.weekSpent + worst - 1;
  const week = await ask(claude(), 'free3');
  ok('the week’s ceiling: refused, until Monday', week.error === 'free_cap_week' && week.resets === Date.UTC(2026, 11, 21), week);
  now = Date.UTC(2026, 11, 19, 9);
  ok('...also on the days after, when the day’s own ceiling is far away', (await ask(claude(), 'free3')).error === 'free_cap_week');
  m.limits.freeWeek = m.free.weekSpent;
  const toldWeek = await summary(ai, 'free3');
  ok('...and the extension is told so', toldWeek.paused?.kind === 'week' && toldWeek.paused.resets === Date.UTC(2026, 11, 21), toldWeek);
  now = Date.UTC(2026, 11, 21, 0, 0, 1);
  ok('...and on Monday it goes on', !(await ask(claude(), 'free3')).error);
  m.limits.freeWeek = usd(75);

  // many at once, close to the ceiling
  now = Date.UTC(2026, 11, 22, 12);
  m.limits.freeDay = Math.floor(worst * 3.5);
  let open: (() => void)[] = [];
  reply = () => new Promise<Response>((done) => open.push(() => done(Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } }))));
  const rush = Array.from({ length: 12 }, (_, i) => ask(claude(), `rush${i}`));
  await new Promise((r) => setTimeout(r, 20));
  const started = open.length;
  for (const go of open) go();
  const rushed = await Promise.all(rush);
  ok('twelve people at once with room for three: three are answered, nine refused, the ceiling is not passed', started === 3 && rushed.filter((r) => !r.error).length === 3 && rushed.filter((r) => r.error === 'free_cap_day').length === 9 && m.free.daySpent === 3 * cost && m.free.daySpent <= m.limits.freeDay, [started, rushed.map((r) => r.error), m.free]);
  ok('...and nothing stays set aside for any of them', Object.keys(m.free.holds).length === 0 && Array.from({ length: 12 }, (_, i) => acc(`rush${i}`)).every((x) => Object.keys(x.holds).length === 0));
  open = [];
  const same = Array.from({ length: 6 }, () => ask(claude(), 'rushA'));
  await new Promise((r) => setTimeout(r, 20));
  for (const go of open) go();
  const sameDone = await Promise.all(same);
  ok('one person asking many times at once gains nothing by it', m.free.daySpent <= m.limits.freeDay && sameDone.every((r) => r.error === 'free_cap_day' || r.error === 'too_many') && Object.keys(acc('rushA').holds).length === 0 && acc('rushA').intro === PLAN.intro, [sameDone.map((r) => r.error), m.free.daySpent]);
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });
  m.limits.freeDay = usd(15);

  // a request that breaks: the ceiling's room comes back
  reply = () => {
    throw new Error('network');
  };
  const heldBefore = m.free.daySpent;
  ok('a request that fails costs nothing and leaves nothing set aside under the ceilings', (await ask(claude(), 'free4')).error === 'network' && m.free.daySpent === heldBefore && Object.keys(m.free.holds).length === 0 && acc('free4').intro === PLAN.intro);
  reply = () => Response.json({ usage: { input_tokens: 1000, output_tokens: 2000 } });

  // admins
  const boss: Who = { uid: 'boss', admin: true };
  await m.store.change('boss', (x) => adminMonth(x, PLAN.admin, now));
  const bossDay = { ...today() };
  const freeNow = m.free.daySpent;
  m.limits.freeDay = 0;
  m.limits.freeWeek = 0;
  m.limits.dailyCap = 1;
  const bossAsk = await ask(claude({ level: 4, output_config: { effort: 'high' } }), boss);
  ok('an admin: every level, thinking as asked, and no ceiling stops them', !bossAsk.error && sent.at(-1)!.body.output_config.effort === 'high', bossAsk);
  ok('...their use is counted apart: not in the day’s total, not under the ceilings', today().admin === (bossDay.admin ?? 0) + cost && today().spent === bossDay.spent && m.free.daySpent === freeNow, [today(), bossDay]);
  await m.store.change('boss', (x) => void (x.monthly.left = 0));
  const bossFree = await ask(claude({ level: 4 }), boss);
  ok('...also when their monthly AI is used up and it comes out of their introductory AI', !bossFree.error && m.free.daySpent === freeNow && Object.keys(m.free.holds).length === 0 && today().spent === bossDay.spent, [bossFree, m.free]);
  ok('...while everyone else is stopped by those ceilings', (await ask(claude(), 'free4')).error === 'busy_today');
  m.limits.dailyCap = usd(25);
  ok('...by the ceiling on free use', (await ask(claude(), 'free4')).error === 'free_cap_week');
  const bossTold = await summary(ai, boss);
  ok('the extension is told an admin has everything', bossTold.admin && bossTold.paying && bossTold.themesLeft === null && bossTold.paused === null, bossTold);
  m.limits.on = false;
  ok('the off switch is for everyone, admins too', (await ask(claude(), boss)).error === 'ai_off');
  m.limits.on = true;
  m.limits.freeDay = usd(15);
  m.limits.freeWeek = usd(75);

  const toldFree = await summary(ai, 'new1');
  ok('what the extension is told of a new account', toldFree.plan === 'free' && !toldFree.paying && !toldFree.admin && toldFree.intro === PLAN.intro && toldFree.left === PLAN.intro && toldFree.themesLeft === 2 && toldFree.paused === null, toldFree);
  ok('...and of someone paying', (await summary(ai, 'sub1')).paying === true && (await summary(ai, 'sub1')).themesLeft === null);

  // ---------------------------------------------------------------- themes
  const lib = freshAccount();
  takeTheme(lib, 'd1', WED);
  takeTheme(lib, 'd2', WED);
  ok('without paying: two decorative themes, ever', why(() => takeTheme(lib, 'd3', WED)) === 'theme_limit' && why(() => takeTheme(lib, 'd3', WED + 400 * DAY)) === 'theme_limit' && themesLeft(lib, WED) === 0);
  ok('...getting one of them again uses nothing up', why(() => takeTheme(lib, 'd1', WED)) === '' && why(() => takeTheme(lib, 'd2', WED + 90 * DAY)) === '' && lib.themes.had.length === 2);
  for (let i = 0; i < 60; i++) takeTheme(lib, `easy${i}`, WED, { open: true });
  ok('accessibility themes: as many as they like, never counted', lib.themes.had.length === 62 && decorativeHad(lib) === 2 && why(() => takeTheme(lib, 'easy1', WED, { open: true })) === '' && lib.themes.had.length === 62);
  const easyFirst = freshAccount();
  for (let i = 0; i < 5; i++) takeTheme(easyFirst, `easy${i}`, WED, { open: true });
  ok('...and taking them first leaves both decorative ones', themesLeft(easyFirst, WED) === 2 && why(() => (takeTheme(easyFirst, 'd1', WED), takeTheme(easyFirst, 'd2', WED))) === '' && why(() => takeTheme(easyFirst, 'd3', WED)) === 'theme_limit');
  ok('...a decorative theme does not become free by being asked for as one already had', why(() => takeTheme(lib, 'd9', WED)) === 'theme_limit');
  const fan = freshAccount();
  startMonth(fan, MONTH);
  for (let i = 0; i < 40; i++) takeTheme(fan, `p${i}`, WED);
  ok('paying: no such limit', fan.themes.had.length === 40 && themesLeft(fan, WED) === null);
  endPlan(fan);
  ok('...after the plan has ended: no new ones, but every one had before again', why(() => takeTheme(fan, 'p99', MONTH + 1)) === 'theme_limit' && why(() => takeTheme(fan, 'p7', MONTH + 1)) === '' && themesLeft(fan, MONTH + 1) === 0 && why(() => takeTheme(fan, 'easyX', MONTH + 1, { open: true })) === '');
  // an account from before the free tier: its themes were never sorted
  const early: Account = { ...freshAccount(), themes: { had: ['e1', 'e2', 'e3', 'd1'], month: '2026-11', count: 1 } };
  ok('an account from before the free tier counts everything it has as decorative, until it is sorted', decorativeHad(early) === 4 && !early.themes.sorted);
  sortThemes(early, (id) => id.startsWith('e'));
  ok('...sorted, its accessibility themes are not counted: one decorative theme is still theirs to take', early.themes.sorted === true && decorativeHad(early) === 1 && themesLeft(early, WED) === 1 && why(() => takeTheme(early, 'd2', WED)) === '' && why(() => takeTheme(early, 'd3', WED)) === 'theme_limit', early.themes);
  const mixed: Account = { ...freshAccount(), themes: { had: ['e1', 'd1', 'd2'], month: '', count: 0 } };
  takeTheme(mixed, 'e1', WED, { open: true });
  ok('...and getting one of them again notes what it is', mixed.themes.open?.join() === 'e1' && decorativeHad(mixed) === 2);
  ok('a new account needs no sorting', freshAccount().themes.sorted === true);
  const chief = freshAccount();
  for (let i = 0; i < 250; i++) takeTheme(chief, `c${i}`, WED, { admin: true });
  ok('an admin: any number', chief.themes.had.length === 250 && themesLeft(chief, WED, true) === null);
  const stopped = { ...freshAccount(), frozen: true };
  ok('a paused account takes nothing, not even an accessibility theme', why(() => takeTheme(stopped, 'd1', WED)) === 'frozen' && why(() => takeTheme(stopped, 'e1', WED, { open: true })) === 'frozen');

  // ---------------------------------------------------------------- the dashboard's settings and numbers
  const set = (r: unknown) => cleanSettings(r, 'me@example.com');
  ok('the ceilings on free use can be set from the dashboard', JSON.stringify(set({ freeDayCapUsd: 20, freeWeekCapUsd: 90.5 })) === JSON.stringify({ freeDayCapUsd: 20, freeWeekCapUsd: 90.5 }) && JSON.stringify(set({ freeDayCapUsd: 0 })) === JSON.stringify({ freeDayCapUsd: 0 }));
  ok('...only to amounts that make sense', [{ freeDayCapUsd: -1 }, { freeDayCapUsd: '15' }, { freeDayCapUsd: NaN }, { freeDayCapUsd: 1001 }, { freeWeekCapUsd: -0.01 }, { freeWeekCapUsd: 7001 }, { freeWeekCapUsd: null }].every((r) => typeof set(r) === 'string'));
  const s2 = memory();
  await wasStopped(s2.store, 'u9', 'free_cap_week', false, WED);
  await wasStopped(s2.store, 'u9', 'plus_only', false, WED);
  ok('running into a ceiling on free use, or into something that comes with paying, is counted', s2.seen.join() === 'freeCap,hit u9 freeCap,plusOnly,hit u9 plusOnly', s2.seen);
  const r = report(['2026-12-15', '2026-12-16'], new Map([['2026-12-15', { spent: 500, freeSpent: 200, adminSpent: 70, models: { opus: 500 }, adminModels: { haiku: 70 } }], ['2026-12-16', { spent: 100, adminSpent: 30, models: { opus: 100 }, adminModels: { haiku: 10, sol: 20 } }]]), []);
  ok('the numbers keep admins’ use apart, by model too', r.spent === 600 && r.freeSpent === 200 && r.adminSpent === 100 && JSON.stringify(r.models) === '[["opus",600]]' && JSON.stringify(r.adminModels) === '[["haiku",80],["sol",20]]', r);

  // (the checks of a request are the same for everyone: what is not priced is not let through, whoever asks)
  ok('a model that is not priced is refused for everyone', !!why(() => cleanMessages(claude({ model: 'claude-mythos-5-2' }))) && !!why(() => cleanGemini({ model: 'gemini-ultra', body: { contents: [{}] } })) && !!why(() => cleanOpenAI({ model: 'gpt-7', body: { input: [{ role: 'user', content: 'x' }] } })));
  void imageCost;

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
