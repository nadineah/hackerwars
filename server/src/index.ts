import { createHash, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { defineSecret, defineString } from 'firebase-functions/params';
import { onRequest, type Request } from 'firebase-functions/v2/https';
import type { Response } from 'express';
import Stripe from 'stripe';
import { adminMonth, paying, Refused, sortThemes, takeTheme } from './core/account';
import { BadRequest, gemini, openai, image, messages, summary, type Ai, type Out } from './core/ai';
import { claimKey } from './core/claims';
import { onStripeEvent, type StripeEvent } from './core/billing';
import { contactFrom } from './core/contact';
import { countVisit, joinWaitlist, letIn } from './core/door';
import { isTopupSize, PLAN } from './core/money';
import { cleanLabels, decide, find, keptText, LIMITS, receive, type Cursor, type Kept, type Waiting } from './core/remake';
import { dayOf, quietly, wasStopped } from './core/stats';
import { firestorePool, studioEdit } from './remake';
import { adminDesk } from './admin';
import { fakeAi } from './fake-ai';
import { firestoreStore } from './firestore';

// Secrets live in Google's Secret Manager (firebase functions:secrets:set NAME), never in the code or the extension.
const ANTHROPIC_KEY = defineSecret('ANTHROPIC_KEY');
const OPENAI_KEY = defineSecret('OPENAI_KEY');
/** For the design engine's Gemini models (docs/engine/GEMINI.md). Until there is one, set it to the word unset. */
const GEMINI_KEY = defineSecret('GEMINI_KEY');
const STRIPE_KEY = defineSecret('STRIPE_KEY');
const STRIPE_WEBHOOK = defineSecret('STRIPE_WEBHOOK');
/** Stripe's ids of the monthly plan ($6.99) and the top-ups, and where people come back to after paying (.env.<project>). */
const PLAN_PRICE = defineString('PLAN_PRICE');
const TOPUP_PRICE = { '5': defineString('TOPUP5_PRICE'), '10': defineString('TOPUP10_PRICE') };
const SITE_URL = defineString('SITE_URL');

initializeApp();
const store = firestoreStore(getFirestore());
const desk = adminDesk(getFirestore(), store);
const pool = firestorePool(getFirestore(), store, (m) => logger.warn(m));
/** What the dashboard is shown of a picture: never who sent it, nor the numbers of what it means. */
const shownWaiting = ({ uid: _uid, seenBy: _seenBy, meaning, file: _file, ...w }: Waiting) => ({ ...w, version: w.hash, alike: !!meaning });
const shownKept = ({ meaning, ...k }: Kept) => ({ ...k, alike: !!meaning });
const cursorFrom = (raw: unknown): Cursor | undefined => {
  try {
    const c = typeof raw === 'string' ? (JSON.parse(Buffer.from(raw, 'base64url').toString()) as Cursor) : undefined;
    return c && Number.isFinite(c.v) && typeof c.id === 'string' ? c : undefined;
  } catch {
    return undefined;
  }
};
/** An admin signs in again after this long. */
const ADMIN_SIGN_IN_S = 12 * 3600;
const warn = (message: string) => logger.warn(message);
/**
 * In Firebase's emulator, and only when a test asks for it, the AI providers are played (fake-ai.ts), so the free tier
 * can be tested end to end with nothing spent. Never on the real server: FUNCTIONS_EMULATOR is only set by the emulator.
 */
const PLAYED = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.WW_FAKE_AI === '1';
const ai = (): Ai => ({ store, keys: { anthropic: ANTHROPIC_KEY.value(), openai: OPENAI_KEY.value(), gemini: PLAYED ? 'played' : GEMINI_KEY.value() }, fetch: PLAYED ? fakeAi : fetch, now: Date.now, newId: randomUUID, warn });
const stripe = () => new Stripe(STRIPE_KEY.value());

/** Someone signed in on the website, on one of its pages (its cookie): only for their own account and paying. */
const OURS = ['https://webwhimsy.com', 'https://www.webwhimsy.com', 'https://web-whimsy.web.app'];
async function fromWebsite(req: Request) {
  if (!/^(GET \/account|POST \/billing\/\w+)$/.test(pathOf(req)) || (req.method !== 'GET' && !OURS.includes(req.get('origin') ?? ''))) return null;
  const cookie = /(?:^|;\s*)__session=([^;]+)/.exec(req.get('cookie') ?? '')?.[1];
  // (the website's cookie: its session id, "~", Firebase's own cookie: web/src/lib/auth.ts; signed out there means signed out here)
  const at = cookie ? cookie.indexOf('~') : -1;
  if (!cookie || at < 1) return null;
  const sid = cookie.slice(0, at);
  const who = await getAuth().verifySessionCookie(cookie.slice(at + 1), true).catch(() => null);
  const ours = who && /^[a-f0-9]{32}$/.test(sid) ? (await getFirestore().collection('webSessions').doc(sid).get().catch(() => null))?.data() : undefined;
  return who && ours && ours.uid === who.uid && ours.endedAt === null && ours.expiresAt > Date.now() ? who : null;
}

/** (Through the website's own address, everything is under /api.) */
const pathOf = (req: Request): string => `${req.method} ${req.path.replace(/^\/api(?=\/)/, '').replace(/\/+$/, '')}`;

/** The person a request is from (Firebase checks the signature), or null. An address nobody confirmed does not count. */
async function personOf(req: Request): Promise<{ uid: string; email: string; since: number } | null> {
  const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  // (checkRevoked: after "sign out everywhere", the extension's passes stop working at once, not when they run out)
  const t = token ? await getAuth().verifyIdToken(token, true).catch(() => null) : await fromWebsite(req);
  return t?.email && t.email_verified ? { uid: t.uid, email: t.email, since: t.auth_time } : null;
}

async function customerFor(who: { uid: string; email: string }): Promise<string> {
  const known = await store.customerOf(who.uid);
  // (one Stripe does not know: made in the sandbox before the switch to live payments, or removed at Stripe; a new one
  // is made below and linked in its place)
  if (known && (await stripe().customers.retrieve(known).then((c) => !('deleted' in c && c.deleted), (e: { code?: string }) => (e?.code === 'resource_missing' ? false : Promise.reject(e))))) return known;
  // asked twice at once, Stripe answers with the same customer
  const made = await stripe().customers.create({ email: who.email, metadata: { uid: who.uid } }, { idempotencyKey: `customer-${who.uid}${known ? `-after-${known}` : ''}` });
  await store.linkCustomer(who.uid, made.id);
  return made.id;
}

/** A Stripe page to pay or manage the plan on (card details never come here). */
async function billingPage(who: { uid: string; email: string }, what: string): Promise<string | null> {
  const customer = await customerFor(who);
  const back = `${SITE_URL.value()}/account`;
  const { plan, frozen } = await summary(ai(), who.uid);
  if (what === 'manage' || (what === 'subscribe' && plan === 'plus')) return (await stripe().billingPortal.sessions.create({ customer, return_url: back })).url;
  if (frozen) return null;
  if (what === 'subscribe') return (await stripe().checkout.sessions.create({ mode: 'subscription', customer, line_items: [{ price: PLAN_PRICE.value(), quantity: 1 }], success_url: `${back}?paid=plan`, cancel_url: back })).url;
  const size = /^topup(\d+)$/.exec(what)?.[1];
  if (isTopupSize(size) && plan === 'plus') {
    const metadata = { topup: size };
    return (await stripe().checkout.sessions.create({ mode: 'payment', customer, line_items: [{ price: TOPUP_PRICE[size].value(), quantity: 1 }], metadata, payment_intent_data: { metadata }, success_url: `${back}?paid=topup`, cancel_url: back })).url;
  }
  return null;
}

async function stripeWebhook(req: Request, res: Response): Promise<void> {
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(req.rawBody, req.get('stripe-signature') ?? '', STRIPE_WEBHOOK.value());
  } catch {
    res.status(400).send('bad signature');
    return;
  }
  // a dispute names only its charge
  if (event.type === 'charge.dispute.created') {
    const { charge } = event.data.object;
    const { customer } = await stripe().charges.retrieve(typeof charge === 'string' ? charge : charge.id);
    Object.assign(event.data.object, { customer });
  }
  // (anything thrown answers 500, and Stripe sends the event again later)
  res.json({ result: await onStripeEvent(store, event as unknown as StripeEvent, PLAN_PRICE.value()) });
}

// (a ceiling on free use and what comes with paying are answered so that the extension does not simply ask again)
const REFUSED: Record<Refused['code'], number> = { no_allowance: 402, frozen: 403, wait: 429, too_many: 429, ai_off: 503, busy_today: 503, theme_limit: 402, free_cap_day: 402, free_cap_week: 402, plus_only: 403 };

async function admin(path: string, req: Request, res: Response, who: { uid: string; email: string; since: number }): Promise<void> {
  if (!(await desk.isAdmin(who.email)) || Date.now() / 1000 - who.since > ADMIN_SIGN_IN_S) return void res.status(403).json({ code: 'not_admin' });
  res.set('cache-control', 'no-store');
  const done = (whyNot: string) => void (whyNot ? res.status(400).json({ message: whyNot }) : res.json({ code: 'ok' }));
  switch (path) {
    case 'GET /admin':
      return void res.json(await desk.overview());
    case 'GET /admin/stats':
      return void res.json(await desk.stats(Number(req.query.days)));
    case 'POST /admin/invite':
      return void res.json({ invited: await desk.invite(who.email, (req.body as { count?: unknown } | undefined)?.count) });
    case 'POST /admin/seen':
      return done(await desk.sawWaitlist((req.body as { until?: unknown } | undefined)?.until));
    case 'GET /admin/remake': {
      const queue = String(req.query.queue);
      const sort = (['score', 'seen', 'edits', 'newest'] as const).find((x) => x === req.query.sort) ?? 'score';
      const waiting = getFirestore().collection('remakeWaiting');
      const [review, studio, kept, collecting] = await Promise.all([waiting.where('queue', '==', 'review').count().get(), waiting.where('queue', '==', 'studio').count().get(), pool.kept(), pool.collecting()]);
      const counts = { review: review.data().count, studio: studio.data().count, kept: kept.length };
      if (queue === 'kept') {
        const by = (k: (typeof kept)[number]) => (sort === 'seen' ? k.seen : sort === 'edits' ? k.edits : sort === 'score' ? 2 * k.seen + Math.min(5, k.edits) : (k.keptAt ?? 0));
        return void res.json({ items: [...kept].sort((x, y) => by(y) - by(x) || x.description.localeCompare(y.description)).map(shownKept), next: null, counts, limits: LIMITS, collecting });
      }
      const after = cursorFrom(req.query.after);
      const page = await pool.list(queue === 'studio' ? 'studio' : 'review', sort, after);
      return void res.json({ items: page.items.map(shownWaiting), next: page.next ? Buffer.from(JSON.stringify(page.next)).toString('base64url') : null, counts, limits: LIMITS, collecting });
    }
    case 'GET /admin/remake/similar': {
      // the pictures closest in meaning to one, waiting and kept, closest first
      const id = String(req.query.id ?? '');
      const one = req.query.in === 'kept' ? (await pool.kept()).find((k) => k.id === id) : await pool.waiting(id);
      if (!one) return void res.status(404).json({ message: 'That picture is gone.' });
      if (!one.meaning) return void res.status(400).json({ message: 'What this picture means is not known (Vertex AI is not on yet, or it came before it was).' });
      const [w, k] = await Promise.all([pool.nearest(one.meaning, 'waiting', 40), pool.nearest(one.meaning, 'kept', 20)]);
      const all = [...w.map((n) => ({ ...shownWaiting(n.item as Waiting), in: 'waiting', distance: n.distance })), ...k.map((n) => ({ ...shownKept(n.item as Kept), in: 'kept', distance: n.distance }))];
      return void res.json({ items: all.filter((x) => x.id !== id).sort((x, y) => x.distance - y.distance) });
    }
    case 'GET /admin/remake/file': {
      // by what the picture is, never by a path from the page
      const id = String(req.query.id ?? '');
      const k = req.query.in === 'kept' ? (await pool.kept()).find((x) => x.id === id) : null;
      const w = k ? null : await pool.waiting(id);
      // (the version the dashboard holds: a newer one would be shown but not the one decided on)
      if (w && typeof req.query.v === 'string' && req.query.v !== w.hash) return void res.status(409).json({ message: 'It changed since: open the list again.' });
      const key = k?.id ?? w?.file;
      const file = key ? await pool.file(k ? 'kept' : 'waiting', key) : null;
      if (!file) return void res.status(404).json({ code: 'not_found' });
      return void res.set({ 'content-type': (k ?? w)!.kind === 'drawn' ? 'image/svg+xml' : 'image/webp', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" }).send(Buffer.from(file));
    }
    case 'POST /admin/remake/decide': {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const why = await decide(pool, String(b.id ?? ''), { approve: b.approve === true, version: b.version, labels: b.labels, description: b.description, needsChange: b.needsChange, svg: b.svg, thumb: b.thumb }, randomUUID, Date.now());
      if (!why) await desk.note(who.email, `Remake: ${b.approve === true ? 'approved' : 'rejected'} a picture`);
      return done(why);
    }
    case 'POST /admin/remake/kept': {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const id = String(b.id ?? '');
      if (!(await pool.kept()).some((k) => k.id === id)) return done('That picture is not in the collection.');
      if (b.remove === true) {
        await pool.unkeep(id);
        await desk.note(who.email, 'Remake: removed a picture from the collection');
        return done('');
      }
      const was = (await pool.kept()).find((k) => k.id === id)!;
      const description = typeof b.description === 'string' && b.description.trim() ? b.description.trim().slice(0, 300) : was.description;
      const labels = b.labels !== undefined ? cleanLabels(b.labels) : was.labels;
      // put differently, or labelled differently, it means something else: worked out again
      const meaning = description !== was.description || labels.join() !== was.labels.join() ? await pool.meaning(keptText(description, labels)) : null;
      await pool.change(id, { labels, description, ...(meaning ? { meaning } : {}), ...(typeof b.needsChange === 'boolean' ? { needsChange: b.needsChange } : {}) });
      return done('');
    }
    case 'POST /admin/remake/collect': {
      const on = (req.body as { on?: unknown } | undefined)?.on === true;
      await pool.setCollecting(on);
      await desk.note(who.email, `Remake: collecting pictures ${on ? 'on' : 'off'}`);
      return done('');
    }
    case 'POST /admin/remake/ai': {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const r = await studioEdit(ANTHROPIC_KEY.value(), store, b.svg, b.ask, Date.now());
      return void ('error' in r ? res.status(400).json({ message: r.error }) : res.json(r));
    }
    case 'POST /admin/settings':
      return done(await desk.change(who.email, req.body));
    case 'POST /admin/people':
      return void res.json({ people: await desk.people((req.body as { email?: unknown } | undefined)?.email) });
    case 'POST /admin/suspend':
      return done(await desk.suspend(who, req.body));
    default:
      res.status(404).json({ code: 'not_found' });
  }
}

/** Accounts (with the mark of their address) this instance knows were through their first use (the account itself remembers for good). */
const claimed = new Set<string>();

async function route(req: Request, res: Response): Promise<void> {
  const path = pathOf(req);
  if (path === 'POST /stripe') return stripeWebhook(req, res);
  // a visitor's address is never kept, only a one-way mark of it, for a little while
  const mark = (more = '') => createHash('sha256').update(`${req.get('fastly-client-ip') ?? req.ip ?? ''}|${STRIPE_WEBHOOK.value()}${more}`).digest('hex').slice(0, 24);
  if (path === 'POST /visit') {
    const robot = /bot|crawl|spider|preview|headless|lighthouse/i.test(req.get('user-agent') ?? '');
    if (!robot) await quietly(countVisit(store, mark(`|${req.get('user-agent') ?? ''}|${dayOf(Date.now())}`), req.query.at === 'theme', Date.now()), warn);
    return void res.status(204).end();
  }
  if (path === 'GET /contact') {
    const { support, safety, waitlist } = contactFrom((await getFirestore().collection('config').doc('contact').get()).data());
    return void res.set('cache-control', 'public, max-age=300').json({ help: support, abuse: safety, hello: waitlist });
  }
  // from an email: opening the link only asks (programs that look at emails open links too)
  if (path === 'GET /waitlist/leave' || path === 'POST /waitlist/leave') {
    const key = String(req.query.k ?? '');
    const ok = /^[0-9a-f-]{36}$/.test(key);
    const done = ok && req.method === 'POST' && (await store.stopMail(key));
    const words = done ? '<h1>Done</h1><p>We won’t email you about the waitlist again.</p>' : ok ? '<h1>Stop these emails?</h1><form method="post"><button>Yes, stop</button></form>' : '<h1>That link doesn’t work</h1>';
    res.set({ 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" });
    return void res.status(ok ? 200 : 404).send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Web Whimsy</title><style>body{font:17px/1.5 system-ui,sans-serif;background:#fbf4ee;color:#2b2631;max-width:480px;margin:15vh auto;padding:0 24px;text-align:center}button{font:inherit;font-weight:600;padding:12px 26px;border:0;border-radius:999px;background:#7a5ea8;color:#fff;cursor:pointer}</style>${words}`);
  }
  if (path === 'POST /waitlist') {
    const visitor = mark();
    const r = await joinWaitlist(store, (req.body as { email?: unknown } | undefined)?.email, visitor, Date.now());
    return void res.status(r === 'ok' ? 200 : r === 'bad' ? 400 : 429).json({ code: r });
  }
  const who = await personOf(req);
  if (!who) return void res.status(401).json({ code: 'sign_in' });
  if (/^[A-Z]+ \/admin(\/|$)/.test(path)) return admin(path, req, res, who);
  const isAdmin = await desk.isAdmin(who.email);
  if (!isAdmin && !letIn(await store.door(), who.email) && !(await store.invited(who.email))) return void res.status(403).json({ code: 'not_open' });
  // what is free is free once for each person: an account's first use looks at its address's record (claims.ts)
  // (and again when its address has changed: the new address's record is then this account's too)
  const addressKey = claimKey(who.email, STRIPE_WEBHOOK.value());
  if (!claimed.has(`${who.uid} ${addressKey}`)) {
    await store.claim(who.uid, addressKey, Date.now());
    if (claimed.size > 20_000) claimed.clear();
    claimed.add(`${who.uid} ${addressKey}`);
  }
  // (an admin's AI comes without a plan or a top-up: a monthly amount of its own)
  if (isAdmin) await store.change(who.uid, (a) => adminMonth(a, PLAN.admin, Date.now()));
  await quietly(store.first(who.uid, 'joined', Date.now()).then((isFirst) => (isFirst ? store.note(dayOf(Date.now()), 'joined') : undefined)), warn);
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  const out: Out = { head: (status, type) => void res.status(status).set({ 'content-type': type, 'cache-control': 'no-store' }), write: (c) => void res.write(c), end: () => void res.end() };
  const asker = { uid: who.uid, admin: isAdmin };
  const theme = /^POST \/themes\/([0-9a-f-]{36})$/.exec(path)?.[1];
  if (theme) {
    const now = Date.now();
    let plus = false;
    // what kind of theme it is: an accessibility theme is never counted (its tags are the published listing's, which
    // only an admin's approval changes)
    const listed = await getFirestore().collection('themes').doc(theme).get();
    const published = listed.exists && listed.get('status') === 'published';
    const tags: unknown = listed.get('tags');
    const open = published && Array.isArray(tags) && tags.includes('accessibility');
    // an account from before the free tier: which of its themes are accessibility themes is looked up, once
    const unsorted = await store.change(who.uid, (a) => (a.themes.sorted ? null : a.themes.had.slice(0, 400)));
    if (unsorted) {
      const docs = unsorted.length ? await getFirestore().getAll(...unsorted.map((id) => getFirestore().collection('themes').doc(id))) : [];
      const easy = new Set(docs.filter((d) => Array.isArray(d.get('tags')) && (d.get('tags') as unknown[]).includes('accessibility')).map((d) => d.id));
      await store.change(who.uid, (a) => sortThemes(a, (id) => easy.has(id)));
    }
    const isNew = await store
      .change(who.uid, (a) => {
        plus = paying(a, now);
        const had = a.themes.had.includes(theme);
        // (one that is not in the library is not taken, so it uses up nothing; one had before can always be had again)
        if (!had && !published) return null;
        takeTheme(a, theme, now, { open, admin: isAdmin });
        return !had;
      })
      .catch(async (e: unknown) => {
        if (e instanceof Refused) await quietly(wasStopped(store, who.uid, e.code, plus, now), warn);
        throw e;
      });
    if (isNew === null) return void res.status(404).json({ code: 'not_found' });
    if (isNew) await quietly(Promise.all([store.note(dayOf(now), 'downloads'), store.first(who.uid, 'downloaded', now)]), warn);
    return void res.json({ code: 'ok' });
  }
  switch (path) {
    // Remake (docs/spec-remake.md): a picture our AI made, sent by the extension; and the collection, for the AI
    case 'POST /remake/pictures':
      return void res.json({ code: await receive(pool, who.uid, req.body, Date.now()) });
    case 'POST /remake/search': {
      const found = await find(pool, String((req.body as { q?: unknown } | undefined)?.q ?? ''));
      // drawings with their SVG to build on; paintings with a small picture, for the AI to see
      const files = await Promise.all(found.map(async (k) => (k.kind === 'drawn' ? new TextDecoder().decode((await pool.file('kept', k.id)) ?? new Uint8Array()) : Buffer.from((await pool.file('kept', `${k.id}.thumb`)) ?? new Uint8Array()).toString('base64'))));
      return void res.json({ found: found.map((k, i) => ({ id: k.id, kind: k.kind, w: k.w, h: k.h, description: k.description, labels: k.labels, needsChange: k.needsChange, ...(files[i] ? (k.kind === 'drawn' ? { svg: files[i] } : { thumb: files[i] }) : {}) })) });
    }
    case 'GET /remake/picture': {
      const id = String(req.query.id ?? '');
      const k = (await pool.kept()).find((x) => x.id === id);
      const file = k ? await pool.file('kept', id) : null;
      if (!k || !file) return void res.status(404).json({ code: 'not_found' });
      return void res.json({ kind: k.kind, w: k.w, h: k.h, description: k.description, needsChange: k.needsChange, data: k.kind === 'drawn' ? new TextDecoder().decode(file) : Buffer.from(file).toString('base64') });
    }
    case 'GET /account':
      return void res.json(await summary(ai(), asker));
    case 'POST /ai/messages':
      return messages(ai(), asker, req.body, out, gone.signal);
    case 'POST /ai/gemini':
      return gemini(ai(), asker, req.body, out, gone.signal);
    case 'POST /ai/openai':
      return openai(ai(), asker, req.body, out, gone.signal);
    case 'POST /ai/image':
      return image(ai(), asker, req.body, out);
    case 'POST /billing/subscribe':
    case 'POST /billing/topup5':
    case 'POST /billing/topup10':
    case 'POST /billing/manage': {
      const url = await billingPage(who, path.slice(path.lastIndexOf('/') + 1));
      return void (url ? res.json({ url }) : res.status(403).json({ code: 'not_available' }));
    }
    default:
      res.status(404).json({ code: 'not_found' });
  }
}

/** The whole server. maxInstances is the ceiling on what a rush (or an attack) can cost: beyond it, people wait. */
export const api = onRequest({ region: 'us-central1', secrets: [ANTHROPIC_KEY, OPENAI_KEY, GEMINI_KEY, STRIPE_KEY, STRIPE_WEBHOOK], maxInstances: 5, concurrency: 40, timeoutSeconds: 600, memory: '512MiB' }, async (req, res) => {
  try {
    await route(req, res as unknown as Response);
  } catch (e) {
    const known = e instanceof Refused ? { status: REFUSED[e.code], body: { code: e.code, ...(e.resets ? { resets: e.resets } : {}) } } : e instanceof BadRequest ? { status: 400, body: { code: 'bad_request', message: e.message } } : null;
    if (!known && !(e instanceof Error && e.name === 'AbortError')) logger.error('request failed', { path: req.path, error: e instanceof Error ? e.message : String(e) });
    if (res.headersSent) return void res.end();
    res.status(known?.status ?? 500).json(known?.body ?? { code: 'failed' });
  }
});
