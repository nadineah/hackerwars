# To do

Things decided to look at later. Add the date and who asked; take an item out when it is done.

## Illustrators

- **Drawings that do not fit the most** (2026-12-24). Measured that day (`scripts/e2e/drawing-sizes.mjs`, numbers in
  `src/background/illustrator.ts`): Sol and Sonnet have the lower most of 8,000 tokens at low and medium, Opus at low only (at medium it wrote up to
  7,200, measured again that evening: too near 8,000).
  Two things were left as they are:
  - **Claude Haiku 5.5 at high** wrote a whole-page drawing that was cut off at 16,000 tokens. Haiku may now write the
    20,000 our server takes (owner, 2026-12-24). Not measured since: if drawings are still cut off, the server's own
    limit (`MAX_OUTPUT` in `server/src/core/ai.ts`) would have to go up for it.
  - **Gemini Helium** writes long drawings (13,800 tokens at medium, 26,000 characters where 12,000 were asked for):
    it keeps the full most, and is the dearest per drawing after Opus (5 to 10 cents).
  Only a few drawings were made of each. Counting what real drawings take, once people use them, would say more.
- **What a change by the illustrator costs** (owner, 2026-12-24). Estimated at 1 to 3 cents on Sol; measure it once
  real changes have been made (the saved test runs in `bench-out/flows` have the numbers).

## Caching (measured 2026-12-24, nothing built)

- **The first request of every turn is read whole, at the full price** (about 2 cents of a turn that costs 8 to 12 on
  Gemini Helium). Looked into on 2026-12-24 (`scripts/e2e/cache-prefix-probe.mjs`; Google's caching and pricing pages):
  - Gemini Helium, the default designer, has **no explicit caching** (the Gemini 4 models are "implicit caching only"),
    so the server cannot keep the tools and instructions cached for it.
  - Its automatic cache hits **inside a conversation** (a request that begins with the whole request before it): that
    already works, and is why a turn's later requests are cheap.
  - Across conversations it does not hit in practice: of 14 new conversations sent with exactly the same tools and
    instructions, seconds apart, one was read from the cache. Sending the settings as the first words of the
    conversation, so that every kind of turn begins the same, made no difference (0 of 4), so the request was left as
    it is.
  - What could still be done: **explicit caching for Gemini 3.8 Flash and 3.6 Flash**, which do offer it. It would save
    about 0.6 cents a turn on those models and costs storage every hour a cache is kept (0.50 dollars per million
    tokens an hour, about half a cent an hour for our tools and instructions, per cache), so it only pays with a
    turn or more an hour. **Owner, 2026-12-24: leave it, since it does not help the default model.** Or **fewer tokens
    in the tools and instructions** (9,250 now): each 1,000 less is 0.15 cents off every turn's first request.

## Server

- **Merge the server change into main** (2026-12-24): the "wait" answer and the higher at-once limit for paying accounts
  were deployed from the `simplified-mode` branch (commit c0031a8). A deploy from main before that branch is merged
  would take them away again.
- **Our own rate limits with the AI providers** (2026-12-24): one account at eight at once is checked on the live server
  (`scripts/e2e/at-once.mjs`: eight answered, the ninth told "too_many"), and that is nothing
  now; check the rate tier of our OpenAI, Google and Anthropic keys before many accounts run Ultra together.

## Later versions

- **Scripts on a page, if the store allows them with the user's permission** (owner, 2026-12-24, for v2): motion that
  reacts to the mouse or to chance, and clicks that are remembered, need them. Page scripts were cut for v1.
