# Business email in the admin: what is built, and what only you can do

Written 2026-12-14 for specs `03-web-whimsy-admin-email-dashboard.md` and `04-web-whimsy-zoho-mail-integration.md`.

**Your decision (2026-12-14): viewing only.** The admin shows incoming business mail. You read, reply and send from Zoho as you do today. There is no compose, send, drafts or outbound adapter: those parts of spec 04 were not built.

Everything here was built and tested **locally only**, with made-up mail and a fake Zoho. Nothing was:
- deployed;
- connected to your Zoho account;
- changed in DNS, MX or Zoho settings;
- given any credential.

**Live inbound sync is implemented but NOT verified.** It needs your Zoho account (steps below).

## What it does

- **Moderation → Inbox** (`/moderation/inbox`), admins (moderators) only.
  - Boxes: All mail, Support, Copyright, Safety, Billing, Waitlist, Other addresses, each with an unread count.
  - Archived mail.
  - Search over sender, subject and address.
  - A message view showing its conversation.
- **Mail is plain text only.**
  - HTML is never shown. Pictures, attachments, fonts and anything remote are never loaded.
  - Links are text you can read but not click.
  - Hidden characters that disguise text are removed.
  - Attachments are only noted ("has attachments, not shown"), never copied.
- **Safety mail** (sent to the safety address, or moved to Safety) is **restricted**:
  - its links are removed altogether;
  - its text is shown behind one more click;
  - it is never forwarded;
  - you get an urgent task and an email alert that contains **no content**.

  Mail to none of the configured addresses, with nothing saying where it was delivered, is restricted too. It could have been a BCC to the safety address.
- **Copyright mail** gives you a task: read it, and open a case if it is a notice. Mail from a claimant or a maker in an open copyright case is linked to that case automatically.
- **Sorting** is by the business address it came to:
  - the Delivered-To header when Zoho gives it, else To and CC;
  - matched against your contact addresses (Settings) plus any extra ones you add (`config/inbox` → `mailboxes`, for example `billing@`);
  - one address used for two things (abuse@ is both safety and copyright by default) counts as Safety.
- **Your actions** never change Zoho:
  - mark read or unread, archive, move to another box;
  - link or unlink a case (copyright case, child-safety incident, report);
  - "Replied in Zoho" with a note. The site never claims it replied.
- **Reading mail (the worker, every few minutes)**:
  - Reads the newest first, back to a little before the newest message already kept.
  - It keeps each message once: by Zoho's message id, and by its Message-ID at the same address.
  - When there is more than one pass can read, it carries on next time from a little earlier than where it stopped. The newest mail is still read first, so safety mail never waits behind a backlog.
  - A message that cannot be read is retried until it is read; the others are kept meanwhile.
  - Once a day it re-reads the last 3 days in full, as a check.
  - Two passes never read one account at once.
  - The first pass reads back 30 days (`INBOX_BACKFILL_DAYS`). Older mail stays in Zoho only, and the Inbox page says from which date.
- **Failures**: after 3 failures in a row you get an alert (again at most every 6 hours). The Inbox page also shows failures, a stale sync and a backlog. Errors never include what Zoho answered or any token. **Mail always keeps arriving in Zoho**, whatever happens here.

## Files and commands

| What | Where |
|---|---|
| Provider interface and mock | `web/src/lib/inbox/provider.ts` |
| Safe text, addresses, Message-IDs | `web/src/lib/inbox/text.ts` |
| Sync (checkpoint, resume, retry, lease, alerts) | `web/src/lib/inbox/sync.ts` |
| Zoho Mail adapter (read only) | `web/src/lib/inbox/zoho.ts` |
| Admin actions (list, open, change) | `web/src/lib/repo/inbox.ts` |
| Inbox page | `web/src/app/moderation/inbox/page.tsx` (linked from `/moderation`) |
| Worker step | `web/src/worker.ts` (runs only when the Zoho secrets are set) |
| Tables | `inbox`, `inboxSync` in `web/src/lib/tables.ts`, `web/src/lib/db.ts` |
| Indexes | `firestore.indexes.json` (`inbox`: shelf + receivedAt, archived + receivedAt) |
| Tests | `tests/web-inbox.test.ts` (61 checks) |

```
node scripts/run-tests.mjs inbox     # the inbox tests
node scripts/run-tests.mjs           # everything (91 files)
cd web && npx tsc --noEmit -p .      # typecheck
```

Codex reviewed it three times (read-only). Every problem it found was fixed and tested:
- **Sanitizer gaps:** malformed HTML, quotes inside attributes, and safety links without a scheme.
- **Mail that could be skipped:** deletions in Zoho shifting pages, failures during a backlog, and the daily re-check.
- **Safety mail shown as ordinary:** when headers failed or came in an unknown shape.
- **Alerts:** an alert marked sent when it was not.
- **Secrets in errors.**
- **Two passes at once.**
- **List limits hiding mail.**

## What the Zoho documentation says (checked 2026-12-14)

| Question | Documented | Source |
|---|---|---|
| IMAP / POP on the free plan | **No** ("not included"; "will not be available" for new free users) | zoho.com/mail/zohomail-pricing.html, /mail/help/imap-access.html |
| Email forwarding on the free plan | **No** for new free users | /mail/help/email-forwarding.html |
| REST API on the free plan | **Not stated anywhere.** MUST TEST on your account | /mail/help/api/ |
| Read scopes | `ZohoMail.accounts.READ`, `ZohoMail.messages.READ`; folders: `ZohoMail.folders` with READ (the exact `.READ` spelling is inferred: confirm when creating the client) | /mail/help/api/ |
| Auth header | `Authorization: Zoho-oauthtoken …` (not Bearer); access tokens last 1 hour; a refresh token needs `access_type=offline` | /mail/help/api/using-oauth-2.html |
| Endpoints used | `GET /api/accounts`, `/accounts/{id}/folders`, `/accounts/{id}/messages/view` (folderId, start, limit ≤ 200, sortBy=date, sortorder=false, includeto=true), `…/messages/{id}/content`, `…/messages/{id}/header?raw=false` | the API pages |
| Push / webhooks for new mail | **None documented**: the site polls | — |
| Rate limits | **Not stated**. MUST TEST (the worker reads at most 10 pages of 50 per pass) | — |
| Region | Only `.com` addresses are shown. For an EU/IN/AU account set `ZOHO_ACCOUNTS_URL` and `ZOHO_MAIL_API` | — |
| Header answer's exact shape | Not described. The adapter reads both a map and raw text, and fails a message (retried later) when it understands neither. MUST TEST | /mail/help/api/get-email-header.html |

**If the free plan has no API access, live sync is blocked.** Neither IMAP nor forwarding is available on the free plan either. The choices would then be:
- a paid Zoho plan (Mail Lite is the cheapest with IMAP; check the current price);
- or keep reading mail in Zoho only, which already works, and enter copyright notices on the Copyright cases form as today.

Do not switch MX to another service: that would stop delivery to Zoho.

## What only you can do

1. **Test API access on your account (free, 10 minutes).**
   1. In https://api-console.zoho.com create a **Self Client** (it reads only your own mail).
   2. Generate a code with the scopes `ZohoMail.accounts.READ,ZohoMail.folders.READ,ZohoMail.messages.READ` and exchange it for a refresh token, as the Zoho OAuth page shows. Use `access_type=offline`.
   3. Keep the client id, client secret and refresh token **out of any file, chat or document**.

   If Zoho refuses the scopes or the calls for your plan, that is the answer to the free-plan question. Tell me and I will update this document.
2. **Store the secrets** in Google Secret Manager as `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET` and `ZOHO_REFRESH_TOKEN`, and add those three names to `secrets` in `web/safety.config.json`. That list holds names only, never values. Optional settings:
   - `ZOHO_ACCOUNTS_URL` and `ZOHO_MAIL_API`, for a non-US data centre;
   - `INBOX_BACKFILL_DAYS`, the first read-back (default 30).
3. **The addresses.** Your contact addresses in Settings are the boxes. Two cases need a decision:
   - **Copyright mail:** by default copyright and safety share abuse@, so copyright mail goes to Safety. Use a separate copyright@ so copyright mail is not treated as restricted.
   - **Other addresses** (billing@ and so on): add them as `config/inbox` → `mailboxes: [{ "address": "billing@webwhimsy.com", "category": "billing" }]`. Possible categories: support, copyright, safety, billing, waitlist, other.

   Check which addresses and aliases actually exist in Zoho.
4. **Alerts** go to your support address and the admin emails (the same route as child-safety alerts). They contain no mail content. If you want them on a separate channel, for example a phone, say so. Send yourself a test once it is set up.
5. **Retention.** Mail kept in the admin is not deleted automatically yet. Decide how long to keep it, especially for the safety box.
6. **Deploy the indexes** (`firebase deploy --only firestore:indexes`) together with the site. The Inbox page needs them on the live database.
7. **First live run.** Use a few test emails to each address from an outside account you own. Check they land in the right box, that a BCC to the safety address shows as restricted, and that nothing is lost. Do not use real legal notices for the test.

## Not built (and why)

- **Sending, replying, drafts, templates in the admin:** your decision. You reply in Zoho.
- **Writing read/unread back to Zoho:** that would need a write scope. The token stays read-only.
- **A "reply in Zoho" deep link to the exact message:** Zoho documents none. The page links to Zoho and tells you what to search for.
- **The full unified control-room dashboard** (spec 03, second half). The moderation page now has:
  - the task list (copyright emails, safety mail, DMCA steps);
  - copyright cases;
  - the inbox with its unread count;
  - the link to child-safety incidents.

  Cards for every count, a daily digest and repeat-until-acknowledged alerts are not built yet.
