import { createHash, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { defineSecret, defineString } from 'firebase-functions/params';
import { onRequest, type Request } from 'firebase-functions/v2/https';
import type { Response } from 'express';
import Stripe from 'stripe';
import { hasPlan, Refused, takeTheme } from './core/account';
import { BadRequest, image, messages, summary, type Ai, type Out } from './core/ai';
import { onStripeEvent, type StripeEvent } from './core/billing';
import { contactFrom } from './core/contact';
import { countVisit, joinWaitlist, letIn } from './core/door';
import { isTopupSize } from './core/money';
import { dayOf, quietly, wasStopped } from './core/stats';
import { adminDesk } from './admin';
import { firestoreStore } from './firestore';

// Secrets live in Google's Secret Manager (firebase functions:secrets:set NAME), never in the code or the extension.
const ANTHROPIC_KEY = defineSecret('ANTHROPIC_KEY');
const OPENAI_KEY = defineSecret('OPENAI_KEY');
const STRIPE_KEY = defineSecret('STRIPE_KEY');
const STRIPE_WEBHOOK = defineSecret('STRIPE_WEBHOOK');
/** Stripe's ids of the $7.50 monthly plan and the top-ups, and where people come back to after paying (.env.<project>). */
const PLAN_PRICE = defineString('PLAN_PRICE');
const TOPUP_PRICE = { '5': defineString('TOPUP5_PRICE'), '10': defineString('TOPUP10_PRICE') };
const SITE_URL = defineString('SITE_URL');

initializeApp();
const store = firestoreStore(getFirestore());
const desk = adminDesk(getFirestore(), store);
/** An admin signs in again after this long. */
const ADMIN_SIGN_IN_S = 12 * 3600;
const warn = (message: string) => logger.warn(message);
const ai = (): Ai => ({ store, keys: { anthropic: ANTHROPIC_KEY.value(), openai: OPENAI_KEY.value() }, fetch, now: Date.now, newId: randomUUID, warn });
const stripe = () => new Stripe(STRIPE_KEY.value());

/** The person a request is from (Firebase checks the signature), or null. An address nobody confirmed does not count. */
async function personOf(req: Request): Promise<{ uid: string; email: string; since: number } | null> {
  const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  if (!token) return null;
  const t = await getAuth().verifyIdToken(token).catch(() => null);
  return t?.email && t.email_verified ? { uid: t.uid, email: t.email, since: t.auth_time } : null;
}

async function customerFor(who: { uid: string; email: string }): Promise<string> {
  const known = await store.customerOf(who.uid);
  if (known) return known;
  // asked twice at once, Stripe answers with the same customer
  const made = await stripe().customers.create({ email: who.email, metadata: { uid: who.uid } }, { idempotencyKey: `customer-${who.uid}` });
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

const REFUSED: Record<Refused['code'], number> = { no_allowance: 402, frozen: 403, too_many: 429, ai_off: 503, busy_today: 503, theme_limit: 402 };

async function admin(path: string, req: Request, res: Response, who: { uid: string; email: string; since: number }): Promise<void> {
  if (!(await desk.isAdmin(who.email)) || Date.now() / 1000 - who.since > ADMIN_SIGN_IN_S) return void res.status(403).json({ code: 'not_admin' });
  res.set('cache-control', 'no-store');
  const done = (whyNot: string) => void (whyNot ? res.status(400).json({ message: whyNot }) : res.json({ code: 'ok' }));
  switch (path) {
    case 'GET /admin':
      return void res.json(await desk.overview());
    case 'GET /admin/stats':
      return void res.json(await desk.stats(Number(req.query.days)));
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

async function route(req: Request, res: Response): Promise<void> {
  // (through the website's own address, everything is under /api)
  const path = `${req.method} ${req.path.replace(/^\/api(?=\/)/, '').replace(/\/+$/, '')}`;
  if (path === 'POST /stripe') return stripeWebhook(req, res);
  // a visitor's address is never kept, only a one-way mark of it, for a little while
  const mark = (more = '') => createHash('sha256').update(`${req.get('fastly-client-ip') ?? req.ip ?? ''}|${STRIPE_WEBHOOK.value()}${more}`).digest('hex').slice(0, 24);
  if (path === 'POST /visit') {
    const robot = /bot|crawl|spider|preview|headless|lighthouse/i.test(req.get('user-agent') ?? '');
    if (!robot) await quietly(countVisit(store, mark(`|${req.get('user-agent') ?? ''}|${dayOf(Date.now())}`), req.query.at === 'theme', Date.now()), warn);
    return void res.status(204).end();
  }
  if (path === 'GET /contact') {
    const { support, copyright } = contactFrom((await getFirestore().collection('config').doc('contact').get()).data());
    return void res.set('cache-control', 'public, max-age=300').json({ support, copyright });
  }
  if (path === 'POST /waitlist') {
    const visitor = mark();
    const r = await joinWaitlist(store, (req.body as { email?: unknown } | undefined)?.email, visitor, Date.now());
    return void res.status(r === 'ok' ? 200 : r === 'bad' ? 400 : 429).json({ code: r });
  }
  const who = await personOf(req);
  if (!who) return void res.status(401).json({ code: 'sign_in' });
  if (/^[A-Z]+ \/admin(\/|$)/.test(path)) return admin(path, req, res, who);
  if (!letIn(await store.door(), who.email) && !(await desk.isAdmin(who.email))) return void res.status(403).json({ code: 'not_open' });
  await quietly(store.first(who.uid, 'joined', Date.now()).then((isFirst) => (isFirst ? store.note(dayOf(Date.now()), 'joined') : undefined)), warn);
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  const out: Out = { head: (status, type) => void res.status(status).set({ 'content-type': type, 'cache-control': 'no-store' }), write: (c) => void res.write(c), end: () => void res.end() };
  const theme = /^POST \/themes\/([0-9a-f-]{36})$/.exec(path)?.[1];
  if (theme) {
    const now = Date.now();
    let plus = false;
    const isNew = await store
      .change(who.uid, (a) => {
        plus = hasPlan(a, now);
        const had = a.themes.had.includes(theme);
        takeTheme(a, theme, now);
        return !had;
      })
      .catch(async (e: unknown) => {
        if (e instanceof Refused) await quietly(wasStopped(store, who.uid, e.code, plus, now), warn);
        throw e;
      });
    if (isNew) await quietly(Promise.all([store.note(dayOf(now), 'downloads'), store.first(who.uid, 'downloaded', now)]), warn);
    return void res.json({ code: 'ok' });
  }
  switch (path) {
    case 'GET /account':
      return void res.json(await summary(ai(), who.uid));
    case 'POST /ai/messages':
      return messages(ai(), who.uid, req.body, out, gone.signal);
    case 'POST /ai/image':
      return image(ai(), who.uid, req.body, out);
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
export const api = onRequest({ region: 'us-central1', secrets: [ANTHROPIC_KEY, OPENAI_KEY, STRIPE_KEY, STRIPE_WEBHOOK], maxInstances: 5, concurrency: 40, timeoutSeconds: 600, memory: '512MiB' }, async (req, res) => {
  try {
    await route(req, res as unknown as Response);
  } catch (e) {
    const known = e instanceof Refused ? { status: REFUSED[e.code], body: { code: e.code } } : e instanceof BadRequest ? { status: 400, body: { code: 'bad_request', message: e.message } } : null;
    if (!known && !(e instanceof Error && e.name === 'AbortError')) logger.error('request failed', { path: req.path, error: e instanceof Error ? e.message : String(e) });
    if (res.headersSent) return void res.end();
    res.status(known?.status ?? 500).json(known?.body ?? { code: 'failed' });
  }
});
