# Theme audit (running record)

What the library's themes were checked for, what was found and what was done. Newest first. The checks come from
reviewing themes live with the owner (`THEME-LESSONS.md`); the tools are `_tools/audit.mjs` (static, on each theme's
CSS as the extension applies it), `_tools/audit-live.mjs` (each theme on its live site, theme off then on) and
`_tools/audit-rules.mjs` (one theme: which rules and animations cost the time). Raw results are in `audit/`.

## 2026-12-14 (overnight): the 44 library themes

**Scope:** the themes in `library.json` (the 16 homepage themes, Deep Focus, two accessible themes, Cloud Nine,
Sweetheart Post, four others and eleven colour-only themes). The other 75 themes are retired (kept, not audited).

### Speed: what was found and fixed

_Final numbers: see "Results" below._

1. **The extension's player guard.** Every rule of every theme carried a check against 19 player selectors on the
   element and all its ancestors, and on rules that could hide something, a `:has()` search of the whole subtree.
   Replaced by marks the extension sets in script (`data-ww-player`, `data-ww-holds-player`); the CSS only tests the
   attributes. On Google Calendar, 40 small page changes took 5.4 s with Cloud Nine on before, 2.7 s after (1.35 s with
   no theme). Reviewed twice with Codex (moves, removals, attribute-made players, hidden tabs, colour pins).
2. **`::selection` in every kit.** A bare `::selection` matches every element; with the player guard on it, it was the
   costliest rule of every theme (Roblox: a full restyle of the page 3.4 times as slow with Hearthside Christmas, about
   half of it this one rule). Every kit now uses `:root::selection` (selection colours are passed down in Chrome, checked
   on a deep element). Hearthside Christmas · Bold, Roblox: 56 ms → 25 ms for a full restyle (17 ms with no theme).
3. **Enchanted Night · Ultra, Spotify: a brightness pulse on the play buttons**, inside Spotify's blurred bars, kept the
   page busy about 95% of the time while idle (2.8 s of styling in 3 s). The buttons are now a little brighter and still:
   about 4%.
4. **Painted shelves (Maple Hollow, Sweetheart Post, Sunday in Bloom … on YouTube):** the steam was a moving background
   layer of the whole shelf, so the shelf of paintings was repainted every frame. The steam is now its own small
   element, rising and fading by transform and opacity. (A bug in the first version of this change hid the shelves; it
   was caught on screenshots and fixed.)
5. **Cloud Nine · Subtle, YouTube:** the hover hold used `body:has(ytd-video-preview:hover)`; now
   `ytd-app:has(> #video-preview:hover)` (a direct child: re-checked only when it changes). The hold was re-tested.
6. **Calendar kit:** no page-wide `scrollbar-color` (it made Calendar's hidden sideways scrollbars show), no bare
   `::selection`.

### Speed: looked at and kept

- **Full-screen animated layers** in Enchanted Night · Bold and Cloud Nine · Ultra (Roblox): they move or fade by
  transform and opacity only, so they are composited, not repainted.
- **`:has()` in the Twitch kit and in Deep Focus** (hiding ads and Shorts on YouTube): on single elements or needed for
  what the theme does; their cost shows in the live numbers and is small.
- **The calm layer of Clear View and Easy Read** stops every animation with `*` rules: that is the feature.
- **Page-wide `scrollbar-color`** in the other kits: the live audit found no scrollbar that appears because of it.
- **Moving decorations** (Bold and Ultra themes): once anything moves, Chrome draws frames continuously, and on a heavy
  page each frame costs a few ms whatever moves. On Roblox the page's idle work went from about 250 ms to 450-650 ms
  per 3 s with one decoration or all five; on Twitch from about 20 ms to about 260-290 ms. Measured per decoration it is
  mostly noise (live streams, loading tiles), so nothing was cut for this; motion is what those intensities are for.
  The one animation that repainted (the teacup steam on Twitch, a background layer) now changes in 14 steps per rise.

### Lessons from the review, checked across the library

- **Pinterest** (4 library themes): Pinterest's own blue focus outline drew a second ring outside the theme's search
  ring: removed in the kit. Header dimming behind the open search: the kit's shadow and edge line no longer block it
  (fixed during the review). The fade behind a row's scroll arrows is plain page colour, a smear on a picture
  background: removed in the kit for themes with one.
- **Google Calendar** (3 library themes): one border, a solid card and a light shadow for the month; inner surfaces in
  the card's colour; no second rounded edge from the grid; light tooltips and side-panel tooltips on light themes (the
  owner disliked dark ink ones on a pastel theme).
- **YouTube:** the sidebar's selected row and YouTube's own hover/focus wash match the theme's rounding (fixed during
  the review, in the kit).
- **No theme makes a page wider than the window** (live audit, every theme).
- **Screenshots of signed-in sites** (Pinterest, Calendar) are taken from a copy of the review window's profile, with
  the account's events, calendar names and pictures made up or hidden before each picture (`anon-calendar.js`,
  `anon-pinterest.js`); reviewed with Codex.

### Results

_(filled in from `audit/live.json` after the final run)_
