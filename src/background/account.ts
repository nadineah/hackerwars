import { HELP_EMAIL } from '../../server/src/core/contact';
import { readSignedIn, writeSignedIn } from '../shared/accountSecrets';
import { ACCOUNT, SITE_URL } from '../shared/site';
import { AiFailure } from '../shared/failure';
import { freeLimitWords, whenResets } from '../shared/resets';
import { hasFull, type AccountState } from '../shared/types';

/**
 * The Web Whimsy account. People sign in on the website (one page, for both); it hands the extension a one-time pass,
 * which Firebase turns into a lasting sign-in. With it, AI requests go through our server, which holds the API keys and
 * counts what they cost.
 */

/** In place of an API key: this request goes through our server. */
export const VIA_ACCOUNT = 'account';

/**
 * Gemini through our server, for a signed-in person: it holds the key and takes the cost off their allowance, as the
 * Claude requests go. Used by the design engine and by ordinary theme-making alike.
 */
export const accountGemini = (model: string, body: Record<string, unknown>, signal?: AbortSignal, stream = false, level?: number): Promise<Response> =>
  askServer('/ai/gemini', { body: JSON.stringify({ model, body, ...(stream ? { stream: true } : {}), ...(level ? { level } : {}) }), signal });

/** An OpenAI text model through our server (it holds the key): the Responses API's body, checked there. */
export const accountOpenAI = (model: string, body: Record<string, unknown>, signal?: AbortSignal, stream = false, level?: number): Promise<Response> =>
  askServer('/ai/openai', { body: JSON.stringify({ model, body, ...(stream ? { stream: true } : {}), ...(level ? { level } : {}) }), signal });

const STATE_KEY = 'wwSignInState';
/** Long enough to wait for an email. */
const STATE_MS = 60 * 60_000;
/** A pass to our server lasts an hour; a new one is fetched a little before. */
const EARLY_MS = 5 * 60_000;
let pass: { uid: string; token: string; until: number } | null = null;

/** Opens the website's sign-in page. Only an answer carrying this state is accepted: a page cannot sign the extension in unasked. */
export async function startSignIn(): Promise<void> {
  const state = crypto.randomUUID();
  await chrome.storage.session.set({ [STATE_KEY]: { state, at: Date.now() } });
  await chrome.tabs.create({ url: `${SITE_URL}/connect?state=${state}` });
}

const renew = async (refreshToken: string) => {
  const r = await post('securetoken.googleapis.com/v1/token', { grant_type: 'refresh_token', refresh_token: refreshToken });
  return { id: r.id_token, refresh: r.refresh_token, life: r.expires_in };
};

const post = async (path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> => {
  const res = await fetch(`${ACCOUNT.auth}${path}?key=${encodeURIComponent(ACCOUNT.key)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  // (Firebase says why: USER_NOT_FOUND, USER_DISABLED, TOKEN_EXPIRED, …)
  if (!res.ok) throw Object.assign(new Error('Sign-in failed'), { status: res.status, reason: String((json.error as { message?: unknown } | undefined)?.message ?? '') });
  return json;
};

/** The website's answer to the sign-in this extension started: the sign-in itself, or a one-time pass for one. */
export async function finishSignIn(state: string, given: { token: string } | { refreshToken: string }): Promise<boolean> {
  const asked = (await chrome.storage.session.get(STATE_KEY))[STATE_KEY] as { state: string; at: number } | undefined;
  if (!asked || asked.state !== state || Date.now() - asked.at > STATE_MS) return false;
  await chrome.storage.session.remove(STATE_KEY); // good for one sign-in
  const got =
    'token' in given
      ? await post('identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken', { token: given.token, returnSecureToken: true }).then((r) => ({ id: r.idToken, refresh: r.refreshToken, life: r.expiresIn }), () => null)
      : await renew(given.refreshToken).catch(() => null);
  const claims = got ? claimsOf(String(got.id)) : null;
  if (!got || !claims) return false;
  await writeSignedIn({ uid: claims.uid, email: claims.email, refreshToken: String(got.refresh) });
  await chrome.storage.session.remove(ENDED_KEY).catch(() => undefined);
  pass = { uid: claims.uid, token: String(got.id), until: Date.now() + Number(got.life) * 1000 };
  changed();
  return true;
}

function claimsOf(jwt: string): { uid: string; email: string } | null {
  try {
    const c = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0)))) as { sub?: string; user_id?: string; email?: string };
    const uid = c.user_id ?? c.sub;
    return uid ? { uid, email: c.email ?? '' } : null;
  } catch {
    return null;
  }
}

/**
 * Signs out. `website` (the extension's own Sign out): the website in this browser signs out too, when it is signed in
 * as the same person. (A website session of someone else is left alone.)
 */
export async function signOut(website = false): Promise<void> {
  const me = website ? await readSignedIn() : null;
  pass = null;
  await writeSignedIn(null);
  changed();
  if (me && SITE_URL) await fetch(`${SITE_URL}/api/session`, { method: 'DELETE', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: me.uid }) }).catch(() => undefined);
}

/** The website signed out: so does the extension, when it is signed in as the same person. */
export async function signOutAs(uid: string): Promise<boolean> {
  const me = await readSignedIn();
  if (!me || !uid || me.uid !== uid) return false;
  await signOut();
  return true;
}

const changed = (): void => {
  full = null;
  void chrome.runtime.sendMessage({ type: 'ww:account:changed' })?.catch(() => undefined);
};

/** Whether the account has what comes with paying, as the server last said (asked again after a minute). */
let full: { at: number; uid: string; yes: boolean } | null = null;
const FULL_MS = 60_000;
/**
 * Whether this account has what comes with paying (Bold and Ultra, the thinking settings). The extension asks for
 * nothing beyond it, so a request is not refused where a plainer one would do; the server decides all the same. A
 * build with one's own keys has everything.
 */
export async function accountFull(): Promise<boolean> {
  if (!ACCOUNT.api) return true;
  const me = await readSignedIn();
  if (!me) return true; // (signed out: there is no AI to ask anything of)
  if (full && full.uid === me.uid && Date.now() - full.at < FULL_MS) return full.yes;
  const a = await accountState();
  return hasFull(a.plan ? a : null);
}

export const isSignedIn = async (): Promise<boolean> => !!ACCOUNT.api && !!(await readSignedIn());

/** Why the last sign-in ended by itself, for the account card: 'gone' (the account no longer exists) or 'ended'. Kept until the next sign-in. */
const ENDED_KEY = 'ww-signin-ended';
const endedWhy = async (): Promise<'gone' | 'ended' | undefined> => {
  const v = (await chrome.storage.session.get(ENDED_KEY).catch(() => ({}) as Record<string, unknown>))[ENDED_KEY];
  return v === 'gone' || v === 'ended' ? v : undefined;
};

/** A pass to our server, or null (signed out, or the sign-in has ended). */
async function serverPass(): Promise<string | null> {
  const me = await readSignedIn();
  if (!me) return null;
  if (pass?.uid === me.uid && Date.now() < pass.until - EARLY_MS) return pass.token;
  try {
    const got = await renew(me.refreshToken);
    pass = { uid: me.uid, token: String(got.id), until: Date.now() + Number(got.life) * 1000 };
    if (got.refresh && got.refresh !== me.refreshToken) await writeSignedIn({ ...me, refreshToken: String(got.refresh) });
    return pass.token;
  } catch (e) {
    // the account is gone or was signed out everywhere; being offline changes nothing
    if (e instanceof Error && 'status' in e && e.status === 400) {
      const reason = 'reason' in e ? String(e.reason) : '';
      await chrome.storage.session.set({ [ENDED_KEY]: /USER_NOT_FOUND|USER_DISABLED/.test(reason) ? 'gone' : 'ended' }).catch(() => undefined);
      await signOut();
    }
    // (no connection: a passing fault, said as one)
    else throw new AiFailure('offline');
    return null;
  }
}

/** What our server's refusals mean, for people. */
const WORDS: Record<string, string> = {
  sign_in: 'Sign in to Web Whimsy under Settings → Account to use AI.',
  not_open: 'Web Whimsy isn’t open yet. We’ll email you when it is.',
  theme_limit: 'You’ve reached your limit for new decorative themes. Accessibility themes are always free. You can reinstall your themes anytime. See Plus in Settings → Account, or email help@webwhimsy.com if you already have Plus.',
  no_allowance: 'You’ve used up your AI credits. Your themes still work. Go to Settings → Account to subscribe or add credits.',
  plus_only: 'Bold, Ultra and the thinking settings come with a Web Whimsy plan. Choose Subtle or Themed, or subscribe in Settings → Account.',
  free_cap_day: freeLimitWords('day'),
  free_cap_week: freeLimitWords('week'),
  frozen: `Your account is paused. Email ${HELP_EMAIL} and we’ll sort it out.`,
  too_many: 'That’s a lot at once. Please try again in a minute.',
  wait: 'That’s a lot at once. Please try again in a minute.',
  ai_off: 'Web Whimsy’s AI is taking a short break. Your themes still work; try again later.',
  busy_today: 'Web Whimsy’s AI is very busy today. Your themes still work; try again tomorrow.',
};
/** The server's refusal in words for the person ('' when it is none of ours). `resets`: when a limit that was reached starts afresh. */
export const wordsFor = (code: unknown, resets?: unknown): string => {
  const words = WORDS[String(code)] ?? '';
  return words && typeof resets === 'number' && resets > 0 ? `${words} It resets ${whenResets(resets)}.` : words;
};

/** A request to our server, as the person signed in. */
export async function askServer(path: string, init: { method?: string; body?: string; signal?: AbortSignal } = {}): Promise<Response> {
  const token = await serverPass();
  if (!token) return Response.json({ code: 'sign_in' }, { status: 401 });
  return fetch(`${ACCOUNT.api}${path}`, { method: init.method ?? 'POST', signal: init.signal, body: init.body, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` } });
}

export async function accountState(): Promise<AccountState> {
  const me = ACCOUNT.api ? await readSignedIn() : null;
  if (!me) return { available: !!ACCOUNT.api, email: null, ended: await endedWhy() };
  let res = await askServer('/account', { method: 'GET' }).catch(() => null);
  // our server refuses the pass (the account was deleted, or signed out everywhere, within the hour it lasts): asked
  // afresh of Firebase, which says whether the sign-in still stands
  if (res?.status === 401 && (await readSignedIn())) {
    pass = null;
    res = await askServer('/account', { method: 'GET' }).catch(() => null);
    if (!(await readSignedIn())) return { available: true, email: null, ended: await endedWhy() };
  }
  if (res?.status === 403 && ((await res.json().catch(() => null)) as { code?: unknown } | null)?.code === 'not_open') return { available: true, email: me.email, waiting: true };
  const a = res?.ok ? ((await res.json()) as { plan?: unknown; left?: unknown; used?: unknown; usedEver?: unknown; renews?: unknown; ends?: unknown; planPaused?: { resumes?: unknown } | null; paymentFailed?: unknown; paying?: unknown; admin?: unknown; intro?: unknown; themesLeft?: unknown; paused?: { kind?: unknown; resets?: unknown } | null }) : null;
  // (what comes with paying, for accountFull: an older server does not say, and then nothing is held back)
  if (a) full = { at: Date.now(), uid: me.uid, yes: a.paying !== false };
  // (signed out meanwhile: the sign-in had ended)
  if (!(await readSignedIn())) return { available: true, email: null };
  return { available: true, email: me.email, ...(a ? { plan: a.plan === 'plus' ? 'plus' : 'free', left: Number(a.left) || 0, used: Number(a.used) || 0, usedEver: Number(a.usedEver) || 0, renews: typeof a.renews === 'number' ? a.renews : null, ends: typeof a.ends === 'number' ? a.ends : null, planPaused: a.planPaused && typeof a.planPaused === 'object' ? { resumes: typeof a.planPaused.resumes === 'number' ? a.planPaused.resumes : null } : null, paymentFailed: a.paymentFailed === true, ...(typeof a.paying === 'boolean' ? { paying: a.paying, admin: a.admin === true, intro: Number(a.intro) || 0, themesLeft: typeof a.themesLeft === 'number' ? a.themesLeft : null, paused: a.paused && (a.paused.kind === 'day' || a.paused.kind === 'week') && typeof a.paused.resets === 'number' ? { kind: a.paused.kind, resets: a.paused.resets } : null } : {}) } : { unreachable: res ? ('server' as const) : ('offline' as const) }) };
}

/** Takes a theme from the library: '' if they may, else why not. (In a build without accounts there is no limit.) */
export async function mayTakeTheme(themeId: string): Promise<string> {
  if (!ACCOUNT.api) return '';
  const res = await askServer(`/themes/${themeId}`).catch(() => null);
  if (res?.ok) {
    // (how many free themes are left has changed: the panel asks again)
    changed();
    return '';
  }
  if (res?.status === 401) return 'Sign in first: open Settings in the Web Whimsy side panel, then Account.';
  const said = (await res?.json().catch(() => null)) as { code?: unknown; resets?: unknown } | null | undefined;
  // (how many are left has changed, or is known now)
  if (res) changed();
  return wordsFor(said?.code, said?.resets) || 'Could not reach Web Whimsy. Try again in a moment.';
}

/** The CSS of a theme that was taken (or, to preview it, of any), or why not. Only our own website is shown who is asking. */
export async function downloadCss(origin: string, themeId: string, versionId: string, preview = false): Promise<{ css: string } | { whyNot: string }> {
  const ours = origin === new URL(SITE_URL).origin || origin === 'https://webwhimsy.com';
  try {
    const token = ACCOUNT.api && ours ? await serverPass() : null;
    const res = await fetch(`${origin}/api/v1/themes/${themeId}?version=${versionId}${preview ? '&preview=1' : ''}`, { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20_000), headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (res.status === 401) return { whyNot: 'Sign in first: open Settings in the Web Whimsy side panel, then Account.' };
    if (res.status === 404) return { whyNot: 'This theme is no longer available.' };
    const body = res.ok ? ((await res.json()) as { css?: unknown }) : null;
    if (typeof body?.css === 'string') return { css: body.css };
  } catch {
    /* said below */
  }
  return { whyNot: 'The theme could not be downloaded. Try again in a moment.' };
}

/** A submitted version, for a moderator's review preview (as the person signed in to the extension). */
export async function downloadReview(origin: string, submissionId: string): Promise<{ json: unknown } | { whyNot: string }> {
  const ours = origin === new URL(SITE_URL).origin || origin === 'https://webwhimsy.com';
  if (!ours) return { whyNot: 'Only Web Whimsy itself can ask for that.' };
  try {
    const token = ACCOUNT.api ? await serverPass() : null;
    if (!token) return { whyNot: 'Sign in to the extension first (Settings, Account), with your moderator account.' };
    const res = await fetch(`${origin}/api/v1/review/${submissionId}`, { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${token}` } });
    if (res.status === 401) return { whyNot: 'Sign in to the extension first (Settings, Account), with your moderator account.' };
    if (res.status === 404) return { whyNot: 'Not found, or the account signed in to the extension is not a moderator.' };
    if (res.ok) return { json: await res.json() };
  } catch {
    /* said below */
  }
  return { whyNot: 'The theme could not be downloaded. Try again in a moment.' };
}

/** Opens Stripe's page to pay or manage the plan. */
export type BillingPage = 'subscribe' | 'topup5' | 'topup10' | 'manage';
const PAGES: readonly unknown[] = ['subscribe', 'topup5', 'topup10', 'manage'] satisfies BillingPage[];
export async function openBilling(what: BillingPage): Promise<string> {
  const res = await askServer(`/billing/${what}`).catch(() => null);
  if (!res) return 'That page could not be opened. Check your internet connection and try again.';
  const url = res?.ok ? String(((await res.json()) as { url?: unknown }).url) : '';
  if (!/^https:\/\/(checkout|billing)\.stripe\.com\//.test(url)) return 'That page could not be opened. Try again in a moment.';
  await chrome.tabs.create({ url });
  return '';
}

/** Answers the side panel. */
export function initAccount(): void {
  chrome.runtime.onMessage.addListener((msg: { type?: string; what?: unknown }, sender, sendResponse) => {
    if (!msg?.type?.startsWith('ww:account:') || sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
    const run =
      msg.type === 'ww:account:get' ? accountState()
      : msg.type === 'ww:account:signIn' ? startSignIn()
      : msg.type === 'ww:account:signOut' ? signOut(true)
      : msg.type === 'ww:account:billing' && PAGES.includes(msg.what) ? openBilling(msg.what as BillingPage)
      : null;
    if (!run) return;
    run.then(sendResponse, () => sendResponse(null));
    return true;
  });
}
