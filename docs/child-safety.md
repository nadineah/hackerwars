# Child safety

How Web Whimsy handles child sexual abuse material (CSAM), and what the owner still has to set up.

**This is not a statement that we comply with the law.** Have a lawyer read this page, and NCMEC answer the questions at the end, before sharing is opened to everyone.

## What happens

| What | Nobody can see it | Account | NCMEC |
|---|---|---|---|
| **Recognised** as known (fingerprint match) | at once, for good | suspended | reported automatically |
| **Suspected** by the general AI check on upload | never was public | cannot share | an admin decides |
| **Reported** by a user | at once, until decided | unchanged | an admin decides |
| A reported theme is then **recognised** | for good | suspended | reported automatically |

These three are kept apart everywhere: `Incident.classification`, the emails, and what NCMEC is told. Not being recognised never counts as being safe.

- A picture is compared with known material before anything else sees it, including the general AI. If that cannot be done, the picture is refused and not kept.
- Themes cannot load pictures from anywhere else, or hide any in CSS (`theme-core/src/css.ts`). Detailed drawings in the CSS are drawn and shown to the general AI check when publishing.
- Admins see only what was written down. No page or email shows the material or leads to it. Under an incident, even admins and the maker get "not found".
- Evidence is written once and never overwritten. It is kept for a year after reporting, and under a legal hold for as long as that lasts. Then an admin can have it destroyed; nothing is destroyed by itself.
- Anything that fails is tried again every few minutes to hours, and the admins are emailed. A report counts as made only when NCMEC says so. Test reports are marked as not real.

Code: `web/src/lib/safety/` (detect, evidence, cybertip, incidents, worker, ready). Admin pages: `/moderation/incidents`. Tests: `tests/child-safety.test.ts`, with harmless pictures only.

## Who may share meanwhile

Only admins and invited testers, even if sign-ups are open, until everything under "Set up" is done and an admin ticks **Let everyone with an account share**.

## Set up

After each step that says "add", put the name in `web/safety.config.json` and deploy. Never put a key or password itself in a file.

1. **PhotoDNA** (free). Apply at https://myphotodna.microsoftmoderator.com/Profile. Once approved:
   - Compare `photoDna()` in `web/src/lib/safety/detect.ts` with their documentation, which only approved customers can see. **It has not been confirmed.** Try it with their harmless test pictures.
   - `firebase functions:secrets:set PHOTODNA_KEY`, then add `PHOTODNA_KEY` to `secrets`.
2. **NCMEC.** Register as an electronic service provider (start at https://www.missingkids.org/gethelpnow/cybertipline, or call 1-800-843-5678), and ask for CyberTipline API access, test and live.
   - (Superseded 2026-12-15: the secrets are now `NCMEC_PROD_USERNAME`/`NCMEC_PROD_PASSWORD`, `NCMEC_TEST_USERNAME`/`NCMEC_TEST_PASSWORD` and `NCMEC_REPORTER`; see `docs/owner-actions-shield-ncmec.md` for the modes off, mock, test and live.)
   - Check `reportXml` and `fileXml` in `cybertip.ts` against their schema (`/ispws/xsd`), and send test reports.
   - Only then set the live credentials and `"ncmec": "live"`.
3. **Storage for evidence.** In Google Cloud, create a bucket (us-central1) with public access prevention and uniform access. Set a one-year retention policy (not locked), and turn on data access audit logs for Cloud Storage.
   - Create a service account for the worker. Give it: Cloud Datastore User; Firebase Authentication Admin; Storage Object Viewer on the ordinary bucket; Storage Object Admin on this one.
   - Give the website's account (…-compute@developer.gserviceaccount.com) only Storage Object Creator on this bucket, and remove the default "legacy" owner, editor and viewer permissions.
   - Put their names in `evidenceBucket` and `workerAccount`. Until then evidence goes to a part of the ordinary bucket that only our server can reach.
4. **Emails.** Make a Resend account for webwhimsy.com; `firebase functions:secrets:set RESEND_API_KEY`; add it to `secrets`; done. They come from the support address on the admin dashboard (which has to be at webwhimsy.com), and go to the child safety address there and to every admin.
5. **Reporting contact.** Fill in a name on `/moderation/incidents`. NCMEC is given the child safety address from the admin dashboard.
6. **Cloudflare** (an extra, not instead). Caching, Configuration, CSAM Scanning Tool. It only sees pictures that pass through Cloudflare's cache, and webwhimsy.com is "DNS only" now, so it would do nothing yet. Proxying the site needs testing first. What it finds comes by email once a day: report the theme here when it does.

## If NCMEC's system does not work

File it by hand at https://report.cybertip.org or 1-800-843-5678, using the facts on the incident's page. Then press **I reported it myself** with their number. Do not open, download or attach the material yourself; ask NCMEC how to provide it.

## Decided so far, to be confirmed

- **What is reported without asking:** only recognised material. Suspicions and user reports wait for an admin.
- **False reports:** anyone with an account can hide a theme with a child safety report, so this can be abused. They can send 5 reports an hour and 10 a day, and a version that was given back is not hidden again. Visitors without an account are given our email address and NCMEC's instead.
- **Pictures that could not be checked** are refused rather than stored to try again, so we never hold unchecked pictures.
- **Cached copies:** pictures are cached for at most a minute, so nothing has to be cleared by hand.
- **Internet addresses** of uploaders are kept only for incidents found on upload, not for every upload. So a theme reported later comes without one.

## Not covered yet

- Reporting a profile photo (they are checked on upload like any other picture).
- A suspended account's subscription goes on being charged: cancel it in Stripe.
- Pictures made of CSS alone (shadows, gradients) are only read as code by the general AI.

## Ask a lawyer, or NCMEC

1. When does a suspicion by AI, or a user's report that nobody looked at, become "actual knowledge" that must be reported (18 U.S.C. 2258A)?
2. May suspected material go to the general AI service at all, and under which terms?
3. Is our storage consistent with the NIST Cybersecurity Framework, as 2258A(h) requires?
4. What else should reports include, and for how long should we keep upload addresses?
5. What do other countries our users live in require?

## A theme that is gone can still be reported (2026-12-19)

`web/src/lib/repo/gone.ts`. When a theme that was ever public is deleted (by its maker, or with its maker's account),
a small record stays in `goneThemes/{themeId}`: its slug and site, the fingerprints (SHA-256) of every picture it ever
had, when it was published and deleted, and its maker: their uid while the account exists, afterwards only the one-way
marks of their address (the ids of `claims`, server/src/core/claims.ts). No stylesheet, no picture, no title, no email.

- The theme's old page (`/themes/<slug>`) says it is no longer in the library and takes a report from someone signed
  in; it tells them to report child sexual abuse material to the NCMEC CyberTipline themselves (they hold the only
  copy) and not to send it to us. The extension's "Report theme…" on an installed library theme opens that page.
- Moderators see such reports on /moderation ("Reports of themes that are gone") with the record and whether the maker
  has an account now (found by uid, or by the marks). Nothing of the theme can be looked at. They can: block (its
  exact pictures go on the refused list for good, and the maker's accounts may not share and cannot be deleted until
  it is lifted), lift, or dismiss.
- An exact fingerprint only stops the identical file; a picture saved again or resized has another.
- Tests: `tests/gone-themes.test.ts`.
