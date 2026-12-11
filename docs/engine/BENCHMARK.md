# Design engine: live benchmark procedure

Nothing here has been run with a real model. Mock runs prove the machinery, not quality or savings.

## Question

Does a cheaper model with the engine make acceptable themes for materially less than the classic pipeline? The measure is **cost per acceptable theme**: everything spent on a variant, including failed and rejected attempts, divided by the number of themes the owner accepts. Target to confirm or reject: at least 50% lower than the classic baseline, with no loss in accepted quality and no broken site function. A theme that breaks the site is a failure whatever it looks like.

## Variants

| # | Pipeline | Designer | Reviewer | Why |
|---|---|---|---|---|
| A | classic | the current default | none | baseline |
| B | engine | same Claude model as A | off | what the architecture alone saves |
| C | engine | `gemini-3.8-flash` | off | the cheaper model end to end |
| D | engine | `gemini-3.8-flash` | `gemini-3.5-flash-lite` | what the reviewer adds and costs |
| E (optional) | engine | `gemini-3.5-flash-lite` | off | the floor |

Run A and B only with the owner's go-ahead for the Claude spend (A on Opus is about $0.40 per theme by the earlier simulated runs). Earlier simulated results are in memory and the two reports linked there; they are not a substitute for A.

## Prompts and sites

Same prompt, intensity, window size (1280x800) and image setting (off) for every variant. Prompts: `scripts/bench/dry.ts` `PROMPTS` (a recolour, cozy cottagecore, an enchanted forest, a header-and-sidebar anchored theme, cozy kawaii, panda tea time), plus two follow-ups on a finished theme ("make the leaves red": a picture edit; "the search suggestions are unreadable" with the suggestions open: a targeted repair). Sites: YouTube home (signed out), a Wikipedia article, Twitch directory, Pinterest ideas page. Public pages, signed out.

## Stages

1. **Dry run** (no cost): `node scripts/engine-bench.mjs dry`. Must print `DRY RUN OK`.
2. **Smoke** (cents): one prompt on one site with variant C. Check in Settings, Design engine: the session appears with token counts and a cost; the theme shows; Stop works; the key is not in the exported JSON.
3. **Pilot**: 3 prompts x 2 sites x variants C and D (12 sessions; at the default $0.60 limit the most this can cost is $7.20, expected far less). Stop a variant early if it breaks sites twice or passes its limit on every run.
4. **Full**: all prompts x sites for the variants still standing, and B and A if approved.

## Running sessions from the command line

`scripts/e2e/live.mjs` runs one site and one or more prompts with a real model in the test browser, and writes the costs, the replies, what was sent to the model and what it answered, and before and after screenshots to `bench-out/live/`. This spends money.

```sh
WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
node scripts/e2e/live.mjs --site wikipedia --prompt "Make it pink"
node scripts/e2e/live.mjs --site youtube --prompt "cozy cottagecore" --reviewer gemini-3.5-flash-lite
```

Keys are read from `%USERPROFILE%\.webwhimsy\gemini.key` (and `anthropic.key`), one line each, made by the owner; never from the command line or the repo. Spend is added up per model in `%USERPROFILE%\.webwhimsy\spend.json`, and a run that could take a model past its cap (`--cap`, $10 unless said) is refused before anything is sent. `--designer mock` costs nothing and needs no key. The options are listed at the top of the script.

## For each session, record by hand

In a sheet, next to the session id (shown in the export): accepted (yes/no), and for each of YouTube/Twitch/etc. the function checks: search suggestions readable; menus readable; sidebar expands and collapses; a video or article page still looks right; scrolling; the theme switched off restores the site. Note which states were opened. Rate prompt fidelity, art quality, cohesion, integration with the page, readability (1-5). Where possible judge variants side by side without knowing which is which.

## Numbers

In the side panel: Settings, Design engine, **Export JSON** after each batch. Put the ids of accepted sessions in `accepted.txt`, one per line, then:

```sh
node scripts/engine-bench.mjs report export-1.json export-2.json --accepted accepted.txt
```

It prints per variant: sessions, median/min/max cost, designer calls, runs, reviews, seconds, time to first change on the page, requests with unknown cost, accepted count and cost per accepted theme. Costs are estimates from the price table in `src/engine/ledger.ts`; reconcile the totals with Google AI Studio's usage page and the Anthropic console before deciding anything.

## Reading the result

- The reviewer earns its place only if D's cost per accepted theme is lower than C's, or D's themes are accepted clearly more often. Its own requests are cheap; the designer turns it triggers are not.
- With fewer than about ten sessions per variant, report the range, not a conclusion.
- Decide the default only after the owner has looked at the themes. Nothing changes the default by itself.
