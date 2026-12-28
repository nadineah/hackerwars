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
- **Sites colour hover states from the content.** YouTube washes a pointed-at video in a colour from its thumbnail
  (an inline `background` on `.ytSpecTouchFeedbackShapeHoverEffect`) and tints its title and channel line the same way
  (inline `color` on `.ytLockupMetadataViewModelTitle` / `...Metadata`): blue, orange, maroon. Override with `!important`
  (it beats inline styles). On carded themes hide the wash (it does not line up with the card: on a Mix, whose
  stacked layers push it up, it showed as a second card edge) and tint the card itself.
- **Hover previews: hold the look with YouTube's own mark.** While a preview plays, the thumbnail carries
  `style="anchor-name: --ytd-video-preview-anchor"`: `:has([style*="video-preview-anchor"])` keeps the card lifted and
  tinted. The preview shows its own time badge in the corner: hide the thumbnail's badge meanwhile (`opacity:0`, not
  `visibility`, which a decoration's own `visibility:visible` overrides), and give the preview's badge the hover
  animations the card's had.
- **Ads hover differently** (`ytd-rich-item-renderer-highlight-border`: see-through, an outline 10px out). Make them
  hover like every card. Never `outline:none`: it resets the colour to the text colour, and when YouTube's outline
  fades back on leaving it flashes black. Use `outline:0 solid transparent`.
- **YouTube's glossy button sheen** (`yt-light-shape`, a pale wash over the top half) plus a button's own dark foot
  reads as a bevel. Hide the sheen in flat, papery themes (the hover and press glows are separate and stay).
- **A site's recolouring reaches into light boxes inside a dark bar.** Recolouring YouTube's header for a dark bar
  turned the search box's ✕ and its inner magnifier cream on cream, and lightened the Create button's background
  under its cream text. Check every icon inside a light box sitting in a dark bar; set them to the box's ink.
- **YouTube's newer search box** (`...InputBoxUnified`) holds its button inside: round the box at both ends. While
  typing, the box's wrapper (`...InputWrapperIsFocused`) and the suggestions list are one panel, same width, rounded
  on top and bottom: colour both, take the list's own outline off, or the edges step. The ✕ is pinned to the top
  (`align-self: flow-start`, needs `!important` to centre) and its hover wash only shows on press: give it a hover.
- **Things YouTube hides behind other things show when a theme opens them up.** Videos titled with blank filler
  characters (Hangul `ㅤ`) look titleless, and selecting them shows coloured blocks: not a theme bug.

## Cropping and stacking

- **A scroller crops sideways and up and down** (`overflow:hidden` on YouTube's chip row `#scroll-container`). A chip
  grown on hover was sliced off at the header's edge and at the side menu's. Give it room with padding plus the same
  negative margin (the chips do not move), make that room let clicks through (`pointer-events:none` on the scroller,
  `auto` on its children), and lift the bar only while pointed at (`#chips-wrapper:hover`): YouTube's chip bar is
  2019, the header 2020, the side menu 2021, the mini menu 2028. Lifted all the time it covers the search suggestions.
- **Room that is always there leaks**: chips scrolled out of view showed beside the back arrow. Add sideways room only
  when it is needed (`:has(chip:first-of-type:hover)`: the first chip can only be pointed at before the row scrolls).
- **Never change a scroller's width.** YouTube works out the end of the chip row from it: widened by 24px each side,
  the forward arrow hid with the last chip still cut off. YouTube slides the row with an inline `translateX(...)`
  (`translateX(0px)` at the start), which a selector can read.
- **What is stacked over a bar cuts the bar's edge.** YouTube's side menu (2021) sits over the header (2020), so the
  header's bottom line and shadow stopped at it: draw the same edge on the menu's top.
- **An element's own background always paints under its `::before` and `::after`**, whatever their `z-index`. To put a
  decoration behind a shape (ears behind a badge's face), draw the shape on `::after` (`z-index:-1`) and the
  decoration on `::before` (`-2`) inside an element with `isolation:isolate`, and leave the element transparent.

## Layout

- **`width:100%` plus a margin makes the page wider than the window**, and the whole page shifts sideways
  (Pinterest). Use `width:auto` and `box-sizing:border-box` when adding margins.
- Elements placed with `inset:0` (Calendar's month card) can be given room by changing `top`/`left`/`right`; nothing
  overflows.
- A wash or panel behind a site column must be exactly the column's width (Calendar's side column is 256px), or the
  picture behind shows a hard edge.
- **Two panels that meet share their edge.** YouTube's channel tab bar sits right under the page header: rounded top
  corners on it left notches where the two met (square top, rounded foot). YouTube's divider under the tabs is 12px
  wider than the bar and poked out past its corner: hide it.
- **Cards must fit their slot.** Padding on a card that sizes to its content (Roblox's `.game-card-container`, content-box)
  makes it wider than its list slot, and a ring of box-shadow outside it closes the gap: neighbours overlap. Use
  `box-sizing:border-box; width:100%` on the card and fit the picture inside (`width:100%` on the thumb and its image);
  one border, no outer rings. Give the pictures a fixed shape (`aspect-ratio` + `object-fit:cover`) or rows go ragged.
- **Every section on a solid block of its own** when a picture is behind the page (Storybook Sunrise · Bold Roblox). A
  translucent header band over the section's title, with the cards below it straight on the veiled picture, left it unclear
  where a section starts and ends. One solid panel per section (title and cards together), the picture only in the gaps.
- **Decorations go behind the pages, not over them**: a balloon fixed in a corner sat on top of "See All". Put it on
  `body::after` under the content's stacking layer (`#wrap{position:relative;z-index:1}`), so it floats in the gaps.
- **One card, not three.** YouTube's Subscriptions is a section card holding a shelf card holding a card per channel:
  keep the outer one, make the channels rows split by a line.
- **Centre a site's small buttons against their box, not their box's content.** YouTube's search box has 3px of top
  padding, so a centred ✕ sits 1.5px low. Measure the button's middle against the box's middle (both themes needed it).
- **Match the site's own placement for controls you restyle** (YouTube's chip arrows are 40px at the bar's ends: made
  34px they looked pulled inward). Measure the plain site and the themed one in the same window size.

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
- **Motion very small and slow.** Ears on a badge: a 2.2s sway, a fraction of a pixel, never above where they rest
  (a half-hidden ear lifted even 1px showed its pink inside as a full circle). Ask "would it still look calm if it
  ran all day?"
- **Fades behind scroll arrows** (asked for after many rounds, Panda Tea House · Bold): a small solid patch of the page
  just behind the button and a long, gentle fade before it (about 120px, in steps: 85%, 65%, 44%, 25%, 10%). Not a
  band across the row, not a glow on the button, not a hard edge, not a fade on the chips themselves. YouTube's arrow
  area is only about 106px: widen it for the fade (`width`, with `pointer-events:none` so chips under it stay
  clickable and `auto` on the button).
- Owner's chevrons: a plain pale circle in the theme's green, no outline, foot or lift.
- **Sparkle on hover = pixie dust** (Storybook Sunrise · Subtle Spotify, many rounds): few pieces (about 4 tiny stars of 2-4px and 4 specks), scattered unevenly around the TOP of the thing pointed at (along the curve for a round picture, along the top edge for a square one), at varied distances; never an even ring or arc. Split them into 3-4 layers that each fade in and out at their own moment (opacity only: no size change, no drift), all gone within about 0.65s. Once per hover; nothing stays or keeps twinkling.

## Designs made in the extension, brought into the library

- **Read the design out of the extension's storage**, not by hand: it lives in Chrome's profile
  (`Default/Local Extension Settings/<extension id>`, LevelDB; the id comes from the manifest's `key`). Copy the folder
  first (Chrome holds a lock) and read the copy. Each site is one key, `site:<host>`, a list of designs; pictures are
  `art:<token>`.
- **Its element edits are not plain CSS**: the extension marks matching elements in script (`data-ww-e`) and styles
  the marks, and the design's own CSS often names those marks too. Turn each mark into the edit's real selector
  (`target.all` for "all like this", else `target.selectors`); a mark for a deleted edit becomes `:not(*)`.
- **Leave out edits that belong to one visit**: hiding the 1st and 14th card, one chip by position, one video by its
  `content-id-...`, test colours. In the library they hide random things for everyone.
- **Several rounds of rules for one part** pile up in a design made in conversation (the search box had three outline
  layers, the time badge four sets of ears). Rather than unpick them, add one finishing layer last with three ids'
  weight (`:is(#ww-lift#ww-lift#ww-lift,*)`, as the extension does) that sets each part's final look.
- No `@import` (the library refuses it): fonts from Google Fonts are dropped, keep a good fallback in the stack.
- **A design made on one page meets every other page as it is** (Brick by Brick YouTube, made on the signed-in home page).
  Go through the whole site by hand; on YouTube that was 20-odd fixes (watch page, search, menus, dark mode, focus rings).
- **A busy page texture under text** (a studded baseplate): fine behind a grid of cards, but on pages where words sit on the
  page itself (search results, comments, settings, channel headers) the pattern runs through the letters. Keep the texture
  where the page is a card grid (`ytd-browse[page-subtype="home"|"subscriptions"|"you"]`) and a smooth page colour
  elsewhere; put the watch page words on solid panels (title block, comments) and the related videos on cards.
- **Dark mode for a light-only design:** add the build's `x.recolor()` (the collection palette, `dark:false`): YouTube's own
  colour variables then take the light palette in both modes, so the design looks the same in dark mode. It maps YouTube
  white surfaces to the page colour too: give pop-ups, dialogs and menus their white back by name.
- **Rules written for `button.x` miss links shaped like buttons** (`a.ytSpecButtonShapeNext...`, an ad Watch button): name
  the classes without the tag.
- **`filter: drop-shadow` on a decoration repeated on every card** (a row of studs) is a filter effect painted per card:
  draw the rim as a second gradient layer (the same shape 1px higher, darker) instead. Same look.

## A second theme from a look (Panda Twitch, from Panda YouTube)

- **Black decorations vanish on dark pictures.** Panda ears over stream thumbnails could not be seen: give them a thin
  ring in the face colour.
- **A box around a full-width strip gets cut** (a channel's info under its banner: the side menu covered its left edge
  and it stopped short on the right). Use one line on top, not a box.
- **A dot or icon added to a badge wraps it where the badge is tiny** (LIVE under an avatar became two lines):
  `white-space:nowrap`, and leave the addition off the small version.
- **Outlining cards shows the site's own ragged rows** (Twitch category cards with and without tags differ in height;
  invisible until each has an outline). Not solved: the tower does not stretch its items.
- A theme may name itself (`id` in its source: then its id and folder are that name, e.g. `panda-twitch`).

- **Pop-ups: outline exactly one layer, and never by a loose rule.** Twitch builds pop-ups several ways: menus and the
  side list's hover card are `[role="dialog"]>div` inside `.tw-dialog-layer`; tag suggestions are an `Attached` dialog
  holding a balloon holding a listbox; the Log In window is also a dialog whose first child is its full-screen
  backdrop. A rule on every `[role="dialog"]>div` painted that backdrop solid and outlined it; rules on two nested
  layers gave a box in a box. Scope to `.tw-dialog-layer [role="dialog"]>div`, clear the inner layer, and after any
  change open every pop-up again (menus, dropdowns, suggestions, hover cards, the sign-in window): fixing one broke
  another three times here. `_tools` has no check for this yet; a scan for an outlined box within 14px inside
  another outlined box found them.
- **Cards in a row need one height once outlined**: give the card without the optional row (tags) the room it would take.

- **On dark themes, recolouring turns YouTube's "light on a picture" text into the page's own dark.** Found three times on
  Enchanted Night: words typed in the search box, a playlist header's title, and its Play all button (a filled
  "overlay" button). Wherever a kit forces a box to the page colour, set its words to the ink in the same rule; check
  every header that sits on a picture (`.dynamicTextViewModelH1`, `.ytSpecButtonShapeNext...Overlay`).
- **A site's bars in the accent colour** (Twitch's sign-up bar) can be the loudest thing on a dark theme: give them the
  header's colours, then check their words and buttons again (both vanished when the bar went dark).
- **A line that fades in must start clear of whatever covers its end** (YouTube's side menu over the header's line).

## A site with no kit (Wikipedia)

- **Colour it through its own design tokens** (Wikipedia's Codex variables, `--background-color-base`, `--color-base`...), set
  with `!important` on the root and on the parts that set them again. That holds in its light and dark modes alike.
- **Check the page past the first screen.** Wikipedia's body is one screen tall, so a sky painted on it ended where the
  scroll began: paint page backgrounds on the html element, fixed to the window.
- **Templates write pale boxes into the page** (infoboxes, tables, talk-page banners, inline `style="background"`): a
  dark theme has to answer them, or pale words sit on pale boxes.
- **Black drawings** (wordmark, icons, formulas) need turning light, but only when the site is not already in its own
  dark mode (it turns them itself there: twice is black again).
- No HTML-like text in a theme, even in a comment (`<html>`): the library refuses the build.

## Kawaii Dream on Roblox and Pinterest (2026-12-14)

- **A blurred bar over a moving background costs frames all day.** Kawaii Pinterest drew about 50 frames a second with
  nothing happening (Pinterest alone: 60): petals fell behind a header with `backdrop-filter`, and five characters
  moved. Without the blur, and with only the petals and one lantern moving, it is 60 again. Measure this by counting
  `requestAnimationFrame` frames over 3 idle seconds, theme sheet on and off: main-thread numbers do not show it.
- **Characters go where the page is empty, never over content.** A cat, a dango and a rice ball fixed to the bottom of
  the window covered pin captions. Pinterest's side column has a long empty stretch above Settings: all three sit
  there now, small, in one `::after` with three backgrounds (hidden when the window is under 720px tall).
- **Rings drawn outside a picture poke out of whatever covers the row.** Roblox hides the ends of a game row with
  page-coloured covers exactly as tall as the row: a `box-shadow` ring around each picture stuck out above them and
  read as a thin line across every row. One border inside the picture's own box (`box-sizing:border-box`).
- **A decoration on two nested boxes shows twice** (Roblox's logo sits in `.rbx-navbar-header` and `.navbar-header`):
  check how many elements a selector list matches before hanging a picture on it.
- **A site's main buttons take the accent through its own variables** (Roblox's Sign Up, Play, Buy; Pinterest's Save):
  with a candy pink that is white words at 2.7-2.9:1, and on Roblox square corners beside round ones. Give them the
  theme's button colour by name, and check their hover (Roblox dims the words) and their disabled state (Apply was
  white on pale pink, 1.07:1).
- **Roblox's row arrows:** the arrow box is 30px wide and clips; `overflow:visible`, the circle moved 5px inward (the
  cover beside it cuts it flat), and the fade drawn on the box's `::before`.
- **Things on a picture need a solid box of their own** (Pinterest's "Search image": plum words in a half-clear box
  over a dark photo, 1.6:1).

## Google Docs (2026-12-19: Storybook Sunrise, Rose Petal, Blush Ribbon)

- **Checking it.** Signed in (`inject.mjs signedInSite`, the sweep profile) on the test document `bench-out/flows/doc.txt` (filled with made-up writing by `_tools/docs-fill.mjs`: it pastes formatted HTML, since keys typed one by one raced Docs' shortcuts). `sweep.mjs` has Docs views (the document, File/Format/Insert menus, the font and style lists, comments, Share, the home page); `docs-perf.mjs` measures what matters there, typing and scrolling, same page, theme off and on; `docs-look.mjs` / `docs-probe.mjs` picture and read the page. A theme's public address is Docs' home page, never the test document. Public pictures hide the account (`anon-docs.js`); the home page lists the account's own documents: never in a public picture.
- **Speed.** None of the three costs anything measurable in typing (about 13 ms of work a key either way, 90 fps) or scrolling. Docs draws the writing on a canvas: a theme dresses the room round the page, not the text, so it never touches what costs most.
- **Google's tokens.** Most of Docs follows `--gm3-sys-color-*` set on `body,html`; the old-style menus (`.goog-menu`), the toolbar's pill (`#docs-toolbar-wrapper`), the room round the page (`.kix-appview-editor` and friends) and the old tooltips do not.
- **The toolbar.** Each button has a fill of its own: colour it on the wrapper and give the buttons a transparent background, or the bar becomes a row of tiles. What is switched on is `.goog-toolbar-button-checked` / `-toggle-button-checked` (Bold was Google's blue).
- **The title.** Docs sizes the title field by a hidden copy (`.docs-title-input-label`, `-inner`): a font on the field only doubles the letters.
- **Small words in the palette's colour.** The outline's current heading (`.navigation-item.location-indicator-highlight`), the chosen comments tab and the font list's section names are small: deepen the colour toward the ink until 4.5:1 (`kits/docs.mjs readable()`).
- **Dialogs.** Docs' dimming layer (`.modal-dialog-bg`) sits where a page decoration cannot get under it: a fixed picture stays bright over a dialog.
- **What the extension's AI cannot see.** Making a theme in the extension, it only sees the document as it is: menus, the comments panel and dialogs it cannot open stay Google's (white menus, blue badges, a blue Add comment) until the person says so; a wrong guess at a class (`docos-stream-add-comment-button` for `docos-streampane-zero-state-add-comment-button`) goes unnoticed. Setting Google's primary token fixed what the guess missed. It also said once that it had added a gingham that did not show (a no-repeat on the layer): told so, it found and fixed it.
- **2x pictures.** In `shoot.mjs --final` (2x) Docs lays out the toolbar's right end differently (no collapse arrow), and a decoration there may not show; at 1x it does.

## Google Docs themes with a script (2026-12-28: Moonlit Writer's Study, Google Docs Pink)

Both are written by hand (`collections/moonlit-study.*`, `collections/docs-pink.*`; `_hand.mjs` scopes every rule and makes it `!important`) and carry a script (a word goal). Their tools run the REAL extension, because the stand-in cannot run a script: `docs-ext.mjs` (the built theme as an installed one), `docs-ext-look.mjs`, `docs-gallery.mjs` (every menu, list, dialog and panel pictured), `docs-goal-check.mjs` / `docs-pink-check.mjs` (the widgets), `docs-ext-perf.mjs` (speed), `docs-ext-shoot.mjs` (the library's two pictures), `docs-showcase.mjs` (pictures for looking it over), `scripts/e2e/install-from-site.mjs` (installing from the live site) and `web/scripts/review-trial.ts` (the site's admission review, on the emulator).

- **Only documents.** Docs, Sheets, Slides and Forms share `docs.google.com`. The library's pages (`pathScope` prefix `/document`) keep a theme off Sheets and Slides, but Docs' list of documents is under `/document` too: every rule is written under `body:not([class*="docs-homescreen"])`, and the script leaves at once where the address has no `/d/<id>`. Its first line is `//#ww-pages: /document`.
- **An `!important` declaration beats an animation.** A resting value that an animation moves (the opacity of a spark, the transform of a shade) must not be `!important`, or nothing moves. In a `_hand.mjs` sheet it is written `!soft`.
- **The extension's own inline styles.** A script that sets a style the sheet also sets must set it with `setProperty(name, value, 'important')`: the sheet's `!important` wins over a plain inline style (a progress bar stayed at zero width).
- **Docs' word count.** The only count a script can read is Docs' own pill (`.kix-documentmetrics-widget`), shown while "Display word count while typing" is ticked (Tools, Word count). Docs FORGETS that setting on every reload. A script can tick it by pressing through the Tools menu and the dialog, but: the made-up presses must carry the element's own position (Docs ignores a release at the spot where its menu was opened: without positions the menu just hangs open), the command is the one whose shortcut is Ctrl+Shift+C (no words to match in other languages), and the dialog is a newer one (`.documentMetricsDialogContentContainer`, its buttons `[data-mdc-dialog-action]`).
- **The site's review of such a script.** Changing a setting of the website unasked, or out of sight, is refused (rightly). What passes: the widget says the count is off and offers "Turn on" (one press, in plain sight); doing it on every opening is a switch the person turns on themselves; by itself it runs only in the first seconds after opening, never once Docs has counted, stops if the switch is turned off meanwhile, never presses OK without having found the tick box, and never reopens a menu the person closed. A button whose words change needs its `aria-label` changed with them. The AI reviewer's verdict varies from run to run: run `review-trial` more than once.
- **A dark design and Google's frames.** The extension marks a dark design as dark for the browser (`color-scheme`); a frame made for a light page (the Share dialog, which lies over the whole window) then gets a solid white ground. In the theme: `iframe{color-scheme:light}`.
- **No space above the page.** Margin, padding, a transform or a shifted tile manager all move the page, and all make Docs put the cursor that many pixels away from the click. A wider window in the painting does the job instead.
- **Docs' layers.** The outline panel is at z-index 100, the side panel's rail 101, Docs' own scrollbar area 598, menus 1003: a widget that must stay in sight and under menus sits at 600.
- **A see-through widget** reads over a dark painting but not when the page slides under it (comments open, a narrow window): it turns to dark glass while it overlaps `.kix-page-paginated`.
- **The 20,000 characters** a shared script may have are tight for a widget with settings and three finishes: comments are kept to what a reviewer needs.
- **Pictures that must not be published:** the Share dialog and the link picker show the account's name, address and file names.
- **Speed** (`docs-ext-ab.mjs`: the real extension, the same open page with the theme switched off and on in turn; between page loads Docs' own cost moves more than a theme's). Google Docs Pink: nothing measurable. Moonlit: about 2 ms more a key, 6 ms more a wheel turn and 4 ms a second at rest, 90 frames a second throughout: its two flickering flames, whose style is worked out again on every frame the main thread draws, and its fireflies while typing. A measurement must not count frames with `requestAnimationFrame`: that makes animations that run off the main thread show up on it.

## Known issues per website (check every theme for that site against its list)

The same problems come back on every theme for a site, because they come from the site, not the look. Before a theme
is reviewed, go down its site's list; when a review finds something new on a site, add it here (what, where, the fix,
which themes). Fixes that hold for every theme on a site belong in the kit.

### Twitch (`kits/twitch.mjs`)
- **Text in the accent colour too pale to read**: the recolouring turns Twitch's link, brand and button-text variables
  (`--color-text-link`, `--color-text-brand`, `--color-text-button-text`, `--color-text-button-primary`,
  `--color-background-button-primary-default`) into the theme's accent, often 3-4:1 on a pastel. Set them on `:root`
  to a deeper tone. The top bar is recoloured on its own (`.top-nav [class*="ScLayoutCssVars"]`): set them there too.
  Found: Kawaii Themed.
- **Tooltips**: the newer ones are `[class*="ScTooltipWrapper"]` (bright white or dark navy), not `.tw-tooltip`.
  Found: Enchanted Night Themed, Kawaii Themed.
- **Count badge** on the top bar's offers icon (`[class*="ScNumberBadge"]`, signed out): text and background can
  come out the same colour. The sweep reports it even when fixed (it reads the page behind the pill). Found: Enchanted, Kawaii.
- **Sort menu** (`ul[id$="sort-drop-down-list"]`): pale box, options white on white, a hard black focus ring on
  `[class*="ScOptionLayout"]` (an outline). Found: Enchanted, Kawaii.
- **Search**: matched words (`[role="option"] strong`) and recent-search rows (`[data-a-target="nav-search-item"]`,
  Twitch's own `#5c16c5` set on the row) keep Twitch's purple. Found: Enchanted, Kawaii.
- **NEW pill** on new categories (`.game-card__new-pill .tw-pill`): black on pink on Twitch; recolouring makes it
  light. Found: Enchanted, Kawaii.
- **Stream Recaps captions** on a channel (`.home-video p`) sit on a near-black strip: recolouring made them navy.
  Found: Enchanted.
- **Sign-up bar** (`#twilight-sticky-footer-root>div>div`): the loudest thing on the page; give it the header's
  colours and recheck its words and buttons. Found: Enchanted, Kawaii.
- **Hype Train icon** (`.hype-train-icon`) is a purple picture: `filter:hue-rotate()` toward the theme.
- **Category header** (`.directory-header-new__banner-cover`): a square block butting onto the rounded tab bar.
- **Card hover**: a hard offset `box-shadow` strip under a card reads as a second edge; use a soft glow.
- Not a theme bug: the channel info band ends 15px short of the window (the scrollbar), on plain Twitch too.

### Spotify (`kits/spotify.mjs`)
- **Tooltips share the context-menu frame** (`#context-menu[data-placement]`): a border on it put every tooltip off
  centre. Draw menu edges as an inset `box-shadow`. Fixed in the kit.
- **Artist pictures are round** on Spotify (`[aria-labelledby*=":artist:"]`): the kit's thumbnail radius squared
  them. Fixed in the kit.
- **The black box round the player bar** (`div:has(>[data-testid="now-playing-bar"])`) shows as a black seam.
- **The home page's top band** (`.main-view-container__scroll-node-child>main>div:first-child>div[style*="background-color"]`)
  is tinted from what's featured and darkened with 60% black: replace it with the theme's own sky.
- **A chosen track row** is Spotify's 30% white wash (`[role="row"][aria-selected="true"]>[data-testid="tracklist-row"]`):
  a flat grey-blue on dark themes.
- **Small text**: keep Spotify's own font; a serif or rounded font only for headings (Palatino on every label looked
  cramped).
- **The side panel is its own layer (z 4)**: anything drawn from `#Desktop_LeftSidebar_Id` floats over the main
  panel; draw page-wide decorations from `[data-testid="root"]::before`.
- **Play buttons**: `[class*="button-primary__inner"]` inside `[data-testid="play-button"]` /
  `[data-testid="control-button-playpause"]`; the kit's ring round them read as a halo.
- **Progress and volume bars**: the fill is a full-width strip slid sideways; size a gradient with
  `var(--progress-bar-transform)` to fit the filled part.
- Found on: Storybook Subtle, Enchanted Ultra.
- **The kit's library panel selector is wrong**: `#Desktop_LeftSidebar_Id>div` is the 10px resize bar beside the library;
  the library box is `#Desktop_LeftSidebar_Id>nav>div`. Left as it is in the kit for now (fixing it there restyles the
  library box of every Spotify theme, already reviewed); Clear View sets its own. Found: Clear View Bold.
- **Edges drawn on the panels themselves are painted over** by what the panels hold (the home band, lists): an inset
  `box-shadow` or an `outline` showed only in places. A `border` (box-sizing border-box) is never covered. Found: Clear View Bold.
- **Zooming the whole page misplaces every tooltip and menu**: Spotify places them (tippy, outside `#main`) in unzoomed
  numbers, so at 1.3 they opened 30% further right and down. Zoom `body>#main`, and the contents of `[data-tippy-root]`
  and `.ReactModalPortal`, never `html` (`access.mjs`). Found: Clear View Bold.
- **"Getting started" cards** fade from a bright colour at the top (`--onboarding-card-color-light`, inline on the fade
  layer): white words on bright green, about 3:1. **Playlist and artist headers** set their words straight on the cover
  photo (`[data-testid="entity-header"]`): give them a dark veil. Found: Clear View Bold.
- **Focus rings on cards in a sideways row are clipped** by the row: draw them inside the card. Found: Clear View Bold.

### Google Calendar (`kits/calendar.mjs`)
- **Side panel closed**: Google floats the Create tile (28px in, 56px wide) over the first day of the month, over its
  first event once the month is a card. Kit: the card starts at 96px while `[aria-label="Main drawer"]` is not expanded.
  Found: Storybook (owner, 2026-12-15). Closing the panel in a check is remembered by the signed-in profile: open it again.
- **The month card**: flush to the header, its second ring clipped at the top and sides only; hold it off with
  `top`/`bottom`/`left`/`right` (Google keeps 16px of its own below). Found: Storybook Themed.
- **Event chips**: a `box-shadow` line under each, plus rounding, reads as a box round every event. Found: Storybook.
- **The header is its own layer (z 986)**: anything drawn from `header#gb` sits over the side panel; draw from `body`.
- **The month title**: the visible one is `.UyW9db` (`.XuJrye` is a hidden copy).
- **Grey outlines** on Today, Month and the view toggle come from `--gm3-sys-color-outline`.
- **The Calendar / Tasks toggle** marks the chosen one only by class (`aOXrUc` chosen, `rzhZMe` not).
- **Search for people** (`[jsname="TZVvfc"] [role="search"] :is([jsname="KBzNL"],[jsname="vhZMvf"])`): a flat, nearly
  square block.
- **Create** (`div:has(>[jsname="vTZnL"])`) is placed by Google: never change its `position`.
- **The side column's scrollbar** (`[jsname="TZVvfc"]::-webkit-scrollbar...`).
- A Subtle theme keeps Google's open grid (open right side, rounded top-left): not a seam.
- **Icons are fonts, and some icons are buttons themselves** (`i.google-material-icons[role="button"]`, the time-zone
  clear in Settings): a theme font on `[role="button"]` turned the icon into the word "close". The kit now gives
  `.google-material-icons`, `.material-icons-extended` and `.google-symbols` their icon fonts back. Found: Panda Subtle.
- **Decorations in the header must step aside while searching**: the open search box runs across the middle of the
  header. The search input gains `aria-autocomplete` only while open:
  `header#gb:has(input[aria-label="Search"][aria-autocomplete])`. Found: Panda Subtle (its bamboo sprig).
- **No apostrophes in CSS comments**: the library's markup check strips quoted strings by pairing quotes, so a lone
  `'` in a comment makes it read the rest of the sheet as HTML ("The CSS contains HTML-like markup"). Applies to every site.

### YouTube (`kits/youtube.mjs`)
See "The site's own effects fighting the theme", "Cropping and stacking" and the dark-theme note above: hover previews,
colour washes from thumbnails, ad outlines, the glossy button sheen, the search box and its ✕, chip-row cropping and
arrows, the channel tab bar, Subscriptions' nested cards, the side menu over the header's line.

### Roblox (`kits/roblox.mjs`)
- **Signed in, Roblox uses different game tiles**: `[data-testid="sdui-game-tile"]` in sideways-scrolling carousels, and
  no `.game-card-container` at all, so every card rule written for the signed-out pages missed them (titles sat straight on
  the scene). The kit now cards them too: border-box inside the carousel's fixed width, and only an edge on hover (the
  carousel clips lifts and outer glows). Check every Roblox theme signed in as well as out. Found: Enchanted Bold.
- **Decorations behind the page** (`.rbx-body::after` with `z-index:0`, `#wrap` lifted to 1): the owl in front sat on
  the last tile of the bottom row. Found: Enchanted Bold (and Storybook's balloon before it).
- See also "Kawaii Dream on Roblox and Pinterest" above: main buttons through the site's variables, row arrows, rings
  poking out of rows, decorations on nested boxes.

### YouTube, more (`kits/youtube.mjs`)
- **The notifications bell** (signed in): `.ytSpecIconBadgeShapeIcon` takes a colour the recolouring maps to the page
  colour, navy on navy on dark themes. Kit: `color:inherit`. Found: Enchanted Subtle.
- **The Notifications panel header** (`ytd-simple-menu-header-renderer`) is painted white across the themed panel. Kit.
- **Chip rows come in three containers**: the home feed's `ytd-feed-filter-chip-bar-renderer`, `chip-bar-view-model`
  (Watch history, a channel) and `yt-chip-cloud-renderer` (related videos on a watch page). A rule for one misses the
  others: YouTube's black chosen chip with the theme's dark words. Found: Panda Bold.
- **Decorations in the bottom-right corner** sit on the related-videos column on watch pages: hide them there
  (`ytd-app[is-watch-page]`). Found: Panda Ultra (the peeking panda).
- **The chapters strip under a search result** (`ytd-expandable-metadata-renderer`) stays a light box with pale words on
  dark themes. Kit: theme surface and muted ink. Found: Enchanted Subtle.
- **Links in descriptions** (`a.ytAttributedStringLink`) keep YouTube blue, dark blue on a dark page. Kit: the accent on
  dark themes; on light ones the link colour taken toward the ink (a pastel accent alone was 3.8:1).
- **The LIVE badge on an avatar** (`.ytSpecAvatarShapeLiveBadgeText`): recolouring gave it the page colour. Kit: white.
- **Filled buttons (Subscribe) on pastel accents**: white on a light pink was 2.9:1. The kit now checks the contrast of
  accent and accentInk and uses accentDeep below 3.4 (changed seven pastel themes). Found: Kawaii Bold.
- **The chip row backing** (`#frosted-glass.with-chipbar`, fixed under the header and chips): made see-through, cards scroll
  visibly under the chips. Give it the page colour. Found: Brick by Brick.
- **Ambient mode in dark mode** (`ytd-watch-flexy #cinematics`, a blurred copy of the video behind the player): on a theme
  that keeps a light page in dark mode it shows as a large black box. Hide it there. Found: Brick by Brick.
- **Description words in dark mode** carry an inline white colour (`#description .ytAttributedStringLinkInheritColor`):
  white on a light description box. `color:inherit!important`. Found: Brick by Brick.
- **Tooltips are `yt-tooltip > yt-popover`** now (dark grey), besides the older `tp-yt-paper-tooltip #tooltip`.
- **Dropdown lists** (comments Sort by: `tp-yt-iron-dropdown tp-yt-paper-listbox`): the chosen row also gets a dark
  `:focus::before` overlay over whatever colour the theme gives it; hide the overlay and keep a focus outline instead.
- **Focus rings go missing**: YouTube's filled buttons have `outline: auto 0px` (none once recoloured red), the header icons
  and guide rows have none. Add scoped `:focus-visible` rings (on button classes and tags, never a bare `:focus-visible`):
  ink on the page, white on a coloured header, inset in the side menu, and the chip's own radius (the chip button is square).
  Tab through header, search, guide, chips and cards to check. Found: Brick by Brick.
- **Signed out, the header has other controls**: Sign in is a link with blue words and a thin edge (blue on a coloured
  header, 1.4:1), the settings dots take the ink, and the search button sits beside the box in YouTube grey. A design made
  signed in never saw them: check the header signed out too (the sweep runs signed out). Found: Brick by Brick.
- **Green words on coloured cards** (the Fundraiser badge, `badge-shape.ytBadgeShapeCommerce`): YouTube green is 3.1-3.9:1 on
  pastel yellow, blue, green or orange. A deeper green there. Found: Brick by Brick.
- **Promoted slots dressed as videos** ("YouTube featured": a Premium trial, a course "Try for $0") sit among the related
  videos and in the feed as ordinary `yt-lockup-view-model`s; only their badge marks them (`.ytBadgeShapePromoted`).
  Search has `ytd-search-pyv-renderer` slots too. Found: Deep Focus (it promises no promoted slots).
- **Counting videos with `:nth-child(n+N)` counts what is hidden** (ads, promotions, shelves), so "the first eight" showed
  seven and a 3-wide grid ended in a ragged row. Count only the real ones: `:nth-child(n+N of ytd-rich-item-renderer:not(:has(...)))`.
  Found: Deep Focus (all three).
- **`ytd-rich-item-renderer` is `display:inline`** in the current grid: margins between items do nothing, and in a
  one-column feed each video's channel line sat under the next one (a Mix's stacked edge on top of it). `display:block`.
  A rule like that with an id in it (`#contents>...`) also outranks a plain `display:none!important` that hides ads:
  repeat the hiding in the same rule. Found: Deep Focus Themed.
- **The frosted strip behind the header** (`#frosted-glass.with-chipbar`, on the home page only) is as tall as header and
  chip bar together: with the chips hidden it is a pale empty band over the feed. Height 56px. Found: Deep Focus Themed/Bold.
- **The side menu moved Subscriptions and History into sections of their own** (a `ytd-guide-collapsible-section-entry-renderer`
  each: Subscriptions as its `#header-entry`, History inside the You section's `#section-items`). Hiding every section
  after the first hid them too. Found: Deep Focus Bold (its page said "open Subscriptions" with no Subscriptions to open).
- **Search's Shorts chip has nothing to select it by** but its words. With Shorts hidden, choosing it gave an empty page:
  the theme says why there instead. Found: Deep Focus.

### Pinterest
See "Kawaii Dream on Roblox and Pinterest" above: blurred bars over moving backgrounds, characters over pin captions, the
Save button through the site's variables, "Search image" over a photo.
- **Pinterest sometimes refuses the hidden checks** (the sweep and speed test find a signed-out page, while a probe of the
  same profile minutes before was signed in). Check it by hand in the review window then; never click Save or a board
  there (it is the owner's account). Found: Kawaii Ultra, 2026-12-15.

### Twitch, more
- **Nothing under the category tabs**: the chosen tab has its own underline; an ornament or line under the tab row reads
  as a double border (owner, 2026-12-15; Storybook Ultra). A drawn mark there also stays put when another tab is chosen.
- **The top bar count badge** (`[class*="ScNumberBadge"]`, signed out) came out page colour on page colour. Kit: the
  deep accent with its ink. Found: Panda (Bold), Kawaii, Enchanted.
- Sweep "text" flags in a coloured top bar (Log In, Browse) are measured against the page under the bar: look first.
- **Dark tip boxes in chat** ("Animated Emotes can be disabled", `.tw-callout`): the close ✕ took the page ink on the dark
  box (1.07:1). Kit: `.tw-callout__close button{color:inherit}`. Found: Easy Read Themed.
- **Stream card links are inline but hold whole blocks** (`preview-card-channel-link`: the title and channel lines): the
  keyboard focus ring showed as two specks beside the text. `display:block` (access layer). Found: Easy Read Themed.
- **Subtle-level themes in Twitch's own dark mode** kept two dark-mode colours the recolouring misses: the side list's
  hover (dark grey behind the theme ink, 1.01:1) and the chosen top link ("Browse" in pale lavender on a light page,
  2.19:1). Only the Themed+ kit set them; the kit now sets both at every level (level-1 themes' "Browse" is the ink, with
  the accent underline). Check light themes with Twitch in dark mode too (the sweep's dark pass). Found: Easy Read Themed.

## Common errors, tallied

How often each kind of problem came up while reviewing (count each round it had to be fixed). Add to the counts as
reviews go on; the top of this list is what to check first on any new theme.

| Kind of problem | Times | Examples |
|---|---|---|
| Decoration not subtle enough, or redone several times before it was right | 11 | chip-row arrow fade (7 rounds), ear wiggle (3), badge cheeks |
| The site's own effects fighting the theme (hover washes, sheens, outlines, focus panels) | 10 | video hover colours, ad outline, button sheen, search focus panel, ✕ hover, Twitch dark tooltips / black sort focus ring / purple search rows |
| Edges and seams that do not meet (notches, steps, double edges, stray lines) | 17 | Spotify panel edges painted over, a pale frosted band where the chip bar was, tab bar notches, tab divider, search dropdown step, Mix double edge, 3 nested cards, header edge under side menu, Twitch card hover strip and square category header |
| Cropped or stacked wrong (overflow, z-index) | 12 | focus rings clipped (Spotify card rows, Twitch card links), one-column YouTube feed overlapping, chips under header, chips under side menu, chips leaking, arrow hiding early, header line cut, Roblox cards overlapping, balloon over See All, background cloud sliver under Twitch's Games tile |
| Unclear where a section starts (see-through panels, a header band that stops before its content) | 1 | Storybook Roblox sections |
| Text or icons that disappear (same colour as what is behind) | 17 | Twitch chat tip ✕, Spotify white on a bright green card and on cover photos, search ✕ and magnifier, Create text, history chips, Ask YouTube note, dark chip text on black, Kawaii Twitch links / Sign Up / sort options (the theme's mid pink used as text) |
| Off centre, or not where the site puts it | 5 | search ✕ (both themes), arrows pulled inward, lanterns, like-row spacing |
| Look lost while a hover preview plays | 3 | card tint, Mix badge doubled, ear wiggle stopped |

## Workflow

- **No apostrophes in a stylesheet comment** ("month's"): the checker blanks quoted text before looking for markup, so a
  lone `'` pairs with a later quote and the theme fails as "HTML-like markup". Write it another way.
- Signed-in YouTube home (the only page with the feed chips): `shoot.mjs --signed-in --hide '<subscriptions, avatar>'`
  keeps the account's own channels and picture out of the picture. A chip chosen (`--js`) gives a full grid, no Shorts shelf.

- A changed theme's screenshots are out of date: the review tool marks it "New screenshot needed" on Reload.
- **Test tabs must close even when a test fails** (`try { ... } finally { close }`): a tab left open in the review
  window keeps an old build and can end up in front, so the owner reviews stale CSS while every Reload goes elsewhere.
- In the review window, a tab in the background loads no icons (YouTube's `svg`s are missing), and forcing a page
  size wider than the window lays the page out past its edge: test in a tab brought to the front, at the window's
  own size.
- After a kit change, rebuild every theme on that site (`node build.mjs <site>`) and check them all.
- Hidden checks (sweep, perf-compare, audit-rules, shoot) each start their own Chrome on a random port in 9400-9900 unless
  given one: two at once can land on the same port, and then one drives the other's Chrome (a sweep of one theme came back
  showing another's pages). Run them one after another, or give the side run `CDP_PORT=99xx` (shoot.mjs: `--port`).
- perf-compare's "idle busy" line is noisy on YouTube (the site loads and plays things in the background): when it jumps,
  run `audit-rules.mjs <id>`, whose idle line counts the restyles the theme itself causes (0 = the theme is not the cause).
- Final screenshots: `shoot.mjs <id> --url <best page> --hide-ads --final`. `--hide-ads` takes out each site's ads and
  Twitch's "May Contain Labeled Content" notice in both pictures. Signed-in sites use the hidden checks' own profile.
  Then `node showcase.mjs` makes the waitlist page's card pictures (site/public/showcase) from them.
