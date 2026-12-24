# To do

Things decided to look at later. Add the date and who asked; take an item out when it is done.

## Illustrators

- **Measure how much each illustrator writes for a drawing, by thinking level** (owner, 2026-12-24). Only GPT-6.2 Sol
  at low and medium is measured (22 drawings: 2,300 to 3,600 tokens on average, 5,400 at most), so only those have
  the lower most of 8,000 tokens (`src/background/illustrator.ts`, `MEASURED`). Still at the full 16,000, unmeasured:
  - GPT-6.2 Sol at high
  - Claude Sonnet 5.5, Claude Haiku 5.5, Claude Opus 5.5, Gemini Helium, at every level

  Why it matters: while a drawing is being made, our server sets its worst case aside from the account's allowance
  (16,000 tokens is 16 cents for Sol and Sonnet, 32 cents for Opus). A lower most leaves more of a small balance free
  for pictures made together. About five drawings per illustrator and level would do; or count what real drawings
  take once people use them, and set the limits from that.
- **What a change by the illustrator costs** (owner, 2026-12-24). Estimated at 1 to 3 cents on Sol; measure it once
  real changes have been made (the saved test runs in `bench-out/flows` have the numbers).

## Server

- **Deploy the "wait" answer and the higher at-once limit for paying accounts** (built 2026-12-24, not deployed):
  `server/src/core/account.ts`. Until then the extension works with the server as it is: a picture turned down for
  "too many at once" is asked for again, and one turned down because the balance is only set aside is still lost.
- **Our own rate limits with the AI providers** (2026-12-24): eight requests at once per paying account is nothing
  now; check the rate tier of our OpenAI, Google and Anthropic keys before many accounts run Ultra together.

## Later versions

- **Scripts on a page, if the store allows them with the user's permission** (owner, 2026-12-24, for v2): motion that
  reacts to the mouse or to chance, and clicks that are remembered, need them. Page scripts were cut for v1.
