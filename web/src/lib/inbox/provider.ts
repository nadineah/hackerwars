/**
 * A mailbox provider, READ ONLY: what the inbox (sync.ts) needs from Zoho, or from the mock in the tests and in local
 * development. Nothing here sends, moves, deletes or marks mail; the owner does all of that in Zoho itself.
 */

export interface MailAccount {
  id: string;
  /** Its addresses, the main one and aliases. */
  addresses: { address: string; alias: boolean }[];
}

/** One message as the list gives it (no body). */
export interface MailSummary {
  accountId: string;
  folderId: string;
  messageId: string;
  receivedAt: number;
  from: string;
  fromName: string;
  to: string[];
  cc: string[];
  subject: string;
  hasAttachments: boolean;
}

/** What is read for one new message: its body (HTML or text, made safe in text.ts) and the headers that matter. */
export interface MailDetail {
  body: string;
  /** Lower-case names: message-id, in-reply-to, references, reply-to, delivered-to (when the provider gives them). */
  headers: Record<string, string>;
}

export interface MailProvider {
  name: string;
  accounts(): Promise<MailAccount[]>;
  /** The inbox, newest first, a page at a time (`start` counts from 0). */
  list(accountId: string, page: { start: number; limit: number }): Promise<MailSummary[]>;
  detail(m: MailSummary): Promise<MailDetail>;
}

/** A provider made of fixed messages, for the tests and for local development without Zoho (INBOX_PROVIDER=mock). */
export function mockProvider(accounts: MailAccount[], mail: (MailSummary & MailDetail)[], fail?: () => string | null): MailProvider {
  const check = () => {
    const e = fail?.();
    if (e) throw new Error(e);
  };
  return {
    name: 'mock',
    accounts: async () => (check(), accounts),
    list: async (accountId, { start, limit }) => {
      check();
      return mail
        .filter((m) => m.accountId === accountId)
        .sort((a, b) => b.receivedAt - a.receivedAt)
        .slice(start, start + limit)
        .map(({ body: _b, headers: _h, ...m }) => m);
    },
    detail: async (m) => {
      check();
      const found = mail.find((x) => x.accountId === m.accountId && x.messageId === m.messageId);
      if (!found) throw new Error('no such message');
      return { body: found.body, headers: found.headers };
    },
  };
}
