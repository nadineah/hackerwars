# Design engine: security, privacy, Manifest V3

## The boundary

```
model  ->  code or operations (untrusted)
            |
        sandbox page -> Worker -> QuickJS interpreter (WebAssembly): the language only, capped memory, stack,
        time and steps  ->  pictures (SVG text) + a batch (JSON), as one string   [still untrusted]
            |
        service worker: checkBatch (styles, pictures, the layout tools), checkCss, limits, SVG cleaning (via the
        page's isolated world), budget
            |
        the draft -> compiled to element edits (validateEdits)
            |
        content script: validates edits again, sanitizes CSS again, applies them with the editor's own code
```

- **No model-written code ever runs against a page.** The engine has no tool that does. (The classic pipeline's `page_script` is a separate, existing feature behind its own switch; the engine does not offer it.)
- **What reaches the page is data with a fixed shape**: declarations per target, and a stylesheet. Both go through the existing parser-based sanitizer, which only lets embedded images, stored-picture tokens and Google Fonts load.
- **Nothing a model wrote is saved as code.** A saved design holds edits, CSS, and the engine's small state (the draft and the list of pictures). Loading it needs no model and no sandbox.

## Sandbox (`src/engine/kit.ts`, `src/engine/vm.ts`, `src/sandbox/designVm.ts`, `src/sandbox/main.ts`)

Three layers, each inside the one before:

1. **The manifest's sandboxed page** (unique opaque origin; no `chrome.*`). Its CSP: `default-src 'none'; connect-src 'none'; img-src 'none'; …; script-src 'self' 'unsafe-eval' blob:`. No fetch, XHR, WebSocket or import can leave it. (`'unsafe-eval'` is what lets the page compile the interpreter's WebAssembly, and what the classic pipeline's picture generator already needed.)
2. **A Worker** in that page, started from text (the page may load nothing by address). It holds the interpreter. It is ended and made again if a run does not answer in time, or if the interpreter reports it must not be used again.
3. **QuickJS, an interpreter compiled to WebAssembly.** The model's code runs only here, never as the browser's own JavaScript. Inside it there is the JavaScript language and nothing else: no `fetch`, timers, `postMessage`, `navigator`, `document`, `chrome`, `WebAssembly` or `process` exist to be reached, by any route. Its whole heap lives inside the WebAssembly memory.

Limits, all enforced from outside the model's code:

| Limit | Default | Ceiling | How |
|---|---|---|---|
| Memory | 64 MB | 256 MB | The interpreter counts every allocation; past the limit the run fails with "out of memory" |
| Stack | 512 KB | 1 MB | Endless recursion ends with an error |
| Time | 4 s | 8 s | The interpreter asks every few thousand steps whether to go on; past the deadline it stops, also inside a `try` |
| Steps | 1,000,000 checks | 4,000,000 | The same question, counted: independent of the machine's speed |
| Last resort | time + 1.5 s | | The Worker is terminated |
| Code, result, pictures, operations | as in `CONFIG.md` | | Checked before and after the run |

Each run gets an interpreter runtime and context of its own, thrown away afterwards: nothing one run left behind (a changed prototype, a global) reaches the next. Only text crosses the boundary: the job goes in as one JSON string, the result comes out as one, and is parsed and checked outside.

Verified by `tests/engine-kit.test.ts` (the same wrapper, in Node) and in a real browser by `scripts/e2e/engine.mjs` and `scripts/e2e/layout.mjs`: nothing but the language is reachable (also through `Function('return this')()`); a request to a local server never arrives; an endless loop is stopped at its deadline, also one that catches its own stopping; code that allocates without end is stopped at the memory limit (16 MB in the browser test) and the next run works; the settings' limits reach the interpreter.

**What is trusted:** the interpreter and its WebAssembly build (`quickjs-emscripten` 0.32.0, pinned; `DECISIONS.md`, 8). A flaw in it would leave an attacker inside the Worker, inside the sandboxed page, with no network and no extension API. Memory use *inside* the limit is not a concern of this design; the WebAssembly memory itself can grow to the limit plus the interpreter's own overhead.

## Checks on what comes out

| Data | Check |
|---|---|
| Batch | `checkBatch`: shape, size, known targets, known pictures, looks only in styles, limits, stable error codes |
| Layout operations | `checkLayout`: a closed set of tools; every value built by the tool from checked numbers and keywords; what the request allows; what the part is; limits (`LAYOUT.md`) |
| Style values | `cleanValue` (the editor's own): parser-based, no outside URLs |
| Custom CSS | `sanitizeCss`, then `checkCss`: looks only (no layout, hiding or click-through on the site's parts, whatever the request allows), nothing risky on broad selectors, no styling of Web Whimsy's own parts, focus outlines kept |
| SVG | `cleanSvg` allowlist (no script, handlers, `foreignObject`, outside references), parts named, then element and size limits |
| Edits | `validateEdits` in the worker and again on the page |

## Scope and prompt injection

- What a request may do (style, decorate, add, layout tools, hide, custom CSS) is computed from the person's own words and settings in `src/engine/scope.ts` and enforced in `checkBatch`, `checkLayout` and `checkCss`. Nothing the page, a tool result or the reviewer says is an input to it.
- **Structure, since the owner's decision of 2026-12-10:** the layout tools and hiding are granted when the request calls for them (its own words, or a look that cannot be had without them), and are no longer limited to parts whose name matches what the request named. A "don't" grants nothing; what the person said to leave alone is left alone. **What that means for injected text:** in a request that grants hiding or layout, a model steered by text on the page can use those tools on parts the person did not mean. It cannot: hide the page or its main area; hide a navigation, search, field or header the person did not name; write any layout or hiding as free-form CSS; set `pointer-events`, `z-index`, `content` or the like at all; leave a control unreachable or the page scrolling sideways without the batch being rolled back; or do it unseen (the reply lists the structural changes; one step back undoes the request). In a request that grants no structure, which is every plain theme at any intensity, it can do none of it.
- A site's own CSS variable is written only when the scene lists it as one of the page's colour variables, and only with a value that is a colour as a whole (DECISIONS.md, 15). Styling is otherwise not restricted (owner's decision, DECISIONS.md, 21): only values that make content disappear are refused. A style can therefore cover or crowd content that is not a control (a very wide border, a page-wide shadow) without a check finding it; the person sees it and goes back one step.
- Custom CSS holds looks only. There is no selector that makes a layout or hiding declaration acceptable there (the second Codex review found selector lists and `:has()` slipping past a name check; there is no such check to slip past any more).
- A `::before`/`::after` rule in custom CSS is checked like any rule for the site's own parts: its look may change, not its content, place, size or clicks. Ornaments are placed with `attach`, whose CSS the engine writes itself.
- An animation's frames (`@keyframes`) may change looks only: no size, place, transform or visibility, since frames apply to whatever names the animation.
- A session is bound to the document and address it first read. Every call carries that binding; a reloaded or navigated page answers "gone", drops the draft, and the session ends with nothing saved.
- Page text reaches the model only as short labels of headings and controls (24 characters), never field values, never running text. Tags the engine uses to frame its messages are neutralised in anything that came from outside.
- The reviewer's answer is parsed as JSON against a fixed shape; regions are clamped, text is cut short, and an issue whose words look like an instruction or contain an address is dropped. It is passed to the designer labelled as advice.

## Screenshots and consent (`src/engine/privacy.ts`, `src/content/engineCalls.ts`)

A screenshot is taken only when all of these hold; otherwise there is none and the session carries on with the page's own checks:

- for the reviewer: the person ticked the consent box in the engine's settings;
- the tab is the session's tab, still on the session's site, in front, not in a private window (checked before and after the capture; the existing capture code also refuses if the active tab changed);
- the address is not a sign-in, account, mail, message or payment page;
- no password, card or one-time-code field is showing (really showing: one kept in a form that is not on screen is not in the picture), in the document, any open shadow root, or a frame from the same site; and the page could be looked through completely (past 60,000 elements, 3,000 shadow roots, or frames nested more than two deep, nothing is photographed);
- the page is still the document, at the address (path, query, and a route in the fragment), the session began on.

Before any capture, what is typed into fields and editable text is blanked for the moment of the capture, in the document, every open shadow root and same-site frames. **Frames from another site are not drawn at all during the capture** (their content cannot be looked into or blanked): one rule hides every frame that was not looked through, so a frame that arrives a moment later is hidden as well; embedded objects likewise. (Until the third round such a frame meant no screenshot; that switched the reviewer off on every page with an advert. The change has not had a Codex review.) A closed shadow root cannot be looked into: a field a site hides in one is neither detected nor blanked. Screenshots are held in memory for the request and never written to storage, the ledger or a log. **Blanking fields does not remove names, photos or messages shown as ordinary page content**: that is why those page types are skipped outright, and why the reviewer needs explicit consent.

Since the third Codex review the blanking does not rest on a stylesheet alone (a page's own rule can be stronger): each field, each element inside editable text (the whole editable part when it holds more than 400 elements) and each frame that was not looked through is set on the element itself, and put back afterwards. What was set is read back before the capture, and the whole page is looked at a second time after it; the picture is used only when both looks found everything blank and the mask was still on. A page with more than 4,000 such elements is not photographed. What this cannot see: something that shows and is gone again between the two looks, and anything inside a closed shadow root.

The designer's own `look` tool sends a screenshot to the designer's provider under the same gate (minus the reviewer consent), as the classic pipeline's screenshot tool already does.

## Provider data use

- Anthropic: unchanged from the classic pipeline.
- Gemini: page descriptions (group lists), the person's request and, when used, screenshots are sent to Google. On the **free tier Google uses content to improve its products and humans may review it**; on the paid tier it does not (docs/engine/GEMINI.md). Real users' data must only ever go through the paid tier. The privacy policy and store disclosure must name Google as a processor before the engine is on for real users.

## Manifest and permissions

**No change to the manifest.** No permission was added. The engine uses what was already there: `storage`, `offscreen` (the sandbox frame), `scripting` and host access (the content script), `tabs.captureVisibleTab` through host permission. It does not use `debugger`.

Manifest V3 position: the code that changes pages is packaged with the extension. The model supplies data (declarations, a stylesheet, SVG) and, in the sandboxed page only, computation that produces such data. Chrome's policy allows evaluated code in sandboxed pages; the sandbox has no access to pages or extension APIs. This is the conservative reading; store review is not guaranteed by it.

## Known limits

- A selector or a colour variable whose name looks machine-made works now and may stop matching after the site's next release; it is marked `fragile` for the designer, not refused. Since the fourth round a saved part keeps other ways to be found (`STURDY.md`). What that adds to the surface: selectors built by the extension's own code from the page's attributes and class names (never from a model), kept with the edit and passed through the same selector check as every stored selector; a page that changes its markup can make a kept way find different elements, which is why an edit that moves, sizes or hides only uses ways that go by a name, with a bound on how many elements, and why a renamed variable is only set when exactly one candidate does the same job. Nothing new leaves the machine.
- Kinds of groups are guesses; a wrong guess can let a style land on something it should not (the checks then catch contrast and layout effects, not intent).
- The checks look at the state the page is in. Menus not open and pages not visited are reported as not looked at.
- Scope rules are keyword-based (DECISIONS.md, 7).
- A saved selector can come to match more elements later or on other pages; for a hide or a layout edit that means parts nobody looked at. Narrowed for the engine's own edits: one to three parts that became many are no longer moved, sized or hidden (DECISIONS.md, 20). Longer lists and hand-made edits are not covered.
- Layout is checked at the window's current width only.
- Screenshot deduplication is by file fingerprint, so an animated page is seen as new each time; the review allowance still bounds the cost.
