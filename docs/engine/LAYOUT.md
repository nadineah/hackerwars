# Design engine: the layout tools

The layout tools are the only way the engine moves, sizes, reorders, hides or regroups the site's own parts. They exist because the owner decided (2026-12-10) that the AI must be able to change layout when a request calls for it, also when the request does not name the exact element, and that it should do so with a dedicated, tested set of tools instead of free-form edits.

Code: `src/engine/layout.ts` (the tools and their checks), `src/engine/scope.ts` (when they are allowed), `src/engine/draft.ts` (how they are kept and compiled), `src/content/quality.ts` (the page's checks), `src/content/scene.ts` (what the designer is told about containers).

## When they are allowed

Styling and decoration come first and are always the default. The layout tools are allowed when the request calls for them:

| The request | Layout tools | Hide |
|---|---|---|
| A look that styling can give ("enchanted forest", "minimalist dark theme"), at any intensity | no | no |
| Its own words for structure ("move the sidebar", "two columns", "make the player bigger") | yes | no |
| Its own words for removing ("hide Shorts", "remove the banner") | no | yes |
| A look that cannot be had without restructuring ("redesign as a magazine", "focus mode", "reading mode") | yes | focus and reading modes: yes |
| "Declutter", "simplify" | no | yes |
| A recolour ("make it pink"), "only the colours" | no | no |
| What was said not to be done ("don't move anything", "keep the layout") | no | no |

- **Intensity grants nothing.** Bold is not a gate, in either direction.
- **What the request names is a guide, not a fence.** "Hide Shorts" lets the designer hide a part the page calls `reel-shelf`. The names are passed to the designer in the scope line. This replaces the earlier rule that a part had to match the name; see `DECISIONS.md`, 7.
- **What the person said to leave alone is left alone.** "…but don't touch the sidebar" blocks every tool on parts called sidebar, whatever else is allowed.
- **Parts a page may not work without need to be named.** A navigation, a search, a field or a header is hidden only when the person's own words ask for exactly that; a navigation or search is moved only then. A field is not touched by any layout tool unless named; a navigation or header is not shifted, clipped, resized or wrapped unless named. The page and its main area are never hidden.
- **A request about a look asks for no structure.** "A grid pattern", "smaller shadows", "remove the red border", "bigger text" are styling.
- **Undo stays possible**, in any request, except when the person said the layout is to stay as it is or to leave that part alone.
- **When the tools are not allowed and the designer tries one,** the refusal tells it to do what styling can and to say so in its reply. The person can then ask in so many words ("go ahead and change the layout").
- **Owner setting** `structure` (Settings, Design engine): `asked` (the default, the table above), `open` (every request that is more than a recolour may use the tools at the designer's judgement; meant for benchmarks), `off` (never).

Free-form layout is refused everywhere, whatever the request allows: a size, position, display, margin, transform, overflow or visibility in a style operation or in custom CSS is left out with a pointer to the tools. Custom CSS and `@keyframes` hold looks only.

## The tools

All are operations in the batch's `layout` list (`{do, target, …}`), or `draft.move(...)`, `draft.resize(...)` and so on in code. Targets are groups of the scene.

| Tool | What it does | What it writes |
|---|---|---|
| `hide` / `show` | Takes a group off the page; brings back what this design hid | `display: none` on the group |
| `move` | Places ONE element before/after ONE other, or first/last inside it | The editor's own move edit: the same DOM node is moved, and put back when the edit goes |
| `reorder` | Order among siblings: first, last, or a number | `order` (the container must be a row, column or grid) |
| `resize` | width, height, min and max of each | those six properties; lengths from 24px or from 10% (px, %, vw, vh; not em or rem), or auto / fit-content / min-content / max-content |
| `arrange` | How a container lays out its parts: row, column, grid, stack | `display`, `flex-direction`, `flex-wrap`, `grid-template-columns`, `gap`, `align-items`, `justify-content` |
| `item` | How a part sits in a row or grid: grow, shrink, basis, span, rowSpan, align, justify | `flex-*`, `grid-column`, `grid-row`, `align-self`, `justify-self` |
| `space` | margin, padding, gap (pixels only) | those three |
| `pin` | Keeps a part at the top or bottom while the page scrolls, or lets a pinned one scroll | `position: sticky` and the edge; or `position: static` |
| `shift` | Draws a part elsewhere, turned or scaled; its room stays | `translate`, `rotate`, `scale` |
| `ungroup` | A plain wrapper stops being a box; its parts join the layout around it | `display: contents` |
| `clip` | overflow: visible, hidden, auto, scroll (optionally one axis) | `overflow`, `overflow-x`, `overflow-y` |
| `wrap` | Text wrapping: wrap, nowrap, balance, clamp to n lines | `white-space`, `text-wrap`, the line-clamp set |
| `reset` | Takes all of this design's layout work off a group (also its move and its hide) | removes them |

Regrouping is done with these: `ungroup` a wrapper, `arrange` the container around it, `move` single parts into another container.

Every value is built by the tool from numbers and words it checked (a length within bounds, a keyword from a short list, a whole number). Nothing a model wrote is passed through as CSS. The full list of properties the tools can write is `LAYOUT_PROPS_WRITTEN`; the draft keeps nothing else as layout.

## Why a move moves the real element

The editor already had a move: the element itself is placed elsewhere, so the site's scripts, listeners and state keep working with it; where it came from is remembered, and removing the edit puts it back. If a site keeps putting the element back (a framework redrawing that part), the editor gives the move up for that page view instead of fighting. The engine reuses exactly this. It did not add a second way to change the DOM, and it never creates, clones or deletes the site's elements. A move is limited to one element and one place, and to a few per design (`maxMoves`, default 8), because on framework-driven pages a moved node is the riskiest kind of change; `reorder` and `arrange` do most of the same work with CSS alone and are preferred in the designer's instructions.

## How each use is checked

1. **Before anything is shown** (`checkLayout`): shape, values, what the request allows, what the part is (never the page; one element for a move; nothing moved into a field, text or picture; no order where an order means nothing; a wrapper for `ungroup`; a group with a selector of its own for `hide`), and the limits.
2. **On the page, after it is shown** (`runQuality`, in real layout):
   - `layout-failed`: a hide that did not take; a move that was not made; a size that was asked for and not given (with both numbers).
   - `collapsed`: the part has no size now; or none of the window's controls can be reached any more (high), or under 40% of them (medium: a focus mode may mean it).
   - `offscreen`: the part now lies outside the page.
   - and the checks that already existed: a control that can no longer be reached (`obstruction`), a page that scrolls sideways (`overflow`), contrast, ornaments.
3. **Rollback:** a new high finding of `obstruction`, `overflow`, `collapsed` or `offscreen` puts the whole batch back; the designer is told which check found it. Not held against a batch (all learned on real sites, `SITES.md`): a fault that is still there with the batch taken off (the page changed by itself); a link shifted under the site's own floating bar; a part that never showed; anything, for a batch that only undoes (show, reset). Parts that merely moved are notes when the design changes structure on purpose (and faults when it does not).
4. **Said plainly:** only the window's current width is checked; the report lists "other window widths" as not looked at. The reply to the person ends with what changed in the structure ("Layout changes: I hid the card, moved the sidebar. Going back one version undoes them."), whatever the model wrote.

## Versions and undo

A request is one transaction. While the session runs, the layout work lives in the draft in the worker's memory and is shown as an un-saved preview; each batch's rollback point is simply the draft before it. No theme version, no editor undo entry and nothing in storage is created per operation, per run, per reviewer correction or per automatic fix. When the session finishes, the draft is compiled and saved once through the existing version path, so one step back in the chat undoes the whole request. Stop, a failure or a page that went away saves nothing. There is no separate AI history. Edit Mode's own versioning and undo are unchanged; a layout edit made by the engine is an ordinary edit there (a move shows as moved, a hidden group as hidden) and a change made by hand always wins over the engine's.

## Tests

| What | Where | Checks |
|---|---|---|
| Every tool's declarations and limits, permissions, the draft, compiling, reset and show, sessions (applied, refused, rolled back, saved once) | `tests/engine-layout.test.ts` | 79 |
| Scene facts, the editor's edit layer making and unmaking moves, the draft shown and ended, each page check, the faults real sites showed | `tests/engine-layout-page.test.ts` (jsdom) | 50 |
| Real browser, three fixture pages (video homepage, article, shop), whole chat turns through the real sandbox, checks, preview and save | `scripts/e2e/layout.mjs` | 35 |
| Nineteen real websites, every tool, with screenshots (a report, not a gate) | `scripts/e2e/sites.mjs`, `SITES.md` | 158 layout-tool uses |
| A site's next build (every hash renamed): what still applies and what is held back | `tests/engine-sturdy.test.ts`, `scripts/e2e/sturdy.mjs`, `STURDY.md` | 35 + 11 |

The fixtures are pages written for the tests, served locally. The real-site runs used public pages, logged out. No real model was used anywhere.

## Known limits

- **Kinds are guesses.** A group the scene calls a card may be something else; the name-only rule for navigation, search and fields depends on that guess.
- **One width.** A layout that works at the window's width may not at another. Nothing is checked at other widths.
- **Framework pages.** A site that redraws a part can undo a move (the check reports it) or clear inline state; CSS-only tools are not affected.
- **A saved selector can match more later.** Narrowed in the fourth round (`STURDY.md`): a part that was one to three elements and now matches many times more is no longer moved, sized or hidden, and is reported. A list that was longer may still grow (feeds do), and edits made by hand are not covered.
- **A hide or layout change does not follow a part that can only be found by its place.** After a site renames a machine-made class, such an edit is not applied (on purpose); the panel says a part no longer matches.
- **Keyword rules.** Whether a request "calls for" layout is decided by word lists. They will miss phrasings and catch some they should not. `structure: open` exists to measure what a designer does without them.
