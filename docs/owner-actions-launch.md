# Before launch: what is left, and in what order

Written 2026-12-19, at the end of the account and payments testing. The owner tests a little more first and starts on
this list the week after. A later session: read this first, then `docs/chrome-store.md`.

## Where things stand

- **Code:** everything is on `main` (same as the branch `new-account-testing`) and deployed: the AI server
  (`functions:server`), the website (`functions:library`) and the dashboard (`hosting`). 117 test files pass.
- **Payments:** Stripe is still its **sandbox** (checkouts are `cs_test_…`; pay with `4242 4242 4242 4242`, any
  future date, any CVC). The switch to live is planned for launch day (step 4).
- **Sign-ups:** closed. The public sees the waitlist page; testers and admins are let in from the dashboard.
- **Child safety:** NCMEC reporting is **live** (`web/safety.config.json`: `"ncmec": "live"`), and every report waits
  for an admin's **Send to NCMEC now** (`ncmecAutomatic: false`). See `docs/owner-actions-shield-ncmec.md`.
- **Tested live on 2026-12-19:** the extension and the website signed out, free and subscribed; signing in and out
  linked between them; subscribe, top-ups, refund, cancel, pause and resume, a failed renewal and renewals (Stripe
  test clocks); the free limits (credits, the two free themes, everyone's daily cap); deleting an account and making
  it again (free credits are not given twice); connection and server failures.

## 1. Your own testing (now)

Load **`dist-online`** in your own Chrome: `chrome://extensions` → Developer mode → **Load unpacked** →
`C:\dev\whimsyweb\dist-online`. That is the build customers get (accounts, credits, payments). `dist` is the
developer build with your own keys and no accounts: not for this. After a rebuild, press the reload arrow on the
extension's card. Send screenshots of anything that feels off.

## 2. Chrome Web Store (start first: the review is the longest wait)

Everything to paste is in `docs/chrome-store.md`. In short:

1. Make the file: `npm run package` → `release/web-whimsy-<version>.zip` (the release build: https only, no fixed
   extension id, so the store gives it its own).
2. Upload it as **unlisted** first. Put the id the store gives it in `EXTENSION_IDS` and the store page in
   `EXTENSION_STORE_URL` (`web/.env.web-whimsy`), deploy the website, and check that the store's copy signs in. At
   launch, take the development id (`gamiooikjignaoknbfofkccpleblnfik`) out of `EXTENSION_IDS`: its key is public.
3. Expect a **manual review of days to a couple of weeks**: the extension asks for every site (`<all_urls>`). Each
   permission needs its reason in the dashboard. (The `debugger` permission is gone: Page scripts, the only thing
   that used it, were removed on 2026-12-24.)
4. The reviewers need a way in while sign-ups are closed: a test account (see `docs/chrome-store.md`, "For the
   reviewers"), or open sign-ups first.

## 3. Counsel check (before opening)

- The Terms (`/terms`) and Privacy policy (`/privacy`) as they are live now.
- Refunds: there is no refund promise ("write to us if you were charged by mistake"; refunds are given by hand in
  Stripe). The EU/UK 14-day right to withdraw from digital purchases: Stripe Checkout can ask for the consent that
  waives it; decide with counsel.
- Child safety: what is kept, for how long, and the reporting duty (live, approved by an admin each time). Someone
  must watch the moderation queue once the public can share themes.

## 4. Stripe: the switch to live (on launch day, about 30 minutes)

The owner does 1–5 in the Stripe dashboard in **live** mode; nothing there affects the site until step 6.

1. Finish activating the account (business details, bank, statement descriptor such as `WEBWHIMSY`).
2. **Product catalog** → three products: *Web Whimsy plan* $6.99 USD recurring monthly; *400 AI credits* $5 one-off;
   *850 AI credits* $10 one-off. Send the three `price_…` ids (not secret).
3. **Settings → Billing → Customer portal**, like the sandbox: cancel at the end of the billing period (with
   reasons); pause on, 1 month; switching plans off; payment methods and invoice history on.
4. **Developers → Webhooks** (Workbench → Event destinations) → add an endpoint for your account:
   `https://us-central1-web-whimsy.cloudfunctions.net/api/stripe`, with these 7 events: `invoice.paid`,
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.deleted`,
   `customer.subscription.updated`, `charge.refunded`, `charge.dispute.created`.
5. **Developers → API keys → Create restricted key** "Web Whimsy server": Customers *Write*, Checkout Sessions
   *Write*, Customer portal *Write*, Subscriptions *Write*, Charges *Read*; everything else *None*.
6. The owner pastes the two secrets straight into Firebase (never into a chat), one at a time:
   `npx firebase-tools functions:secrets:set STRIPE_KEY --project web-whimsy` (the `rk_live_…` key) and
   `npx firebase-tools functions:secrets:set STRIPE_WEBHOOK --project web-whimsy` (the endpoint's `whsec_…`).
   The server and the website both use `STRIPE_KEY`.
7. Then (Claude or a developer): the three price ids into `server/.env.web-whimsy` (`PLAN_PRICE`, `TOPUP5_PRICE`,
   `TOPUP10_PRICE`); deploy `functions:server` and `functions:library`; `node scripts/e2e/stripe-mode.mjs` must say
   `cs_live_`. Then one real $6.99 subscription with the owner's own card, refunded in Stripe.

Accounts linked to a sandbox customer get a new live one by themselves the first time they open a payment page.

## 5. Opening the door

- Dashboard (`/admin`): open sign-ups, and email the waitlist.
- Set the spending caps for the volume you expect (dashboard): everyone's free AI is $15 a day and $75 a week now,
  and all AI together $25 a day.
- Make sure someone reads `help@webwhimsy.com`.
- Decide what the home page is once sign-ups are open (pre-release audit of 2026-12-31, finding W-2, in
  `PRE_RELEASE_AUDIT.md`): `https://webwhimsy.com/` is always the static waitlist page (`site/dist/index.html` is served
  before the website), with no link to sign in, to the themes or to the extension. The website's own home page
  (`web/src/app/page.tsx`) is never shown there until that file is no longer built and the headers `firebase.json`
  sets for `/` go with it.

## For the next session (Claude)

- Commit only after the full suite says "All N test files passed"; commit to `new-account-testing` and fast-forward
  `main` when the owner asks. Deploy order: `functions:server`, then `functions:library`, then `hosting`.
- Builds: `npm run build` → `dist` (own keys); `WW_OUTDIR=dist-online node build.mjs --online` (the customers'
  build, for testing); `WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online` (the test harness's);
  `npm run package` (the store's zip).
- End-to-end checks in the real extension (`scripts/e2e/`): `states.mjs out|in [--ai] [--links|--site-out]`,
  `panel-changes.mjs`, `account-failures.mjs`, `free-limits.mjs`, `locks.mjs`, `fail-flows.mjs`,
  `editor-flows.mjs`, `stripe-mode.mjs`. A tester signs the extension in once by hand: `tester-connect.mjs` (the
  website only accepts a sign-in made in the last 5 minutes, so tests cannot sign the website in by themselves).
- The tester account (address in `%USERPROFILE%\.webwhimsy\tester.txt`) was deleted and made again by the owner on
  2026-12-19; its kept sign-in (`tester-session.json`) no longer works: run `tester-connect.mjs` again.
- In Git Bash, never put backticks inside a double-quoted command, and never rely on backslashes in a heredoc: write
  scripts to a file with the editor first.
