# Design engine: configuration, flags, rollback

## Switching it on and off

The engine is **off by default**. With it off, nothing about making designs changes: the classic pipeline runs exactly as before.

> **Parked (2026-12-19).** The section below is no longer shown in Settings, and a switch that was left on is turned
> off when the extension updates. The component is still there (`src/sidepanel/EngineSettings.tsx`): to bring the
> section back, render it in the Settings page of `src/sidepanel/App.tsx` and take `parkEngine` out of the
> background's `onInstalled`. The Gemini key is now entered under **AI models**, with the other keys.

In a development build (`npm run build`, keys kept on the device) open the side panel, **Settings**, **Design engine (development)**:

| Setting | Meaning | Default |
|---|---|---|
| Make chat designs with the design engine | The switch. Off: classic pipeline. | off |
| Designer | `Anthropic`, `Gemini`, or `Mock` (no AI, no cost). | Anthropic |
| Designer model | A list: for Anthropic, "Same as under AI models" (so both pipelines can be compared on the same model) or Opus, Sonnet, Haiku; Gemini and Mock models likewise. It also reviews (below). | Same as under AI models |
| Visual review passes | None to 3. The designer model looks at a screenshot of the page and the designer may fix what it finds, this many times a request (one review and one fix round a pass, `effectiveConfig`). The screenshots go to the designer's provider, as its own already do. | none |
| Image review passes | None to 3. Each picture drawn by hand (draw_picture) is shown back to the illustrator this many times to draw it again better; at least once when the designer asks (`polish`). Each pass costs about what the drawing did. | none |
| Gemini API key | Shown when Gemini is chosen. Kept on the device with the other keys (the extension's own IndexedDB, which pages cannot read). | none |
| Send screenshots of the page to the reviewer's provider | Consent. The reviewer stays off until this is ticked. | off |
| Most it may cost (dollars) | Per request. The engine stops asking the model before this could be passed. | 0.60 |
| Most replies from the designer | Per request. | 12 |
| Most screenshots for the designer | Per request. | 2 |
| Layout changes | When the layout tools may be used: when the request calls for them; whenever the designer judges them needed (for benchmarks); never. Stored as `structure`: `asked`, `open`, `off`. See `LAYOUT.md`. | when the request calls for them |
| Most memory for one run of design code (MB) | The interpreter's memory limit. | 64 |

The same settings are one object in `chrome.storage.local` under the key `engine` (`src/engine/config.ts`). Every limit has a hard ceiling in code (`HARD`) that no stored value can raise. Release builds show no panel; the stored object is still honoured there, but the mock provider cannot be chosen and Gemini goes through our server.

The mock designer `mock-layout` uses the layout tools (a three column grid, a slimmer sidebar): they apply only when the request asks for layout, for example "a three column layout with a narrower sidebar".

**To go back:** untick the switch. Designs the engine made stay as they are: they are ordinary designs made of element edits, and the classic pipeline and Edit Mode both work on them.

## Where keys live

| Build | Claude | Gemini |
|---|---|---|
| Development (`npm run build`) | Anthropic key in Settings, on the device | Gemini key in Settings, on the device |
| With accounts (`build:online`, `build:release`) | Our server, secret `ANTHROPIC_KEY` | Our server, secret `GEMINI_KEY`, route `POST /ai/gemini` |

No key is ever in `chrome.storage`, the manifest, the bundle, a prompt, a log or a saved design.

**Server:** `GEMINI_KEY` is a Secret Manager secret listed on the function, so it must exist before the next deploy: `firebase functions:secrets:set GEMINI_KEY` (enter the word `unset` until there is a real key; the route then answers "not set up" and sends nothing). Models the server will pass on, and their prices, are in `server/src/core/money.ts` (`GEMINI_MODELS`).

## Limits (defaults; all in `src/engine/config.ts`)

| | Default | Hard ceiling |
|---|---|---|
| Designer replies per request | 12 | 30 |
| Runs of `execute_design` | 14 | 40 |
| Cost per request | $0.60 | $5 |
| Reviews / review-driven fix rounds | 3 / 2 | 8 / 3 |
| Designer screenshots | 2 | 8 |
| Output tokens per reply | 12,000 | 20,000 |
| Sandbox time per run | 4 s | 8 s |
| Sandbox memory per run | 64 MB | 256 MB |
| Layout operations per batch | 24 | 80 |
| Elements one design may move | 8 | 24 |
| Code size | 40,000 characters | 64,000 |
| Pictures per session | 12 | 24 |
| Picture size | 400,000 characters, 4,000 elements | 512,000 / 5,000 |
| Decorations / style operations per batch | 24 / 120 | 40 / 200 |
| Custom CSS | 20,000 characters | 40,000 |

## What is recorded

Each engine session writes one record to `chrome.storage.local` under `engineLedger` (the last 100): per request the provider, model, role, phase, attempt, time, status, token counts by kind and an estimated cost; per session counts of runs, operations, refusals, roll-backs, screenshots, reviews, fixes, code and picture sizes, and the time to the first change on the page. In development builds the classic pipeline's requests are recorded the same way (`pipeline: "classic"`), so the two can be compared. **Nothing of a page, a prompt, a picture or a screenshot is recorded.** The panel shows the last sessions and exports CSV or JSON.

## Commands

```sh
npm run typecheck                         # the extension
(cd server && npm run typecheck)          # the server
npm test                                  # every test (engine tests: npm test -- engine-)
npm run build                             # development build into dist/
WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs && node scripts/e2e/engine.mjs   # the engine in a real browser (mock model)
node scripts/e2e/layout.mjs               # the layout tools in a real browser, three fixture pages (same build)
npm run test:engine                       # only the engine's test files
npm run test:browser                      # builds the test build and runs both fixture browser scripts
node scripts/e2e/sites.mjs wikipedia      # every tool on a real website (a report with screenshots, not a gate): SITES.md
node scripts/engine-bench.mjs dry         # benchmark dry run (mock model, no cost)
node scripts/engine-bench.mjs report export.json [--accepted accepted.txt]
```
