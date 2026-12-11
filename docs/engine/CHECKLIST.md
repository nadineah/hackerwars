# Design engine: implementation checklist

Tracks the work in `Web_Whimsy_AI_Design_Engine_Implementation_Spec.md`. `[x]` done, `[~]` done in a smaller form than the spec describes (see the note and `DECISIONS.md`), `[ ]` not done.
Results are in `REPORT.md`.

## WP0 audit and baseline
- [x] Repository audit and module map (`AUDIT.md`)
- [x] Baseline recorded: 71 test files passing, typecheck clean

## WP1 shared operation layer
- [x] Typed operations with limits and stable error codes (`src/engine/ops.ts`)
- [x] Intent scope enforced in trusted code: structure when the request calls for it (named part or not), never from intensity; negation and "leave it alone"; owner setting asked / open / off (`src/engine/scope.ts`)
- [x] Draft state, revisions, rollback; compiles to the editor's `VisualEdit`s; hand edits always win (`src/engine/draft.ts`)
- [x] Flattened scene: groups, kinds with confidence, stable selectors, no field values (`src/content/scene.ts`)
- [x] Targeted DOM read through the existing lookups (the `inspect` tool)
- [x] Custom CSS policy on top of the parser-based sanitizer (`src/engine/cssPolicy.ts`)
- [x] Un-saved live preview with expiry and revert (`src/content/drafting.ts`)
- [~] Selector breadth: a group must be one tag and must not match far more than was seen; no check for selectors that grow on later pages (more important now that hide and layout are available more often)

## WP1b layout tools (owner's decision, 2026-12-10)
- [x] Fourteen typed tools: move, reorder, resize, hide, show, arrange, item, space, pin, shift, ungroup, clip, wrap, reset (`src/engine/layout.ts`, `LAYOUT.md`)
- [x] Free-form layout and hiding refused in styles, custom CSS and keyframes, whatever the request allows
- [x] Every value built by the tool from checked settings; a closed list of properties
- [x] Move reuses the editor's own move (the same element; put back when the edit goes)
- [x] Scene tells the designer what lies in what and how containers lay out their parts
- [x] Page checks per tool: took effect, still has a size, still in the page, controls reachable, no sideways scroll; rollback on high findings
- [x] Reversible: `reset`, `show`, batch rollback, Stop; one saved version per request
- [x] The person is told what changed in the structure
- [x] Unit tests (75), page tests in jsdom (31), real-browser tests on three fixtures (30)
- [~] Checked at the window's current width only

## WP1c the tools on real websites (owner's request, third round)
- [x] Script that runs every tool on a real site with no AI, with screenshots at each step (`scripts/e2e/sites.mjs`, `SITES.md`)
- [x] Nineteen sites, repeated until a round found nothing new; a final pass on one build
- [x] Seventeen general faults fixed, each with a regression test
- [x] The site's own colour variables listed by real use; "applied but not showing" checks
- [x] Machine-made names marked fragile
- [ ] Reddit and Amazon: blocked for automated browsers; need a hand test
- [ ] Signed-in pages, other window widths

## WP2 isolated execution and artwork
- [x] Sandbox runtime with kit: scene, geometry, colour, noise, SVG builder, assets, draft (`src/engine/kit.ts`)
- [x] QuickJS interpreter in WebAssembly: memory, stack, time and step limits enforced from outside; a runtime of its own per run; only text crosses (`src/engine/vm.ts`, `src/sandbox/designVm.ts`)
- [x] Hard kill as last resort, size and count limits, single validated answer; no network, timer, storage, page or extension API exists inside the interpreter
- [x] Asset registry: ids, versions, summaries; source never sent to the model; edits by command
- [x] Placement vocabulary: background, overlay, around, corners, edges, inline
- [~] No third-party graphics libraries (own pure helpers): permission was given, none is needed yet (`DECISIONS.md`, 9)

## WP3 orchestration, prompt, providers
- [x] Provider-neutral interface; Anthropic, Gemini and mock adapters (`src/engine/providers/`)
- [x] One-session orchestrator: batched cycle per call, phases, nudges, retries, limits (`src/engine/orchestrator.ts`)
- [x] Stable instructions and tools; detailed docs on demand (`src/engine/prompt.ts`)
- [x] Usage ledger, dated price table, budget with worst-case reservation (`src/engine/ledger.ts`)
- [x] Server gateway for Gemini with allowlist and billing (`server/src/core/ai.ts`)
- [x] Feature flag, off by default; classic pipeline untouched
- [~] Gemini is not streamed (progress comes from each run)

## WP4 passive QA and dynamic compatibility
- [x] Checks: contrast, sideways scroll, layout shift vs baseline, reachable controls, ornament clipping and overlap, consistency, pop-ups (`src/content/quality.ts`)
- [x] Safe fixes with recheck: ornament over a control taken off; pop-up colours from the theme; batch rollback on breakage
- [x] Untested states listed, never implied
- [~] Runtime observation: the existing observer, pop-up theming and readability repair are reused; no new observer
- [~] Targeted repair: reads the open state with `inspect`; no stored before/after DOM diff

## WP5 visual reviewer
- [x] `Vision` interface; mock, Gemini and Anthropic implementations
- [x] Consent, wrong-tab and wrong-document guards, sensitive pages, fields blanked in document, shadow roots and same-site frames; frames from other sites not drawn during the capture (changed in the third round)
- [x] Scheduling by checkpoint and change size, duplicate views skipped, recurring findings dropped, allowance
- [x] Answer validated: shape, clamped regions, bounded text, instruction-like text dropped
- [~] Duplicate detection by file fingerprint, not a perceptual hash

## WP6 integration
- [x] Flagged branch in `generateTurn`; one commit per session through the existing version path
- [x] Development settings panel with ledger view and CSV/JSON export (`src/sidepanel/EngineSettings.tsx`)
- [x] Benchmark dry run and comparison report (`scripts/engine-bench.mjs`)
- [x] Classic pipeline's usage recorded on request, for comparison
- [x] Unit and integration tests (`tests/engine-*.test.ts`), real-browser runs (`scripts/e2e/engine.mjs`, `scripts/e2e/layout.mjs`)
- [x] One version per request, counted in a real browser; no version, undo entry or stored state per operation, run, review or fix
- [~] Browser fixtures: three in a real browser (video homepage, article, shop listing); the chat-like, responsive and huge-DOM fixtures of §20.2 are not built
- [x] Docs: `CONFIG.md`, `SECURITY.md`, `BENCHMARK.md`, `GEMINI.md`, `DECISIONS.md`
- [ ] §20.3 priority-site checks on real sites: need the owner (and a model)

## WP7 Codex reviews
- [x] Round 1 (built-in and focused): 13 findings, 11 fixed, 1 partly, 1 recorded as open
- [x] Round 2 (built-in and focused): 11 findings, 8 fixed, 2 partly, 1 recorded as open. Both focused reviews said themselves they did not read every file (`REPORT.md`, section 5)
- [x] Round 1's open item (no memory cap) closed afterwards by QuickJS
- [x] Round 3 (built-in and focused) over the second, third and fourth rounds of work: 7 findings, 6 fixed, 1 partly (`REPORT.md`, section 5)
- [x] Round 3, second pass: the layout tools, scope rules, sandbox and session code read in full by Codex: 14 findings, all fixed (one further than asked, one for the stated cases only); no way out of the interpreter found

## Fourth round: names that last (`STURDY.md`)
- [x] Sturdiest selector first: words, test hooks, the lasting part of a class, a lone landmark's tag; a bare hash last and marked fragile
- [x] Other ways to find each saved part, asked once at save (`anchors` page call), kept with the edit
- [x] Re-finding on page load: any way for a look, named ways only for move, size and hide; plausible counts
- [x] A selector that now means many times more is not trusted with structure
- [x] A renamed machine-named colour variable found by what it coloured
- [x] Counts of parts found another way, lost and grown; a line in the panel
- [x] Unit tests (`tests/engine-sturdy.test.ts`), a real-browser "next build" test (`scripts/e2e/sturdy.mjs`), eight real sites rerun
- [ ] A real site release has not been waited for

## Gemini checkpoint
- [x] Models, prices and wire format checked against current documentation (2026-12-10)
- [x] Setup walkthrough and benchmark procedure written
- [ ] Live smoke test and pilot: the owner's, with their key and approval
