# Design engine: implementation report

Date: 2026-12-10 (three rounds of work the same day). Branch `edit-tools`, on top of f7a5a1d. Nothing here is committed.

**State in one paragraph.** The programmable design engine is built into the extension and the server behind a switch that is off by default. With a mock model it runs end to end in a real browser: a draft appears on the page while the session runs, one version is saved per request, Stop reverts, the page still works, and the sandbox reaches no network. In the second round the model's code was moved into a QuickJS interpreter with real memory, stack, time and step limits; the scope rules were changed so that layout and hiding are available when a request calls for them, named part or not; and a set of fourteen layout tools was built, with unit tests and real-browser tests on three fixture pages. Two Codex review rounds were run on the first round's work: 24 findings, 19 fixed, 3 partly fixed, 2 left open, of which one (no memory cap) is now closed. In a third round every tool was run on nineteen real websites with a scripted designer; that exposed seventeen general faults, all fixed (`SITES.md`). **The second and third rounds' work has not been reviewed by Codex. No real model has been called through the engine.** Whether it makes good themes for less money is not known and cannot be known from this work; that is what the Gemini key and the benchmark are for.

## 0. Second round (owner's decisions of 2026-12-10)

| Asked | Done |
|---|---|
| Add QuickJS to the sandbox for real memory and step limits; vet each dependency | Done. `src/engine/vm.ts`, `src/sandbox/designVm.ts`. Memory 64 MB (ceiling 256), stack, deadline and step limits enforced by the interpreter; a runtime of its own per run. Three packages by one author, MIT, exact versions, installed with scripts off; vetting in `DECISIONS.md`, 8. Verified in Node tests and in a real browser (a run that allocates without end is stopped at a 16 MB limit; the next run works) |
| Add other dependencies flagged as needed | None was needed, so none was added. The graphics libraries were flagged as optional pending benchmarks; that has not changed (`DECISIONS.md`, 9) |
| The AI must be able to change layout and DOM when the request calls for it, also without naming the element; not the default; not gated on Bold | Done. `src/engine/scope.ts`: structure follows the request's own words, or a look that cannot be had without it ("redesign as a magazine", "focus mode"). Names guide, they no longer fence. A plain theme at any intensity gets none. Setting `structure`: asked / open / off |
| A dedicated, fully tested set of layout tools instead of free-form edits | Done. Fourteen tools (`LAYOUT.md`). Free-form layout and hiding are now refused in styles, custom CSS and keyframes whatever the request allows |
| Each tool validated by the page checks | Done. New checks: took effect, still has a size, still in the page, the page's controls still reachable; with the existing ones (control covered, sideways scroll). High findings roll the batch back |
| Reversible through the draft and version path | Done. `reset`, `show`, batch rollback, Stop; saved once per request |
| Unit tests plus browser tests on real fixtures | 75 unit and session checks, 31 page checks in jsdom, 30 checks in a real browser on three fixture pages written for the tests (a video homepage, an article, a shop listing). No real website was used |
| Version history: one version per request; nothing per operation, run, review or fix; no separate AI history; manual editor unchanged | Already how the engine worked; kept for the layout tools and now counted in the browser test (one save per request). `DECISIONS.md`, 7b |

**What the browser tests found that unit tests had not** (all fixed, with regression tests):

1. **A bug from the first round: follow-up requests could not change or undo the engine's own work in a real browser.** Chrome's storage returns objects with their keys in another order; the engine compared saved edits with its own as text, took every one for hand-changed, and handed them all to the person. The mocked storage in the unit tests keeps key order, so only a real second turn showed it. Edits are now compared by content.
2. A part the design hid could not be shown again (it is not on the page to be listed). Hidden parts now stay named.
3. Taking layout off again was rolled back as an unexpected shift.
4. A part both laid out and hidden was reported as collapsed.

**What the owner's scope decision gives up** is written out in `DECISIONS.md`, 7, and `SECURITY.md`: without the name binding, in a request that grants hiding or layout, a model steered by text on a page can use those tools on parts the person did not mean. It cannot hide a navigation, search, field, header or the main area unasked, cannot write layout free-form, cannot leave a control unreachable without a rollback, and the reply always lists what changed in the structure.

## 0b. Third round: the tools on real websites

Asked: test all the engine's tools on real sites before paying for a model, keep fixing and adding sites until satisfied, improve the tools where needed without fitting them to one site. Full account: `SITES.md`.

- **Nineteen public sites** (Wikipedia, GitHub, YouTube search and watch, BBC News, Stack Overflow, MDN, Hacker News, eBay, Etsy, IMDb, The Guardian, npm, old Reddit, Twitch, DuckDuckGo, Substack, React docs, Craigslist), logged out, in a throwaway browser profile. Reddit and Amazon blocked the automated browser and were not tested.
- **Every tool**: styles, hover looks, artwork in seven kinds of place, a picture edited after drawing, a picture in the flow, custom CSS, all fourteen layout tools, the reading tools, the designer's screenshot, the reviewer hand-over, reset and removal.
- **Final pass on one build:** 158 layout-tool uses, 149 in effect and holding, 5 rolled back by the checks, 4 whose part had gone from the live page. Nothing left on any page after removal. No new site errors. Reading a page took 18 to 220 ms.
- **Seventeen general faults found and fixed**, each with a regression test (table in `SITES.md`). The ones that matter most: applied work that did not show was reported as fine (now two checks say what covers it and what to style); false "broken page" alarms that rolled back good work (floating bars, live pages changing by themselves, undo operations, in-flow pictures, floating parts); screenshots, and so the reviewer, refused on any site with an advert.
- **Added, at the owner's prompting: the site's own colour variables.** The scene lists the variables the page's main parts really use for background and text; setting one recolours everything that uses it. On YouTube and Wikipedia this made a page background show that element styles could not reach. It helps where sites have variables (16 of 19 listed some); BBC, Hacker News and Craigslist have none. On YouTube the variable names are themselves machine-made.
- **A decision changed:** a frame from another site no longer stops a screenshot; it is not drawn while the screenshot is taken (`DECISIONS.md`, 14). This touches privacy code two Codex rounds had looked at, and has not been reviewed since.
- **Screenshots** of every step are kept beside the reports. Looking at them is what found the "applied and not visible" problem; the numbers had all passed.

What it does not tell: anything about a real model; signed-in pages; other window widths; whether a theme survives a site's next release.

## 0c. Fourth round: designs that outlive a site's next build

Asked: ways to make machine-made names sturdy; the owner said to build the ones proposed. Full account: `STURDY.md`.

- **Sturdier names first.** The selector a group goes by is now, in order: a name a person wrote, a hook the developers left for their tests, the lasting part of a partly machine-made class, a lone landmark's tag, and only then the hash itself (still marked `fragile`).
- **Every saved part keeps other ways to be found** (up to four selectors that matched exactly the same elements, and how many there were), asked of the page once, when a request's design is saved. No cost during a session, none in the prompt.
- **On page load a part that is not found is looked for by those.** A look may use any way. A move, size or hide uses only ways that go by a name and never more elements than is plausible; one that could only be found by its place is deliberately not applied.
- **One to three parts that became many under their own selector** are no longer moved, sized or hidden (the second Codex review's open item, for the engine's own edits).
- **A renamed machine-named colour variable** is found again by what it coloured.
- **The panel says** when parts of a design no longer match the page it was made on.
- **Tests:** 36 unit checks (`tests/engine-sturdy.test.ts`); 11 in a real browser where a fixture site is served again with every hash and the variable's name changed (`scripts/e2e/sturdy.mjs`, now part of `npm run test:browser`: 67 checks in all); all 82 unit test files pass; eight real sites rerun with no regression.
- **On real sites:** fragile groups fell from 30 of 42 to 1 of 39 on BBC, 47 of 60 to 0 on Twitch, 17 to 4 on GitHub. The Guardian (33 to 32) and DuckDuckGo (49 to 37) leave little to hold on to, and most of their saved parts have no other way: a design there will still partly stop applying after a release, and now says so.
- **Not done, plainly:** a real release was not waited for (the rename is simulated, structure kept); nothing for hand-made "all like this" groups or the classic pipeline; the panel's wording is mine and unseen by the owner; none of it reviewed by Codex.

## 1. What was built

See `AUDIT.md` for the module map. In short:

- **One designer, one conversation, few turns.** `src/engine/orchestrator.ts`. The model has one main tool, `execute_design`, taking operations and/or JavaScript. One call runs a whole cycle without another model turn: sandbox, checks of every operation, the draft, shown live, measured, the page's own checks, safe fixes, and at a checkpoint the reviewer.
- **The engine's output is the editor's element edits** (`src/engine/draft.ts`): group styles with hover and focus looks, ornaments as `::before`/`::after`, backgrounds, added images, plus an optional checked stylesheet. Everything can be picked and changed in Edit Mode; a saved design needs no AI and no sandbox.
- **Scope enforced in code** (`scope.ts`, `ops.ts`, `layout.ts`, `cssPolicy.ts`): style always; decoration when a look is asked for; layout and hiding when the request calls for them, done only with the layout tools; a "don't" grants nothing.
- **Layout tools** (`layout.ts`, `LAYOUT.md`): move, reorder, resize, hide, show, arrange, item, space, pin, shift, ungroup, clip, wrap, reset.
- **The page as groups** (`src/content/scene.ts`): a few hundred tokens instead of an HTML outline; no field values, only short labels of headings and controls.
- **Sandbox** (`src/engine/kit.ts`, run by QuickJS in the existing sandbox page): geometry, colour, noise, an SVG builder, the session's pictures by id, the layout tools. Pictures never go back to the model.
- **Checks with no AI** (`src/content/quality.ts`): contrast, sideways scroll, parts that moved, controls that can no longer be reached, ornaments clipped or over controls, surfaces left in the old tone, pop-ups.
- **A cheap reviewer** (`review.ts`): one screenshot, a few lines of brief, a JSON answer checked hard. Off unless chosen and consented to.
- **Providers** (`providers/`): Anthropic (through the existing sender), Gemini (new), mock.
- **Cost** (`ledger.ts`): every request recorded with token kinds kept apart, a dated price table, a per-request budget that stops before the limit.
- **Server**: `POST /ai/gemini` with a field and model allowlist and billing.

Decisions made without asking, and where the result differs from the spec: `DECISIONS.md`.

## 2. What was kept, and what changed for people

- With the switch off, nothing changes. The classic pipeline, Edit Mode, versions, pictures, intensity, the image setting and accounts are untouched; the 71 test files that existed before still pass.
- `Design` gained one optional field, `engine` (the draft and the picture list). Old designs load as before. No migration.
- The settings panel gained one section, in development builds only.
- In the engine only: Bold does not permit layout changes by itself; Stop saves nothing; a session ends if the page is reloaded or changes address; a reply ends with a sentence listing structural changes when there were any.
- `package.json` gained two dependencies and one development dependency (QuickJS). The sandbox bundle is about 1 MB.

## 3. Security, privacy, Manifest V3

`SECURITY.md`. No manifest change, no new permission. No model-written code runs outside the interpreter in the sandboxed page. Open items: a saved selector can come to match more elements later (more important since the scope decision); the `debugger` permission of the classic pipeline remains; Google must be added to the privacy disclosures before real users; store approval is not guaranteed.

## 4. Tests run

All mocked. None of this is evidence about a real model.

| What | Command | Result |
|---|---|---|
| Typecheck, extension | `npm run typecheck` | clean |
| Typecheck, server | `cd server && npm run typecheck` | clean |
| All unit and integration tests | `npm test` | all 81 files pass (71 from before, 10 new with 495 checks) |
| Build | `npm run build` | builds |
| Real browser (Edge, built extension, mock model, local fixture) | `node scripts/e2e/engine.mjs` | all 21 checks pass |
| Real browser, layout tools, three fixture pages | `node scripts/e2e/layout.mjs` | all 35 checks pass |
| Real websites, every tool, nineteen sites | `node scripts/e2e/sites.mjs <names>` | a report, not a gate: `SITES.md` |
| Benchmark dry run | `node scripts/engine-bench.mjs dry` | `DRY RUN OK`, 12 sessions, $0.00 |

New test files: `engine-ops` (scope, operations, CSS policy, draft), `engine-kit` (the runtime inside the interpreter, and its limits), `engine-layout` and `engine-layout-page` (the layout tools), `engine-session` (the orchestrator), `engine-providers` (Gemini and Claude wire formats, reviewer, ledger, screenshot gate, server route), `engine-page` (scene, checks, draft, masking, in jsdom), `engine-background` (the real chat turn against a mocked browser), `engine-review1` and `engine-review2` (regressions for the Codex findings).

Not tested: real models; Reddit and Amazon (they block automated browsers); signed-in pages; layout at other window widths; pages a framework redraws; the chat-like, responsive and very large fixtures of spec §20.2; the server route against Google; the account (non-development) build path in a browser.

Failures present before this work: none.

## 5. Codex reviews

Tool: Codex CLI 0.162.1, model as configured (`gpt-6.1-terra`, medium effort). `codex review --uncommitted` does not accept instructions, so each round ran two reviews of the whole uncommitted change: the built-in `codex review --uncommitted`, and `codex exec -s read-only` with the round's focus from spec §22. Reports: `docs/engine/reviews/`.

### Round 1 (architecture, correctness, security)

| # | Finding | Severity | Disposition |
|---|---|---|---|
| B1 | Hand edits made during a session on engine-owned elements were overwritten at save | P2 / high | **Fixed.** `settleEdits`: an edit that differs from its value at the start was touched by hand and wins; the draft lets go of that part |
| B2 | An OpenAI model id could be sent to Anthropic when no engine model was named | P2 | **Fixed.** A plain error instead |
| F1 | Layout and hide were global yes/no; negation ignored | high | **Fixed.** Bound to the things named; a "don't" grants nothing |
| F2 | CSS variables could change layout without permission | high | **Fixed.** A variable is styling only when its value can only be a look |
| F3 | A session was bound to the site, not the page it inspected | high | **Fixed.** Bound to document id and address; ends with nothing saved |
| F4 | Screenshot masking missed frames and shadow roots | high | **Fixed**, with a stated limit: closed shadow roots; any other-site frame refuses the screenshot |
| F5 | Same as B1 | high | Fixed |
| F6 | Painted pictures outside the budget and ledger | high | **Fixed.** Reserved, recorded, at most three |
| F7 | The worst-case reservation is an estimate; missing Gemini usage read as zero | medium | **Partly fixed.** Missing usage is now "unknown" and counted at the worst case; the reservation is more generous and is described as an estimate. A provider token-count call per request was not added (it would cost a round trip each time) |
| F8 | Server settled at zero when Google's answer could not be read or had no usage | medium | **Fixed.** Charged at the worst case |
| F9 | The pseudo-element exception allowed in-flow content and sizing | medium | **Fixed.** Only out-of-flow, wordless ornaments, with decoration allowed |
| F10 | The decoration keyword test was broken for refinements | medium | **Fixed** (a corrupted regular expression), with tests |
| F11 | The sandbox has no memory cap | medium | **Fixed in the second round** (QuickJS, after the owner approved the dependency) |
| F12 | Failed and stopped requests missing from displayed totals | low | **Fixed.** Shown at the assumed worst case, marked uncertain |

Disagreements raised by Codex: decision 7 (keyword scope) was changed as asked, and then changed again by the owner's decision in the second round (names no longer fence the tools; see section 0); decision 8 (sandbox as resource isolation) is settled by QuickJS.

### Round 2

Focus: regressions from the round-1 fixes, bypasses of the new rules, leaks, stale state, cancellation, dynamic pages, providers, sanitization, economics, test gaps.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| B3 | The server's cost hold skipped any text in a field called `data` (a tool argument or result), so a hold could be far too small | P1 | **Fixed**, on the Gemini route and on the existing Claude route: only the bytes of a checked picture are counted as a picture |
| G1 | A permission for a named thing was matched against the whole selector text: `#shorts, #checkout` and `body:has(#shorts) #checkout` passed | high | **Fixed**, then made moot in the second round: custom CSS can no longer hide or move anything, whatever its selectors |
| G2 | `@keyframes` were not checked: an animation could hide or move anything | high | **Fixed.** Frames may change looks only |
| G3 | Screenshot masking stopped at its traversal limits without saying so | high | **Fixed.** Reaching a limit refuses the screenshot |
| G4 | The ornament exception could empty or move a site's own pseudo-element | high | **Fixed by removing the exception** (ornaments are made with `attach` only) |
| G5 | The page check was not made at the moment of saving; hash routes not detected | high | **Fixed.** Checked again inside the save, right before the write; a route in the fragment counts as the address. A navigation in the instant between that check and the write is still possible; the window is one storage read |
| G6 | Stop could leave a just-stored picture behind | medium | **Partly fixed.** Stop is checked before each store; one in flight can remain until the existing clean-up of unreferenced pictures runs |
| G7 | Server: a failure while handing Google's answer to the client released the hold at zero | medium | **Fixed.** The reported cost is kept |
| G8 | Building the scene could be slow on very large pages (one whole-page lookup per candidate selector) | medium | **Fixed in part.** At most 240 candidates are looked up, without copying the matches. Not measured on a large real page |
| G9 | A saved group selector can match more elements later, or on other pages | medium | **Not fixed.** Hiding needs a selector with an id, class, attribute or custom tag of its own; re-checking at apply time would change the edit layer all designs share. Recorded in `DECISIONS.md`. More important since the second round |
| G10 | Two ledger writes at once could lose one | low | **Fixed.** Writes are queued |

Disagreement raised: decision 7, that substring matching is not enforcement of a named target. Accepted and changed; it is still a filter on names, which `DECISIONS.md` now says.

**Coverage, as Codex reported it itself:** both focused reviews said they were partial. Round 2 read `scope`, `cssPolicy`, `ops`, `draft`, `orchestrator`, `ledger`, the Gemini adapter, `engineCalls`, `scene`, `engineHost`, the commit and picture paths in the background worker, the server gateway and the CSS sanitizer. It did **not** get to `quality.ts`, `drafting.ts`, the sandbox and offscreen pages, the Anthropic adapter, `review.ts`, `prompt.ts`, `kit.ts`, the settings panel, `money.ts`, the scripts or the tests. Those parts have had the built-in review (which reviews the whole diff but reports only what it finds) and my own tests, not a focused second reading. A third focused pass over just those files would close that gap.

Tests after round 2: see section 4 (regressions in `tests/engine-review2.test.ts`).

**After round 2:** everything in section 0 was unreviewed until round 3, below.

### Round 3 (2026-12-10, at the owner's request, over the second, third and fourth rounds of work)

Two runs, both read-only: the built-in review of everything uncommitted, and a focused one told to look, in this order, at the changed screenshot rule, the re-finding of saved parts, the layout tools and scope, the interpreter, and the one-version-per-request rule. Raw output: `bench-out/codex/` (not in git).

| # | Finding | Severity | What was done |
|---|---|---|---|
| H1 | A rule of the page's own can be stronger than the blanking stylesheet (more specific, also important), so typed text could stay readable in a screenshot; and a frame the page marked `data-ww-seen` itself was taken for looked-through | high | **Fixed.** Every field, every element of editable text and every frame that was not looked through is now also set on the element itself as important, which no stylesheet can overrule; what was set is read back before the screenshot, and a page on which it did not take is not photographed. The mark on looked-through frames carries a token made for that one screenshot, and a mark the page put there is removed |
| H2 | The page was looked at once, before the screenshot; a field, a shadow root or a frame appearing afterwards, or a looked-through frame going to another address, could be photographed | high | **Fixed, with a stated remainder.** After the screenshot the page is asked again (`masked`): nothing private showing, no new field unblanked, every frame either looked-through and still holding the same document or not drawn. Only then is the picture used. Remainder: something that appears and is gone again between the two looks is not seen; closing that would need watching every change on the page, which on a live page would refuse every screenshot |
| H3 | The mask takes itself off after eight seconds; a slow screenshot could be taken after that | high | **Fixed.** The second look fails when the mask with that token is no longer on, and the picture is thrown away |
| M1 | `padding` was not counted as structural, so a padding-only edit could follow its part by place after a rename | medium | **Fixed.** Everything the layout tools can write counts (`LAYOUT_PROPS_WRITTEN`) |
| M2 | A part's own selector could come to match more and still be hidden or moved: one card up to seven; a list of four or more without limit | medium | **Partly.** One to three parts: now at most 2n + 1 (one may become three). Lists of four or more are still free to grow, on purpose: feeds load more as one scrolls, and a limit would take layout off them mid-page. That remainder is stated in `STURDY.md` |
| M3 | A fault once found to be the page's own was excused for the rest of the session, also if it went away and a later batch caused it | medium | **Fixed.** The excuse lasts only while the fault does |
| B1 | (built-in review) With the engine on, attached pictures were refused or allowed by the classic model's abilities, not the engine's designer's | medium | **Fixed** in the background worker. The panel's attach button still follows the classic setting (development builds only) |

No finding on the interpreter or on the one-version-per-request path, in the parts read.

**Coverage, as Codex reported it itself:** the focused review said it did not read in full: `scene.ts`, `quality.ts`, `drafting.ts`, `anchors.ts`, `identity.ts`, `liveVars.ts`, `editLayer.ts`, `shared/edits.ts`, `draft.ts`, `layout.ts`, `scope.ts`, `ops.ts`, `cssPolicy.ts`, `kit.ts`, `orchestrator.ts`, `designVm.ts`, `sandbox/main.ts`, `build.mjs` and the docs. So its conclusions on the layout tools, the interpreter and saving rest on excerpts. **The layout tools' permission rules and the sandbox have therefore still not had a full outside read.**

Regression tests: `tests/engine-review1.test.ts` (mask: 7 new checks), `tests/engine-sturdy.test.ts` (growth, padding), `tests/engine-layout.test.ts` (the excuse).

### Round 3, second pass (same day, at the owner's request: the files the first pass read only in excerpts)

Two read-only runs, each told to read its files in full and to say which it did. Both said they read all of them: `layout.ts`, `scope.ts`, `ops.ts`, `cssPolicy.ts`, `draft.ts`, `shared/edits.ts`, `quality.ts`; and `vm.ts`, `kit.ts`, `designVm.ts`, `sandbox/main.ts`, `offscreen/main.ts`, `build.mjs`, `manifest.json`, `orchestrator.ts`. Raw output: `bench-out/codex/round4-*.txt`.

**No way out of the interpreter was found**, and no fault in the worker, the sandbox page or the CSP. Fourteen findings elsewhere:

| # | Finding | Severity | What was done |
|---|---|---|---|
| L1 | A "look" could hide or cover: `font-size: 0`, `filter: opacity(0)`, a 999px border, a page-wide shadow | high | **Fixed for what makes content disappear; the rest declined by the owner.** Refused, also in hover and focus looks, custom CSS and animation frames: text of next to no size, lines or letters pressed into each other, see-through text or parts. I first also made looks a fixed list of properties and capped borders, shadows, text size and blur; **the owner decided against both** (the worst case is cosmetic and undone in one step; refusals cost model turns and narrow the art). A very wide border or shadow is therefore allowed; one that covers a control is still found by the page checks and rolled back |
| L2 | A colour word anywhere in a variable's value made it a look (`--size: var(--red, 0px)`) | high | **Fixed, and further than asked.** The whole value must be a colour. And since ANY wrong value in a variable that feeds a width changes that width, only the colour variables the scene lists may be written at all. Setting a font through a site variable is no longer possible |
| L3 | Words about looks granted structure: "a grid pattern", "make the shadows smaller", "remove the red border" | high | **Fixed.** A piece of the request that is about a look (a border, shadow, pattern, font, text size…) grants no layout or hiding unless its words leave no doubt ("move", "resize", "layout"). Still word lists |
| L4 | `show` and `reset` ignored "don't change the layout" and "leave the sidebar alone" | high | **Fixed for exactly those cases.** Undoing the design's own layout work stays possible in any other request (owner's earlier decision: an undo is never refused) |
| L5 | Bounds were in pixels but `25rem`, `50vw`, percentages passed by a rough estimate | medium | **Fixed.** Spacing, gaps and offsets take pixels only. Sizes take pixels or a share (10 to 100) of the container or window. `em` and `rem` are not taken |
| L6 | A search field, navigation or header could be shifted, clipped or sized out of reach in a request that did not name it | medium | **Fixed.** A field: no layout tool unless named. A navigation or header: no shift, clip, resize or wrap unless named. Not done: looking at what protected parts lie inside a container that is changed; the page's checks (L10) catch a control that goes out of reach |
| L7 | Limits on decorations held per batch, not for the design | medium | **Fixed.** A batch that would take the design past the limit is refused whole |
| L8 | An edit holds 40 declarations; more were cut off silently, which could be the one a layout tool wrote | medium | **Fixed.** Such a batch is refused, with the reason |
| L9 | In a group, the first member was measured; others could collapse unnoticed | medium | **Fixed.** How many members showed is counted before and after (first forty) |
| L10 | A control that vanished was no longer in the list that is checked | medium | **Fixed.** Each control that could be reached before is asked after again: no size, not drawn or outside the page is a fault (not when it only moved down the page, nor inside a part hidden on purpose) |
| S1 | A draft could be handed back for saving though the page never showed it (a fix after the last look, or a last look that failed) | high | **Fixed.** A session ends only with a draft the page showed and checked; otherwise with the last one that was |
| S2 | Stop during the last question to the page still returned a design | high | **Fixed** |
| S3 | Code could forge the interpreter's answer and replace a picture the session already had | medium | **Fixed on the trusted side.** A new picture must take a name the session has not used. The interpreter's answer is treated as the model's word in every part, as before |
| S4 | A picture edited in a batch that was rolled back stayed edited | medium | **Fixed** |

Regression tests: `tests/engine-review3.test.ts` (30 checks), `tests/engine-layout-page.test.ts` (5 new).

**What changed for a designer model:** very little in styling: only values that make content disappear are refused (`lookValue`, `scope.ts`).

## 6. Cost instrumentation and dry run

The ledger and budget are described in `CONFIG.md`. The dry run (`bench-out/dry-run.csv`) ran 12 sessions with the mock designer, 30 mock requests, $0.00: the harness, the reviewer path and the report work. It says nothing about cost with a real model.

What can be said without a model, from the code and the earlier simulated runs:
- The first message is the scope, the scene and the request: about 1,000 to 2,500 characters of scene on the fixtures, against an outline of about 4,400 tokens on YouTube in the classic pipeline. The instructions are about 7,600 characters and the tools about 6,100 (the layout tools added about 1,900 and 1,100), the same on every request (cacheable).
- A picture costs the code that draws it, not its SVG: a 300-shape picture was 22 lines of code in the tests, and the model is never sent it back.
- A picture edit is a few dozen tokens.
- Whether a model writes that code well, and how many turns it takes, is exactly what is not known.

A caution for the benchmark: `gemini-3.8-flash` doubles in price on 2027-01-01 (to $1.50 / $7.50 per million), which puts it at 75% of Sonnet 5.5. Haiku 5.5 is cheaper per token than both Gemini models. The engine works with any of them; the comparison should include Haiku.

## 7. Running it

`CONFIG.md` (commands, flags, rollback), `LAYOUT.md` (the layout tools), `SITES.md` (the real-site runs), `GEMINI.md` (the key, billing, caps, smoke test), `BENCHMARK.md` (the pilot).

## 8. Limits, deferrals, rollout

- **Not known:** quality and cost with real models. Everything else in this list is smaller than that.
- **Open before real users:** a Codex review of the second and third rounds' work (including the changed screenshot rule); a hand test on Reddit and Amazon; themes on sites whose names are machine-made (they can partly stop applying after a site's release); saved selectors that can match more later; privacy disclosures naming Google; a decision on the `debugger` permission; whether shared themes carry element edits.
- **Smaller than the spec** (`CHECKLIST.md`, items marked `[~]`): no new runtime observer, no stored DOM diff for repairs, no perceptual screenshot hash, no streaming for Gemini, the chat-like, responsive and very large browser fixtures not built, no third-party graphics libraries, layout checked at one window width.
- **Deferred as the spec says (V2):** clicking, typing or navigating on people's pages; anything using the debugger; network-blocked testing.
- **Rollout:** keep the switch off. Owner runs the smoke test and pilot in a development build. If the numbers and the themes hold up, turn it on for the owner's own account first. Rollback at any point is unticking the switch; designs already made keep working.
