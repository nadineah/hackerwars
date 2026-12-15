# Child safety (CSAM) and moderation: where it stands, and what only you can do

> **Update 2026-12-15:** known-material detection is now Project Arachnid Shield, and NCMEC reporting has off/mock/test/live modes. See `docs/owner-actions-shield-ncmec.md`, which supersedes the PhotoDNA and NCMEC steps below.

Written 2026-12-14 for the spec `01-web-whimsy-csam-moderation.md`.

Most of this pipeline was built earlier. It is described in **`docs/child-safety.md`**: what happens, the setup steps, and the questions for a lawyer and NCMEC. This page:
- compares what exists with the spec;
- lists what was added tonight;
- gives the decisions and outside steps that only you can take.

Nothing was deployed, registered, reported or purchased. No real or suspected material was used; the tests use harmless pictures and fake providers.

**Until the steps below are done, it fails closed:**
- only admins and invited testers can share;
- a picture that cannot be checked against known material is refused;
- no report is ever claimed as made unless NCMEC confirms it.

## What exists, against the spec

| Spec asks for | Where it stands |
|---|---|
| Server-side checks, private drafts, untrusted input, no remote pictures or hidden images in CSS | **Done.** `theme-core/src/css.ts` refuses remote URLs; pictures are re-encoded and stored privately. |
| Known-material hash matching first, provider interface, never "pass" on missing credentials, timeout or error | **Done, not live.** `web/src/lib/safety/detect.ts` (PhotoDNA adapter written from public information, **unconfirmed**). With no key, nothing can be shared (`ready.ts`). |
| Cloudflare scanner as an extra only | **Documented, not set up.** The site is "DNS only", so Cloudflare would see nothing yet (`child-safety.md`, step 6). |
| General image moderation only after no hash match; never for known or suspected material | **Different from the spec: needs your decision.** The general check (`web/src/lib/picture-check.ts`) uses **Claude (claude-haiku-5-5) through the Anthropic API**, after the hash check. The spec names OpenAI omni-moderation as a candidate, "only after the provider confirms incidental untrusted-upload handling is permitted", and says no general-purpose AI for suspected material. See decision 2. |
| On a hash match: block access, revoke publishing, keep evidence, urgent case, generic message | **Done.** The theme is never public or is removed for good; evidence is kept; the incident is opened and the admins are emailed. **Difference:** the account is **suspended**, so sign-in is turned off too. The spec wants only publishing revoked, with sign-in, billing cancellation and closure still possible. See decision 3. |
| User report form (no attachments) and a safety email for non-users; hide at once; rate limits; an allegation is not a finding | **Done.** 5 an hour, 10 a day; `classification` keeps known, suspected and allegation apart everywhere. |
| Owner sees written details only; actions: report to NCMEC (labelled), clarify, escalate, dismiss, remove; never restore just because there was no hash hit | **Done**, in `/moderation/incidents`: report, remove, restore (not after a match or report), hold, release, suspend, filed by hand, refer, close, destroy evidence. "Ask for clarification" is done by email from Zoho (the safety mail is now in the Inbox). |
| Durable NCMEC outbox: states, receipt id, retries, reconcile before retrying, alerts on failure, manual fallback | **Done, not live.** `cybertip.ts` and `worker.ts`: pending → finishing → submitted / failed, and only "submitted" when NCMEC says so. The XML is **unconfirmed** against NCMEC's schema. "I reported it myself" records a manual report. |
| Evidence: restricted, write-once storage, audited, a year after a report, legal holds, no automatic purge | **Done in code; storage not set up.** Until the dedicated bucket exists, evidence goes to a server-only part of the ordinary bucket (`child-safety.md`, step 3). |
| Shared dashboard: counts, tasks, timeline, holds that never release each other | **Partly.** Added tonight:<br>- summary counts on `/moderation`: To do, child-safety incidents open (and whether something failed), copyright cases, reports, unread mail;<br>- one hold check for every restore path (`repo/holds.ts`): a child-safety release never lifts a copyright case or another report, and the reverse;<br>- safety-address mail in the Inbox (restricted, alerts carrying no content).<br><br>Each incident has its own timeline (`incidentLog`). **Not built:** incidents as items on the shared To do list, repeat-until-acknowledged alerts, a daily digest, filters by assignee. |
| Tests with harmless fixtures only | **Done:** `tests/child-safety.test.ts`, plus `tests/web-copyright.test.ts` (independent holds) and `tests/web-inbox.test.ts` (restricted mail). |

## Added tonight that touches child safety

- **`web/src/lib/repo/holds.ts`.** When an incident is released ("restore"), the theme stays down if a copyright case or a report that hid it still holds it (`safety/incidents.ts`).
- **The Inbox** (`docs/owner-actions-admin-email.md`):
  - mail to the safety address is restricted, with links removed and the text behind a click;
  - it is never forwarded, and attachments are never copied;
  - it gives you an urgent task and an alert with no content.
- **Summary counts on `/moderation`.** No incident details appear there, only counts and a link.

## Decisions only you can make

1. **Reporting threshold.** Today only **recognised known material** is reported automatically. Suspicions and user reports wait for you, and the incident page labels them as such.

   The spec agrees: "automated reporting for verified matches only after written provider/NCMEC workflow confirmation". Confirm with counsel when an AI suspicion or a user report becomes "actual knowledge" (18 U.S.C. 2258A), and get NCMEC's written confirmation before turning on automatic reports.
2. **The general check: keep Claude, or move to OpenAI omni-moderation (or neither).** Either way, ask the provider in writing whether incidental untrusted uploads may be sent to it.
   - Today it only ever sees pictures that passed the hash check. It also reads titles, descriptions and drawn CSS.
   - Keeping Claude: confirm with Anthropic that this use fits its usage policy and terms. Then keep it, and record the answer in `docs/child-safety.md`.
   - Moving to OpenAI omni-moderation: the work is a new `checkPicture` adapter in `web/src/lib/picture-check.ts`, plus its key in Secret Manager. I can build it once you decide.

   **The general check is not a CSAM detector**, and a "fine" result is not proof of anything.
3. **Account restriction after a match.**
   - Today: full suspension (sign-in off, sessions ended).
   - The spec: publishing off, but signing in, cancelling the subscription and asking for account closure still possible.

   Ask counsel which one. A suspended account's subscription also keeps being charged until you cancel it in Stripe (noted in `child-safety.md`). Changing to "publishing off only" is a small change in `safety/worker.ts` and `incidents.ts`.
4. **Retention.** Evidence is kept for a year after a report, and longer under a legal hold. Before a report, it is kept while the case is open. Counsel to confirm both, plus the uploader IP rule ("kept only for incidents found on upload").
5. **Alert destination.** Urgent alerts go to the safety address and every admin by email (through Resend). The spec asks for a dedicated business channel, not a personal inbox, with alerts repeated until acknowledged. Decide the channel, for example a separate address or a phone notification service. Repeating alerts are not built.

## Outside steps (from `docs/child-safety.md`, in order)

1. **PhotoDNA** (free, needs approval). Apply at https://myphotodna.microsoftmoderator.com/Profile. Once approved:
   - check `photoDna()` against their documentation and test with their harmless test pictures;
   - `firebase functions:secrets:set PHOTODNA_KEY`, and add the name to `secrets` in `web/safety.config.json`.

   **Blocker for public sharing.**
2. **NCMEC ESP registration and CyberTipline API access** (test first). Set `NCMEC_USER` and `NCMEC_PASSWORD` as secrets, then `"ncmec": "test"`. Check the XML against their schema and send test reports, then switch to live. **Blocker for automatic reporting.** Until then, report by hand at https://report.cybertip.org and record it on the incident.
3. **Evidence bucket and worker service account**, as in `child-safety.md` step 3. Restricted, uniform access, audit logs, a one-year retention policy (not locked). **Blocker for proper evidence storage.**
4. **Resend** for alert emails (`RESEND_API_KEY`), and the support and safety addresses in Settings.
5. **Reporting contact** name on `/moderation/incidents`.
6. **Cloudflare CSAM scanning**: optional, and only useful once the site is proxied through Cloudflare (test first).
7. **Legal review** of `docs/child-safety.md`, of this page and of the questions at the end of `child-safety.md`.
8. **Production activation:** only after 1–5 and 7, tick **Let everyone with an account share** on `/moderation/incidents`.

## Commands

```
node scripts/run-tests.mjs child-safety   # child safety (harmless pictures, fake PhotoDNA and NCMEC)
node scripts/run-tests.mjs                # everything
cd web && npx tsc --noEmit -p .           # typecheck
```

## Not verified

- **PhotoDNA and NCMEC adapters:** neither has been run against the real services, which need approval first.
- **The new moderation summary and Inbox pages:** typechecked, and their logic is tested. I did not view them signed in tonight, so open `/moderation` once to check the layout.
