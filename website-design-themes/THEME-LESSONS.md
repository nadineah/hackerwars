# Theme lessons (from reviewing themes live)

Problems found while reviewing themes on their real sites, and how they were fixed. Most will come back on other
themes and other sites: check each theme against this list. Fixes that belong to every theme on a site live in its kit
(`_tools/kits/*.mjs`); fixes for one look live in its collection (`_tools/collections/*.mjs`).

## Speed

- **Animate only `transform` and `opacity`.** Those run on the graphics card. Animating `background-position`, `filter`,
  sizes, positions or shadows repaints the element every frame, and a wide element with painted pictures in its
  layers (a shelf of paintings with steam rising) is costly to repaint.
- **Nothing animated inside or under a blurred bar** (`backdrop-filter`): Chrome has to redo the blur every frame. A
  brightness pulse on Spotify's play buttons, inside its blurred bars, kept Enchanted Night · Ultra busy about 95% of
  the time while nothing was happening; with the buttons still it is about 4%.
- Animations on `::before`/`::after` make Chrome restyle that element every frame even with `transform`/`opacity`:
  cheap for a small decoration, so keep animated decorations small and few.
- **Prefer small decorations in a few spots to full-screen animated layers.** A full-screen layer that only fades or
  moves is composited (no repaint), but it still has to be blended over the whole window every frame; one that
  animates anything else repaints the whole window (the owner asked for small placements on Calendar).
- **No rules that match every element** (`*`, `::selection` on everything, `:where(...)` with nothing else). Every
  element has to be checked, again on every change the site makes. Scoped ones (`.x *`, `article :not(a)`) cost in
  proportion to what they cover.
- **Selection colours on `:root::selection`**, never a bare `::selection`: Chrome passes selection colours down, so one
  element is enough. The bare form was the costliest rule in every kit (on Roblox it made a full restyle about 70%
  slower once the extension's player guard was added to it). (The extension does not rewrite a bare one for you: a
  site's own selection rules can win over a root rule, so check that the colour reaches text deep in the page.)
- **Look for an attribute the site sets before reaching for `:has()`.** YouTube marks watch pages on `ytd-app` (`ytd-app[is-watch-page]`); `body:has(ytd-watch-flexy[role="main"])` made every page change about ten times dearer.
- **`:has()` on many elements is the costly kind** (`article:has(img)` on every card, `div:has(.x .y)`): each is
  searched again when the page changes. On one element (`body:has(...)`) it is cheap, since Chrome re-checks only when
  what it looks for changes. Prefer `:has(> child)`.
- The extension keeps themes away from video players by **marks it puts on the page in script** (`data-ww-player`,
  `data-ww-holds-player`; `src/content/media.ts`), not by checking every element against a list of players. Never
  bring back a per-rule player check in CSS. The review and screenshot tools mark players the same way
  (`_tools/extension.mjs`, `PLAYER_MARKER`).
- Measure, don't guess: `node audit.mjs` (the static checks) and `node audit-live.mjs` (each theme on its live site:
  the time to restyle the whole page and to make small changes, theme on and off; sideways overflow; drawn
  scrollbars). Results are in `audit/`, and `AUDIT.md` keeps the record of what was found and fixed.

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
- **Spotify's tooltips use the context-menu frame** (`#context-menu[data-placement]` in `[data-tippy-root]`) and are placed while still empty: a border on that frame made them measure 2px wide, so every tooltip sat half its width to the right. Draw menu edges as an inset box-shadow, never a border.
- **Never set `scrollbar-color` on the whole page.** In Chrome it switches off a site's own scrollbar styling, and
  hidden sync scrollbars appear with arrows (Calendar's week view). Set it on the scrollers you mean, or not at all.

## Pictures and decorations

- Owner's taste: soft and subtle. Small accents, not crowding; faces only where wanted; gradients gentle (when a
  hover state deepens a colour, about half as much as first tried).
- Check every drawing's details at the size it is shown (a balloon's shine crossing the heart's notch).
- A button turned into a shape (Calendar's Create as a cloud): keep the shape's own proportions, keep it inside the
  column (columns clip what pokes out), give it an edge that deepens on hover, and hide the site's hover box.
- **Sparkle on hover = pixie dust** (Storybook Sunrise · Subtle Spotify, many rounds): few pieces (about 4 tiny stars of 2-4px and 4 specks), scattered unevenly around the TOP of the thing pointed at (along the curve for a round picture, along the top edge for a square one), at varied distances; never an even ring or arc. Split them into 3-4 layers that each fade in and out at their own moment (opacity only: no size change, no drift), all gone within about 0.65s. Once per hover; nothing stays or keeps twinkling.

## Workflow

- A changed theme's screenshots are out of date: the review tool marks it "New screenshot needed" on Reload.
- After a kit change, rebuild every theme on that site (`node build.mjs <site>`) and check them all.
