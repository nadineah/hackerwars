# Design engine: repository audit and module map

Audit made 2026-12-10 on branch `edit-tools` (commit f7a5a1d) before any engine code was written.

## What was there

**Extension (Manifest V3, `public/manifest.json`).** Permissions: `storage`, `unlimitedStorage`, `sidePanel`, `scripting`, `offscreen`, `debugger`; host permissions `<all_urls>`. One content script on every http(s) page (`src/content/index.ts`), a service worker (`src/background/index.ts`), the side panel (`src/sidepanel`, React), an offscreen document that holds a manifest sandbox page (`src/offscreen`, `src/sandbox`). CSP for extension pages is `script-src 'self'`; the sandbox page's own CSP is `default-src 'none'; script-src 'self' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'`. Build: esbuild (`build.mjs`), target Chrome 120.

**AI path ("classic pipeline").** `generateTurn` in `src/background/index.ts`. For Claude: an agent loop (`agent.ts`, `anthropic.ts`, `agentTools.ts`) with tools `outline`, `inspect`, `screenshot`, `interact`, `design`, `check`, `behavior`, `picture`, `page_script`, `remake`, `paint_picture`, `submit_design`. The model writes a whole stylesheet plus DOM ops in `submit_design`, then checks its saved design and may submit again. Providers: `providers.ts` (Anthropic with streaming and prompt caching; OpenAI for images). With an account, requests go through our server (`server/src/core/ai.ts`), which holds the keys and bills an allowance; in a development build keys are kept on the device in the extension's own IndexedDB (`shared/secrets.ts`).

**Where the tokens went** (from the classic prompts and the earlier cost experiments): the full stylesheet written as output (and again on a redesign), SVG pictures written out by hand, the page outline (about 4.4k tokens on YouTube), screenshots for self-checks, and every tool round resending the conversation.

**Editor.** `shared/edits.ts` defines `VisualEdit`: a set of declarations for one element or for every element a selector matches (`target.all`), with hover and focus looks, pseudo-element decorations, added elements, moves, scoped rules and keyframes. `content/identity.ts` builds durable targets (several selectors plus a fingerprint) and "all like this" selectors; `content/editLayer.ts` applies edits; `content/editor.ts` is Edit Mode. Edits are validated on the way in and again on the page. Undo and versions: every chat turn's snapshot holds css, ops and edits (`shared/revisions.ts`, `background/versions.ts`).

**Reliability already there.** `content/contrast.ts` (measures and fixes unreadable text at runtime), `content/popups.ts` (themes pop-ups from `--ww-popup-*`), `content/borders.ts`, `content/checks.ts` (a text report for the AI), a mutation observer and SPA navigation handling in `content/index.ts`, and a CSS sanitizer built on a real parser (`shared/validate.ts`).

**Pictures.** `shared/svgPicture.ts` (an allowlist SVG cleaner), `shared/pictureTool.ts` (named parts and edit commands), `shared/art.ts` (pictures stored once, referenced by token), `shared/inlineSvg.ts`.

**Sandbox.** The `picture` tool's `generate` already ran model-written JavaScript in a Worker inside the manifest sandbox page, with a small drawing kit, a 4 second limit and termination.

**Server.** Firebase Functions (`server/src`): accounts, allowance, Stripe, the AI gateway for Claude and images, the Remake collection. Secrets in Google Secret Manager.

**Tests.** 71 files run by `scripts/run-tests.mjs` (esbuild bundles each, Node runs it; jsdom for DOM tests). Baseline before this work: all 71 passed, `tsc --noEmit` clean.

**Benchmarking.** `lab/` is a separate "Prompt Lab" extension with its own loop. The earlier cost experiments used simulated models. Neither records real per-request usage from the product itself.

## What was reused, and how

| Need (spec) | Reused | Added |
|---|---|---|
| Shared operations and state (§3.2, §7) | `VisualEdit`, `validateEdits`, `compileEdits`, `cleanValue`, the edit layer | `src/engine/draft.ts` compiles the engine's draft to `VisualEdit`s |
| Flattened DOM and groups (§7.1) | `isStableToken`, `isEditable`, `paintsBox`, `isShown`, `pageTone` | `src/content/scene.ts` |
| Targeted DOM read (§7.4) | the `outline`, `inspect`, `design` lookups | exposed through one `inspect` tool |
| CSS validation (§15.2) | `sanitizeCss`, `isSafeSelector` | `src/engine/cssPolicy.ts` (intent and breadth policy) |
| SVG validation (§15.1) | `cleanSvg`, `nameParts`, `applyPictureEdits`, art tokens | element and size limits in the orchestrator |
| Sandbox (§8) | the manifest sandbox page, offscreen document, Worker with hard kill | `src/engine/kit.ts` (design runtime), `src/engine/vm.ts` and `src/sandbox/designVm.ts` (QuickJS interpreter with memory, stack, time and step limits; second round) |
| Layout changes (§5, §7) | the editor's move edit and group edits | `src/engine/layout.ts` (the layout tools; second round), page checks in `src/content/quality.ts` |
| Live preview (§9.4) | the content script's sync engine | `src/content/drafting.ts` (an un-saved draft with expiry) |
| Quality checks (§10) | contrast report, pop-up theming | `src/content/quality.ts` |
| Screenshots (§12.5) | `capture` with its tab guard, the `screenshot` lookup | `src/engine/privacy.ts`, masking of typed text |
| Provider path (§14) | `sendAnthropicTurn`, the account gateway | `src/engine/providers/*`, `/ai/gemini` on the server |
| Versions and undo (§16) | `commitDesignAndConversation`, snapshots, Back/Forward | one commit per engine session |
| Cost (§17) | `shared/prices.ts`, server billing | `src/engine/ledger.ts` |

## Module map (new code)

```
src/engine/            pure, shared by the worker, the page and the tests
  types.ts             the data that crosses boundaries
  config.ts            flags and limits (hard ceilings no setting can raise)
  scope.ts             what a request may change; which CSS property needs which capability
  ops.ts               checks a batch of operations
  cssPolicy.ts         checks custom CSS
  draft.ts             the draft, compiled to VisualEdits; reconcile with hand edits
  kit.ts               the sandbox runtime (stands alone; turned into text, evaluated inside the interpreter)
  vm.ts                one run inside QuickJS, with its limits
  layout.ts            the layout tools: their vocabulary, checks, and the CSS each writes
  prompt.ts            instructions, tools, on-demand docs, the scene as text
  review.ts            the reviewer: prompt, schema, answer checking, scheduling
  ledger.ts            usage records, price table, budget
  privacy.ts           when a screenshot may be taken
  pageCalls.ts         the calls the engine makes to the page
  orchestrator.ts      one session
  providers/           types, anthropic, gemini, mock
src/content/
  scene.ts             the page's groups
  quality.ts           the checks
  drafting.ts          the un-saved preview
  engineCalls.ts       answers `ww:engine` messages
src/background/
  engineHost.ts        the orchestrator's hands in the extension
  index.ts             the flagged branch in generateTurn, providers, sandbox call
src/sidepanel/EngineSettings.tsx   development settings and the ledger
server/src/core/ai.ts  the Gemini gateway (`cleanGemini`, `gemini`)
server/src/core/money.ts  Gemini prices
```

## Risks noted at audit time

- The `debugger` permission (the classic pipeline's `page_script`) conflicts with the spec's V1 boundary. The engine does not use it; see DECISIONS.md.
- A Worker's memory cannot be capped from outside. See SECURITY.md.
- jsdom does no layout, so geometry tests state each element's box.
