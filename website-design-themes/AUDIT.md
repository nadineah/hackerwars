# Theme audit (running record)

What the library's themes were checked for, what was found and what was done. Newest first. The checks come from
reviewing themes live with the owner (`THEME-LESSONS.md`); the tools are `_tools/audit.mjs` (static, on each theme's
CSS as the extension applies it), `_tools/audit-live.mjs` (each theme on its live site, theme off then on) and
`_tools/audit-rules.mjs` (one theme: which rules and animations cost the time). Raw results are in `audit/`.

## 2026-12-15 (day): Brick by Brick · Themed YouTube (made in the extension)

**Scope:** a design made in the extension on YouTube's signed-in home page only ("Make out of lego bricks"), brought into
the library with a finishing layer (`BRICK_POLISH` in `collections/brick.mjs`) and the YouTube recolouring for dark mode.
Reviewed page by page in the review window (signed in, light and dark), then `sweep.mjs --schemes light,dark --hovers 45`,
`perf-compare.mjs --runs 5`, `audit-live.mjs`, `audit-rules.mjs` and `ext-perf.mjs --installed`, one at a time.

| Measure | Theme off → on |
|---|---|
| perf-compare, same page (signed-out home, 2,394 elements): full restyle | 3.4 → 3.3 ms (×0.97) |
| perf-compare, same page: 40 small changes | 1 → 1 ms |
| perf-compare, same page: idle busy per 3 s | 24 → 30 ms (YouTube's own background work; audit-rules: 0 idle restyles) |
| audit-live: full restyle / small changes / overflow | 2.9 → 3.3 ms / 1 → 1 ms / none |
| Signed-in home with 34 brick cards (review window, sheet toggled 6 times on one page) | full restyle 11 → 17 ms (×1.55), 40 small changes 9.5 → 12.6 ms, 61 fps idle both ways |
| ext-perf, the real extension (installed theme, one load + 8 scrolls) | extension work 5 → 35-39 ms |

- **Speed:** audit-rules found no rule that stands out (160 rules, 6.0 → 6.2 ms per full restyle; each rule about 4 ms
  of run-to-run noise) and no animation. The studs along every card top were drawn with `filter: drop-shadow` (a filter
  painted per card): now a second gradient layer, same look. The design's only universal rule is
  `*{transition:none}` inside `prefers-reduced-motion` (the calm behaviour, as on the accessible themes): kept.
  YouTube's signed-out home has no feed, so the cards were measured signed in in the review window (last table rows).
- **Sweep (light 2 real, dark the same 2):** the signed-out header's Sign in (blue words on the red header, 1.42:1) and the
  LIVE badge under a channel picture (plate colour on red, 3.88:1): both fixed. Everything else was a known false alarm:
  ripple layers, video previews, player tooltips, ad overlays and time badges read against the page, hidden slide-out
  labels, the deeper red of a hovered Subscribe.

## 2026-12-15 (day): Deep Focus, Clear View · Bold Spotify, Easy Read · Themed Twitch

**Scope:** the five library themes outside the homepage, reviewed page by page in the review window (signed in), then
`sweep.mjs <id> --schemes light,dark --hovers 45`, `perf-compare.mjs <id> --runs 5`, `audit-live.mjs <id>` and
`audit-rules.mjs <id>`, one at a time, after the fixes. What was fixed is in `THEME-LESSONS.md` (per website: YouTube,
Spotify, Twitch). Only the same-page block of perf-compare is quoted (the theme switched on and off 16 times on one page).

| Theme | Full restyle off → on (ms) | 40 small changes off → on (ms) | Idle busy per 3 s off → on (ms) | Sweep after looking at every flag |
|---|---|---|---|---|
| deep-focus-subtle-youtube | 10.8 → 10.3 (×0.95) | 1 → 1 | 25 → 22 | clean (known false alarms only) |
| deep-focus-themed-youtube | 13.1 → 11.3 (×0.86) | 26 → 28 (×1.08) | 106 → 61 | clean (known false alarms only) |
| deep-focus-bold-youtube | 3.8 → 3.2 (×0.84) | 1 → 1 | 28 → 30 | clean (known false alarms only) |
| clear-view-bold-spotify | 12.2 → 18.4 (×1.51) | 5 → 5 | 37 → 25 | clean (design and false alarms) |
| easy-read-themed-twitch | 12.8 → 21.9 (×1.71) | 1 → 1 | 2 → 2 | clean after two kit fixes (below) |

- **Sweep false alarms seen** (all as listed in the theme-checks notes): YouTube's invisible ripple layers
  (`ytSpecTouchFeedbackShapeFill`) as dark boxes, video previews as black boxes, player tooltips and time badges read
  against the page instead of the video, hidden slide-out labels (Watch later, Add to queue, Now playing), the skip link,
  Spotify's visually hidden "Home" heading, a "Show all" over a gradient read against its top colour, Twitch "LIVE" and
  "Ad" labels over videos. Design, not faults: the filled Subscribe button, dark tooltips on Deep Focus, Clear View's
  white and yellow buttons on black.
- **Deep Focus · Subtle:** the first perf-compare run met a 44-element YouTube page (the site did not load headless);
  the rerun is the one quoted. audit-live: full restyle 14.2 → 18.8 ms, small changes 2 → 2 ms, no idle restyles.
- **Deep Focus · Themed:** audit-live's single run showed 40 small changes 1 → 55 ms. `churn-rules.mjs` measured 0.9 ms
  with the theme against 31.7 ms without its rules (noise): the theme is not the cause, as in the 2026-12-14 run.
  The new `:nth-child(n of ...:has())` counting rules cost nothing measurable (audit-rules: no rule above 0.4 ms).
- **Deep Focus · Bold:** audit-live full restyle 2.5 → 5 ms on a near-empty page (2,394 elements); no idle restyles.
- **Clear View · Bold, Spotify:** audit-rules names one rule: the accessible layer's "calm" rule
  (`*,*::before,*::after{animation-duration:.01ms...}`), about 3.7 ms of each full restyle more than any other rule.
  It matches every element, which `THEME-LESSONS.md` advises against, but it is how the accessible themes keep their
  promise of no motion and CSS has no narrower way to stop every animation: kept. Small page changes are unaffected (5 → 5 ms).
- **Easy Read · Themed, Twitch:** the first sweep's dark pass (Twitch in its own dark mode) found 130 problems against 49
  in light: the side list's hover kept Twitch's dark grey behind the theme ink (1.01:1) and "Browse" stayed pale
  lavender (2.19:1). The Twitch kit now sets both at every level; the dark pass was run again: 48, the same false alarms as
  light. Speed (rerun after that change; the first run gave 14.3 → 22.6 ms): the cost is the kit's recolouring of
  Twitch's colour variables and the font variables (audit-rules: 6.3 and 4.1 ms of a full restyle), as on every Twitch
  theme; the calm rule is 0.7 ms here. audit-live: full restyle 12 → 22.7 ms, small changes 1 → 2 ms, no idle restyles.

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

Measured in headless Chrome on each theme's own page (`audit/live-before.json`: the first run, before the fixes; `audit/live.json`: the final run). "Full restyle" is the time to restyle the whole page once; "idle work" is all of the page's main-thread work while nothing happens (painting included). Single runs on live sites are noisy (feeds, live streams, ads): read the ratios, not single milliseconds.

| Theme | Site | Full restyle, theme on ÷ off: first run | final run | Final, off → on (ms) | Idle work per 3 s, off → on (ms) |
|---|---|---|---|---|---|
| panda-tea-house-subtle-calendar | Google Calendar | 2.27× | 1.48× | 2.1 → 3.1 | 2 → 1 |
| panda-tea-house-themed-pinterest | Pinterest | 1.7× | 1.5× | 9.6 → 14.4 | 30 → 20 |
| panda-tea-house-bold-twitch | Twitch | 1.55× | 1.36× | 47.1 → 63.9 | 6 → 22 |
| panda-tea-house-ultra-youtube | YouTube | 2.18× | 1.65× | 5.4 → 8.9 | 250 → 27 |
| enchanted-night-subtle-youtube | YouTube | 2.57× | 1.45× | 6.9 → 10 | 213 → 31 |
| enchanted-night-themed-twitch | Twitch | 1.47× | 1.41× | 43.9 → 61.9 | 1 → 22 |
| enchanted-night-bold-roblox | Roblox | 3.09× | 1.76× | 46.3 → 81.5 | 252 → 614 |
| enchanted-night-ultra-spotify | Spotify | 2.68× | 1.35× | 32.7 → 44.3 | 41 → 161 |
| kawaii-dream-subtle-roblox | Roblox | 2.33× | 1.41× | 44.1 → 62 | 241 → 233 |
| kawaii-dream-themed-twitch | Twitch | 1.11× | 0.86× | 44.7 → 38.6 | 20 → 23 |
| kawaii-dream-bold-youtube | YouTube | 1.76× | 1.09× | 8 → 8.7 | 26 → 29 |
| kawaii-dream-ultra-pinterest | Pinterest | 2.62× | 1.57× | 10.7 → 16.8 | 30 → 91 |
| storybook-sunrise-subtle-spotify | Spotify | 1.76× | 1.09× | 31.4 → 34.3 | 83 → 35 |
| storybook-sunrise-themed-calendar | Google Calendar | 1.17× | 1.5× | 1.4 → 2.1 | 1 → 1 |
| storybook-sunrise-bold-roblox | Roblox | 2.47× | 1.74× | 54 → 94.2 | 233 → 748 |
| storybook-sunrise-ultra-twitch | Twitch | 1.95× | 1.59× | 34.5 → 55 | 19 → 30 |
| deep-focus-subtle-youtube | YouTube | 1.43× | 0.93× | 12.3 → 11.5 | 71 → 88 |
| deep-focus-themed-youtube | YouTube | 1.4× | 0.82× | 15.9 → 13.1 | 55 → 80 |
| deep-focus-bold-youtube | YouTube | 0.37× | 0.27× | 6.2 → 1.7 | 27 → 214 |
| clear-view-bold-spotify | Spotify | 1.81× | 0.83× | 54.5 → 45.3 | 48 → 28 |
| easy-read-themed-twitch | Twitch | 1.86× | 1.51× | 36.6 → 55.1 | 15 → 16 |
| cloud-nine-subtle-youtube | YouTube | 1.9× | 0.92× | 8.9 → 8.2 | 21 → 204 |
| cloud-nine-themed-pinterest | Pinterest | 1.25× | 1.23× | 2.2 → 2.7 | 18 → 10 |
| cloud-nine-bold-calendar | Google Calendar | 2.25× | 3.33× | 0.3 → 1 | 0 → 11 |
| cloud-nine-ultra-roblox | Roblox | 2.14× | 1.64× | 16.6 → 27.2 | 100 → 264 |
| sweetheart-post-subtle-spotify | Spotify | 1.67× | 1.1× | 10.6 → 11.7 | 23 → 17 |
| sweetheart-post-themed-twitch | Twitch | 1.31× | 1.14× | 12.1 → 13.8 | 1 → 191 |
| sweetheart-post-bold-youtube | YouTube | 3.36× | 1.32× | 9.3 → 12.3 | 316 → 131 |
| sweetheart-post-ultra-roblox | Roblox | 2.93× | 1.62× | 17.3 → 28.1 | 77 → 233 |
| strawberry-milk-themed-pinterest | Pinterest | 1.44× | 1.74× | 2.7 → 4.7 | 27 → 16 |
| sunday-in-bloom-ultra-youtube | YouTube | 2.72× | 1.15× | 12.6 → 14.5 | 55 → 115 |
| maple-hollow-bold-youtube | YouTube | 2.63× | 1.36× | 7.4 → 10.1 | 255 → 42 |
| hearthside-christmas-bold-roblox | Roblox | 3.39× | 1.46× | 16.1 → 23.5 | 141 → 162 |
| rose-petal-subtle-youtube | YouTube | 1.54× | 1.25× | 9.2 → 11.5 | 27 → 30 |
| rose-petal-subtle-twitch | Twitch | 1.39× | 1.05× | 12.7 → 13.3 | 15 → 15 |
| rose-petal-subtle-roblox | Roblox | 1.2× | 1.47× | 15.6 → 22.9 | 163 → 144 |
| lavender-haze-subtle-youtube | YouTube | 2.07× | 1.31× | 8.8 → 11.5 | 33 → 30 |
| lavender-haze-subtle-twitch | Twitch | 1.43× | 1.02× | 12.7 → 13 | 1 → 1 |
| sage-garden-subtle-youtube | YouTube | 2.16× | 1.52× | 9.7 → 14.7 | 209 → 45 |
| sage-garden-subtle-roblox | Roblox | 2.36× | 1.36× | 16 → 21.7 | 190 → 188 |
| sea-glass-subtle-youtube | YouTube | 2.32× | 1.08× | 11.5 → 12.4 | 25 → 38 |
| warm-sand-subtle-youtube | YouTube | 2.81× | 1.05× | 9.7 → 10.2 | 36 → 26 |
| midnight-black-subtle-youtube | YouTube | 2.7× | 1.46× | 9.4 → 13.7 | 20 → 34 |
| forest-night-subtle-twitch | Twitch | 1.52× | 1.12× | 12 → 13.4 | 1 → 1 |

- **No theme makes the page wider than the window, and none makes a hidden scrollbar appear** (every theme, final run).
- **Google Calendar** could not be measured headless in this run (the signed-in page did not finish loading: 179 elements). Measured instead in the review window with Cloud Nine: 40 small page changes took 5.4 s before the extension and kit fixes, 2.7 s after, 1.35 s with no theme.
- **Moving decorations** show in idle work on Roblox and Twitch Bold/Ultra themes (see "looked at and kept").
- **Deep Focus · Themed** (a watch page): small page changes cost about 0.7 ms each with the theme; not its `:has()` rules (measured without them: the same). Accepted.
- **YouTube kit, decorations hidden on watch pages** (Panda Tea House · Ultra and other Bold/Ultra YouTube themes): the rule used `body:has(ytd-watch-flexy[role="main"])`, re-checked on every page change. YouTube marks watch pages on `ytd-app` itself (`is-watch-page`), so the kit now tests that. Panda Tea House · Ultra: 40 small page changes 20 ms → 1 ms (no theme: 2 ms), idle work 88 → 28 ms per 3 s; still hidden on watch pages, shown elsewhere (checked). The YouTube rows above are from the run after this fix.
