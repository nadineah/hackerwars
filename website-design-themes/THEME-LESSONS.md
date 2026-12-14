# Theme lessons (from reviewing themes live)

Problems found while reviewing themes on their real sites, and how they were fixed. Most will come back on other
themes and other sites: check each theme against this list. Fixes that belong to every theme on a site live in its kit
(`_tools/kits/*.mjs`); fixes for one look live in its collection (`_tools/collections/*.mjs`).

## Speed

- **No full-screen animated layers.** A `position:fixed; inset:0` layer that fades or moves makes Chrome redraw the whole
  window every frame. Put small decorations in a few fixed spots instead (each its own small pseudo-element).
- **No rules that match every element** (`*`, `::selection` on everything, `:where(...)` with nothing else). Every
  element has to be checked, again on every change the site makes.
- **`:has()` only with a direct child** (`div:has(> [jsname="x"])`), never a search of the whole subtree
  (`:has(.x .y)`), and never on `body` for something deep inside it unless there is no other way. Sites like Calendar
  change their page constantly, and every change re-runs those checks.
- The extension keeps themes away from video players by **marks it puts on the page in script** (`data-ww-player`,
  `data-ww-holds-player`; `src/content/media.ts`), not by checking every element against a list of players. Never
  bring back a per-rule player check in CSS. The review and screenshot tools mark players the same way
  (`_tools/extension.mjs`, `PLAYER_MARKER`).
- Measure, don't guess: with the review window open, count style recalculations over a few idle seconds, and time a
  batch of small page changes with the theme on and off (it was 4 times slower before these fixes, about 2 times after).

## The site's own effects fighting the theme

- **Hover previews steal `:hover`.** YouTube plays a hover preview in a layer laid over the thumbnail, so the video
  loses `:hover` when it starts. Hold the lit state while that layer is hovered (Cloud Nine YouTube, `ytd-video-preview`).
- **Sites paint their own hover and focus overlays** (YouTube's `yt-interaction`, Calendar's state layer `span[jsname="m9ZlFb"]`,
  Pinterest's focus outline on `[class*="inputParent"]`). They are square or differently rounded: when a theme changes
  a shape, round or hide the site's overlay to match.
- **Sites draw the selected item on an outer element too** (YouTube's guide row): clear it, or two shapes show.
- **Sites dim their own header while a search is open** (Pinterest: a deep inset shadow on `header-background`). A
  theme's `box-shadow` on that element replaces the dimming: put decorative shadows on the outer box, and draw lines
  (a rainbow edge, a 2px rule) as background layers, which the dimming then covers.
- **Sticky bars change on scroll** (Pinterest's "All" bar folds into a pill; it says so in its inline style:
  `background-color: transparent`, `opacity: 0`). Style the bar only in its open state, and switch off its cross-fade
  (`transition:none`) or both show at once.
- **Fades in the site's own colour** (Pinterest's 40px off-white fade behind scroll arrows) smear on a themed
  background: remove them.
- **`outline` paints above everything**, including a site's fades and overlays: for a border that should be covered,
  colour the element's own (often transparent) border instead.

## Layout

- **`width:100%` plus a margin makes the page wider than the window**, and the whole page shifts sideways
  (Pinterest). Use `width:auto` and `box-sizing:border-box` when adding margins.
- Elements placed with `inset:0` (Calendar's month card) can be given room by changing `top`/`left`/`right`; nothing
  overflows.
- A wash or panel behind a site column must be exactly the column's width (Calendar's side column is 256px), or the
  picture behind shows a hard edge.

## Colours and surfaces

- **A translucent card tints what is on it** with the picture behind (a purple cast on Calendar's month): cards that hold
  content are solid. Inner surfaces (time column, sticky headers) use the card's colour, not the page's.
- **One border per card**: no extra rings outside it, and no inner element with its own rounded edge inside it.
- **Shadows are light and neutral** (`0 4px 14px` at about 6% ink): coloured or heavy shadows read as a band or a fade.
- **Tooltips match the theme.** On a light pastel theme, a dark ink tooltip looks wrong: use a white bubble with ink text,
  a faint edge and a light shadow (Calendar's tooltips take `--gm3-sys-color-inverse-surface`; Google's side panel
  tooltips are `body > div[class*="suEOdc"]`).
- **A rule that clears every `body > div`** (Calendar) also clears tooltips and popups that sit on `<body>`: give those
  their colours back.
- **Never set `scrollbar-color` on the whole page.** In Chrome it switches off a site's own scrollbar styling, and
  hidden sync scrollbars appear with arrows (Calendar's week view). Set it on the scrollers you mean, or not at all.

## Pictures and decorations

- Owner's taste: soft and subtle. Small accents, not crowding; faces only where wanted; gradients gentle (when a
  hover state deepens a colour, about half as much as first tried).
- Check every drawing's details at the size it is shown (a balloon's shine crossing the heart's notch).
- A button turned into a shape (Calendar's Create as a cloud): keep the shape's own proportions, keep it inside the
  column (columns clip what pokes out), give it an edge that deepens on hover, and hide the site's hover box.

## Workflow

- A changed theme's screenshots are out of date: the review tool marks it "New screenshot needed" on Reload.
- After a kit change, rebuild every theme on that site (`node build.mjs <site>`) and check them all.
