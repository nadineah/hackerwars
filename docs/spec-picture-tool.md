# The picture tool

> **Changed on 2026-12-24 (owner's decisions):** every change to an SVG picture is made by the **illustrator**, in the
> chat and in Edit Mode. The designer says what to change in words (`change`); the illustrator is sent the picture as
> it is now and what it was drawn as, and answers with the edit commands below (or the whole picture, when most of it
> changes). Neither AI is shown the commands any more (`src/background/illustrator.ts`). A change counts as one of a
> turn's six pictures. `keep: true` keeps the old picture too (a lit or hover version with the same shape).
>
> **Motion in a picture is the illustrator's too**, written as SVG animation elements (they work as a background
> image and inline; a picture's own style sheet does not survive inline):
> 1. the whole picture, from the design's CSS (a fade, a lit version faded in, a sweep clipped with `mask-image`);
> 2. motion inside the picture that always runs;
> 3. a part that answers the mouse (`begin="balloon.mouseover"`), which only works where the picture is placed
>    inline. Inline, a part's id has letters, digits and underscores only: the browser reads a hyphen in an
>    animation's `begin` as the start of a time offset, and the animation never began.
>
> What follows describes the commands and the map as the code still has them.

The chat's AI draws a picture once, and changes it with short commands on its named parts instead of writing the
whole picture again. Fixing a part costs a small fraction of redrawing it, so the AI can afford to look and fix more.

## How it works

- `picture` with `draw` (a complete SVG with a viewBox) and `about` (what it shows): the picture is cleaned
  (`shared/svgPicture.ts`), every top-level part gets a name (its own id, or what it is and its place: `path-3`), and it
  is stored like any picture. The AI gets a token to use as `url("…")` in CSS, and the picture's **map**: each part,
  where it is (in the picture's units) and its colours.
- `picture` with `of` (a token) and `look`: `true` gives the map again; a part's name gives that part's own SVG, to
  rewrite it.
- `picture` with `of` and `edits`, a list of commands, done in order:
  - `replace` a part with new SVG (it keeps its name)
  - `add` new SVG (on top, `into` a part, or `before` one)
  - `remove` a part
  - `recolor` a colour, everywhere or inside one part; `to` may be a CSS `linear-gradient(…)` or
    `radial-gradient(…)`, which becomes the picture's own gradient
  - `move` a part (by how much), `scale` it or `flip` it about its middle
  - `order` a part: front, back, forward, backward

  Each command that cannot be done is said with what to use instead (an unknown part names the parts there are; an
  unused colour names the colours there are); the rest are done. The result is a **new** picture with a new token, so
  the design's history keeps the old one; the AI puts the new token in place of the old with a `submit_design` edit.

## Where the work happens

The SVG work needs a DOM: the background asks the page's content script (`content/picture.ts`, in its isolated world),
which uses the engine in `shared/pictureTool.ts`. Every result is cleaned again before it is stored. Stored pictures go
through `storeArt` like any other, and count as the AI's for Remake (`collectible`).

## Instructions to the AI

Draw any picture larger than a small icon with the tool, not inside the CSS; name its parts; repeat a shape with
`<symbol>` and `<use>`; fix it with edits instead of drawing it again.

## Three ways to draw

1. **The drawing vocabulary** (`shared/drawingKit.ts`): tags the AI may write in `draw`, `add` and `replace`, worked
   out into plain SVG before cleaning: `ww-scatter` (copies of a `<symbol>`, each a little different in place, size,
   turn, colour, flip and opacity), `ww-hills`, `ww-ridge` (with optional snow), `ww-grass`, `ww-dots`. The same tag and
   seed always give the same picture; at most 4,000 shapes a picture. Nothing runs.
2. **The sandboxed generator** (`generate`): the AI writes a function body that gets `kit` (the homepage's own drawing
   helpers) and returns an SVG string. It runs in a Worker inside the extension's sandbox page (`src/sandbox`), held by
   an offscreen document (`src/offscreen`). The sandbox's policy allows no network, images, styles, frames or forms,
   and it has no extension APIs; a script is stopped after 4 seconds; a picture may be at most 1.5 million characters.
   Only the SVG comes back, and it goes through the same cleaning and naming as a drawn picture.
> **Removed on 2026-12-24 (owner's decision):** page scripts and live drawing (item 3 and the next section) are no
> longer in the extension: the tool, its Settings switch and the `debugger` permission are gone. The same day the
> chat's AI stopped being shown the picture tool's `describe`, `draw` and `generate`: it gets a new picture by naming
> it in a `<picture>` line, and uses the tool only to look at and change an existing SVG. The tool's code still
> understands all of them (a named picture is made through `describe`; Edit Mode's AI is shown `describe`).

3. **Page scripts** (`page_script`), only when the person switches them on in Settings (off by default): the AI's
   JavaScript runs in the page through `chrome.debugger` (`Runtime.evaluate`), so Chrome shows that Web Whimsy is
   debugging the tab. It can measure the page and paint a canvas. At most 10 seconds (a timeout is reported as such:
   the browser itself says only "Internal error"). Only a picture it returns is kept: `{svg}` (then editable with the
   picture tool) or `{png}` (png, or webp or jpeg with `w` and `h`); anything else is read back as text, at most 4,000
   characters. Never in private windows, only on web pages.

## Live drawing, from start to finish

- **Steps.** The AI draws a scene in several page-script calls (up to 60 seconds each, as many as it needs), each adding
  parts to an SVG in an element marked `data-ww-live`, fading them in. The debugger stays attached between steps, and
  lets go when the drawing is kept, after 90 seconds without a script, or when the person cancels Chrome's bar.
- **Kept.** The last step returns `{svg, done: true}`: the SVG is cleaned, its parts named and stored; the live copy is
  marked with the picture's token (`data-ww-kept`) and **stays on the page**.
- **Shown.** The AI shows it with an insert op (`svg`: the token; real SVG in the page, parts as `data-part` for CSS
  animation) or as `url(token)` in CSS. Once the design that shows it is saved and applied, the content script fades the
  live copy out (`ww:liveDone`), so there is never a gap; at the end of the turn any live copy left fades too, and the
  debugger lets go.
- **Changed.** When the picture tool edits a picture that is in the saved design, the new one replaces it there
  (a new version of the design) and the page shows it; otherwise the AI is told to use it itself.
- **Trusted Types.** Some sites (YouTube, Google) forbid `innerHTML` and `DOMParser` in the page: the AI builds drawings
  with `createElementNS`. The extension's own inline SVG is parsed in its content script, where this does not apply.

## The page's own checks

The readability fixes (text and icons), the pop-up theming (`--ww-popup-*`), the background picture check and an
overflow check run on their own after every apply, with no AI. Their findings (`content/checks.ts`) are added to every
save's answer, and the AI can ask again with the `check` tool (after scrolling to new content, after a page script,
before finishing): numbers and short lines instead of a screenshot. Checks never start an AI turn by themselves.

## Cost while it works

The progress line shows the tokens so far and, for models with a known price (`shared/prices.ts`), about what they
cost: input, cache reads (a tenth), cache writes (1.25 times) and output, priced as the API bills.

## Later

- Library pictures placed by reference with changes (Remake), so a library scene is never written out by the AI.
- Showing the commands on the page as they happen.
- Shape generators (hills, ridges) for cheaper first drawings.
