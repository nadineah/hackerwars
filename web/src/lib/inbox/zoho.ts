import type { MailAccount, MailDetail, MailProvider, MailSummary } from './provider';
import { parseAddresses } from './text';

/**
 * Zoho Mail, READ ONLY, through its REST API (https://www.zoho.com/mail/help/api/), with an OAuth refresh token whose
 * scopes only read: ZohoMail.accounts.READ, ZohoMail.folders.READ, ZohoMail.messages.READ. Nothing here sends, marks,
 * moves or deletes. Secrets come from the server's environment (Secret Manager in production), never from the database
 * or the browser. Not set up: no provider at all (fail closed: the inbox says so, and nothing is read).
 *
 * Endpoints as documented (checked 2026-12-14); what the docs do not settle is marked MUST TEST in
 * docs/owner-actions-admin-email.md (whether the free plan has API access; the shape of the header answer; region).
 */

export interface ZohoEnv {
  ZOHO_CLIENT_ID?: string;
  ZOHO_CLIENT_SECRET?: string;
  ZOHO_REFRESH_TOKEN?: string;
  /** For another data centre, e.g. https://accounts.zoho.eu and https://mail.zoho.eu/api. */
  ZOHO_ACCOUNTS_URL?: string;
  ZOHO_MAIL_API?: string;
}

type Fetch = typeof fetch;
/** Which call it was, without ids or the query (no account numbers or tokens in errors). */
const where = (url: string) => new URL(url).pathname.replace(/\/\d+(?=\/|$)/g, '/…').replace(/\/messages\/[^/]+/, '/messages/…');
const TIMEOUT = 20_000;

export function zohoFrom(env: ZohoEnv | NodeJS.ProcessEnv, fetcher: Fetch = fetch): MailProvider | null {
  const { ZOHO_CLIENT_ID: id, ZOHO_CLIENT_SECRET: secret, ZOHO_REFRESH_TOKEN: refresh } = env as ZohoEnv;
  if (!id || !secret || !refresh) return null;
  const accountsUrl = (env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com').replace(/\/$/, '');
  const api = (env.ZOHO_MAIL_API || 'https://mail.zoho.com/api').replace(/\/$/, '');
  for (const u of [accountsUrl, api]) if (!/^https:\/\/[a-z0-9.-]+\.zoho(apis)?\.[a-z.]+(\/|$)/i.test(u)) throw new Error('A Zoho address must be an https Zoho one.');
  let token: { value: string; until: number } | null = null;

  async function call(url: string, init: RequestInit = {}): Promise<unknown> {
    const res = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) });
    const text = await res.text();
    // (never the answer itself: it could echo a token or a secret; the status and which call are enough to act on)
    if (!res.ok) throw new Error(`Zoho answered ${res.status} for ${where(url)}`);
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Zoho's answer for ${where(url)} was not JSON`);
    }
  }

  async function accessToken(): Promise<string> {
    if (token && Date.now() < token.until) return token.value;
    const q = new URLSearchParams({ refresh_token: refresh!, client_id: id!, client_secret: secret!, grant_type: 'refresh_token' });
    const r = (await call(`${accountsUrl}/oauth/v2/token`, { method: 'POST', body: q, headers: { 'content-type': 'application/x-www-form-urlencoded' } })) as { access_token?: string; expires_in?: number; error?: string };
    // (only Zoho's error code, when it is one: a short word such as invalid_code)
    if (!r.access_token) throw new Error(`Zoho did not give an access token${typeof r.error === 'string' && /^[a-z_]{1,40}$/.test(r.error) ? ` (${r.error})` : ''}`);
    // (an hour, as documented; renewed a few minutes early)
    token = { value: r.access_token, until: Date.now() + Math.max(60, (r.expires_in ?? 3600) - 300) * 1000 };
    return token.value;
  }

  async function get(path: string, params: Record<string, string | number | boolean> = {}): Promise<unknown> {
    const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
    const r = (await call(`${api}${path}${q.size ? `?${q}` : ''}`, { headers: { authorization: `Zoho-oauthtoken ${await accessToken()}`, accept: 'application/json' } })) as { data?: unknown };
    return r.data;
  }

  const inboxes = new Map<string, string>();
  async function inboxOf(accountId: string): Promise<string> {
    const had = inboxes.get(accountId);
    if (had) return had;
    const folders = ((await get(`/accounts/${encodeURIComponent(accountId)}/folders`)) ?? []) as { folderId?: string | number; folderName?: string; folderType?: string }[];
    const inbox = folders.find((f) => f.folderType === 'Inbox') ?? folders.find((f) => f.folderName?.toLowerCase() === 'inbox');
    if (!inbox?.folderId) throw new Error('Zoho has no Inbox folder for this account');
    inboxes.set(accountId, String(inbox.folderId));
    return String(inbox.folderId);
  }

  return {
    name: 'zoho',
    async accounts(): Promise<MailAccount[]> {
      const data = ((await get('/accounts')) ?? []) as { accountId?: string | number; emailAddress?: { mailId?: string; isAlias?: boolean }[] }[];
      return data.filter((a) => a.accountId).map((a) => ({ id: String(a.accountId), addresses: (a.emailAddress ?? []).filter((e) => e.mailId).map((e) => ({ address: e.mailId!.toLowerCase(), alias: !!e.isAlias })) }));
    },
    async list(accountId, { start, limit }): Promise<MailSummary[]> {
      const folderId = await inboxOf(accountId);
      const data = ((await get(`/accounts/${encodeURIComponent(accountId)}/messages/view`, { folderId, start: start + 1, limit, sortBy: 'date', sortorder: false, includeto: true })) ?? []) as Record<string, unknown>[];
      return data.map((m) => {
        const from = parseAddresses(String(m.fromAddress ?? m.sender ?? ''))[0];
        return {
          accountId, folderId: String(m.folderId ?? folderId), messageId: String(m.messageId ?? ''), receivedAt: Number(m.receivedTime ?? m.sentDateInGMT ?? 0),
          from: from?.address ?? String(m.fromAddress ?? ''), fromName: from?.name || String(m.sender ?? ''),
          to: parseAddresses(String(m.toAddress ?? '')).map((a) => a.address), cc: parseAddresses(String(m.ccAddress ?? '')).map((a) => a.address),
          subject: String(m.subject ?? ''), hasAttachments: String(m.hasAttachment ?? '0') === '1' || m.hasAttachment === true,
        };
      }).filter((m) => m.messageId && Number.isFinite(m.receivedAt));
    },
    async detail(m): Promise<MailDetail> {
      const base = `/accounts/${encodeURIComponent(m.accountId)}/folders/${encodeURIComponent(m.folderId)}/messages/${encodeURIComponent(m.messageId)}`;
      const content = (await get(`${base}/content`)) as { content?: string } | undefined;
      // the documented header call (MUST TEST its shape on the account: a map and raw text are both read). Without it a
      // message sent as BCC to the safety address could look like ordinary mail: so a failure fails the message, and the
      // pass is tried again later (the mail is safe in Zoho meanwhile), rather than guessing.
      const headers = headersFrom(await get(`${base}/header`, { raw: false }));
      // an answer in a shape not understood reads as no headers at all: that is a failure too, not "nothing to say"
      if (!Object.keys(headers).length) throw new Error('Zoho gave headers in a form not understood (no Message-ID or other known header)');
      return { body: content?.content ?? '', headers };
    },
  };
}

const WANTED = ['message-id', 'in-reply-to', 'references', 'reply-to', 'delivered-to'];

/** The headers that matter, from whatever shape the answer has (an object of names, or raw header text). */
export function headersFrom(data: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (k: string, v: unknown) => {
    const name = k.trim().toLowerCase();
    if (!WANTED.includes(name) || out[name]) return;
    const value = Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
    out[name] = value.slice(0, 4000);
  };
  const raw = typeof data === 'string' ? data : data && typeof data === 'object' && typeof (data as { headerContent?: unknown }).headerContent === 'string' ? (data as { headerContent: string }).headerContent : null;
  if (raw !== null) {
    // unfold continued lines, then name: value
    for (const line of raw.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
      const i = line.indexOf(':');
      if (i > 0) put(line.slice(0, i), line.slice(i + 1).trim());
    }
  } else if (data && typeof data === 'object') {
    const obj = (data as { headerContent?: unknown }).headerContent ?? data;
    if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) put(k, v);
  }
  return out;
}
