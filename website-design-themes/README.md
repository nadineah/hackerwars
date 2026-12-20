# Web Whimsy curated themes

Twelve illustrated collections at four intensities (48 themes), four accessible collections (12), seven palettes (28), Deep Focus (3) and seven painted collections (28): 119 themes. `overview*.jpg` show the first twelve (rows: collections; columns: Subtle, Themed, Bold, Ultra).

| | Subtle | Themed | Bold | Ultra |
|---|---|---|---|---|
| Panda Tea House | Google Calendar | Pinterest | Twitch | YouTube |
| Enchanted Night | YouTube | Twitch | Roblox | Spotify |
| Kawaii Dream | Roblox | Twitch | YouTube | Pinterest |
| Storybook Sunrise | Spotify | Google Calendar | Roblox | Twitch |
| Coquette Bows | Google Calendar | Spotify | YouTube | Pinterest |
| Strawberry Milk | Twitch | Pinterest | Google Calendar | YouTube |
| Mermaid Lagoon | YouTube | Roblox | Spotify | Twitch |
| Y2K Sparkle | Pinterest | YouTube | Twitch | Roblox |
| Fairy Garden | Roblox | YouTube | Twitch | Pinterest |
| Sweet Bakery | Twitch | Google Calendar | Roblox | YouTube |
| Cloud Nine | YouTube | Pinterest | Google Calendar | Roblox |
| Matcha Latte | Google Calendar | Spotify | Pinterest | Twitch |

Accessible collections: intensity means strength here (Subtle a gentle step, Bold the largest), and there is no Ultra.

| | Subtle | Themed | Bold |
|---|---|---|---|
| Clear View (high contrast) | YouTube | Google Calendar | Spotify (white on black) |
| Easy Read (calm, spacious) | Pinterest | Twitch | Roblox |
| Night Comfort (warm, dim, less blue) | Spotify | YouTube | Twitch |
| Colour Safe (colour-blindness) | Twitch | Roblox | YouTube |

All add, on top of a site kit, the layer in `_tools/access.mjs`: everything larger through `zoom` (on the app container where a site places its menus by script, so menus still land under their button; Pinterest gets larger font tokens instead, since its pin grid does not follow zoom), a thick keyboard focus ring, underlined links in running text, roomier text (Easy Read, Night Comfort) and stopped page animations (calm). Night Comfort also dims pictures (they brighten when pointed at); Colour Safe moves meaningful reds and greens to blue and vermillion (Okabe–Ito) and marks what is selected by shape and weight as well as colour. `node contrast.mjs <id> [--urls a,b]` measures text contrast before and after (`contrast-check.js`, also pasteable into a signed-in page).

**Palettes** (Subtle only, colour only: no pictures, nothing moving), each on YouTube, Twitch, Roblox and Spotify (Spotify, always dark, gets the palette's dusky twin): Rose Petal, Sage Garden, Lavender Haze, Sea Glass, Warm Sand, Midnight Black (true black), Forest Night. Built by `_tools/palette.mjs` from four colours each in `_tools/palettes.mjs`; `node check-palettes.mjs` checks every pair's contrast.

**Deep Focus** (YouTube; Subtle, Themed, Bold as strength): no Shorts, no promoted slots on the page, no notification counts, quiet colours, and feeds that end (YouTube loads more only when its "load more" marker shows; the marker is hidden). Themed makes the home feed one calm column and keeps three suggestions beside a video; Bold drops the home feed for a quiet prompt to search, and the watch page keeps only the video and its description. Video ads inside the player are YouTube's and stay: this is never described as an ad blocker.

**Sunday in Bloom** (the first collection with painted pictures): Roblox Subtle, Twitch Themed, Spotify Bold (at dusk), YouTube Ultra. The paintings come from Codex (`_tools/paint/`, below); what moves is drawn and laid over them (steam over a teacup painted without it, a flame over an unlit candle, z's, petals, fireflies, a fluttering butterfly).

**More painted collections**, each at four intensities on YouTube, Twitch, Roblox and Spotify, built by `_tools/painted.mjs` (one shared builder: a collection is its colours, its paintings and where each goes). Pictures sit in the page's own flow or in space that is really empty (beside a title, a little shelf above the results, the foot of Twitch's channel list, a banner's edge, the empty middle of Spotify's top bar), never pinned to a corner of the window; snow, leaves, hearts and stars drift behind the panels.
- Snowberry Lane (winter village, a white bunny), Maple Hollow (autumn wood, a fox cub), Salt & Seashells (seaside, a seal pup).
- Holidays: Hearthside Christmas (a snowy cottage, a reindeer fawn with a gold bell), Pumpkin Moon (a cosy, never scary Halloween, a black kitten in a witch hat), Sweetheart Post (Valentine's Day in a rose garden, a hedgehog hugging a heart).

## Painted pictures (`_tools/paint/`)

`node paint/run.mjs <set>` paints a set's pictures with the Codex CLI's image tool, one at a time with a pause between (resumable: what is saved is skipped; `node paint/run.mjs <set> <name>` paints one again). A set (`paint/sunday-bloom.mjs`) holds the shared style words, the restraint line, and per picture its subject, form (cut-out, banner or scene) and reference: the panda in `paint/ref/` for style, and for a character's later poses its first picture, which keeps the same cat in every pose. Out: `paint/out/<set>/<name>.png` (transparent, about 1254 px) and the prompt each used. A collection names them with `x.pic(name)` and shrinks them to twice their shown size (`pictures` in the collection). Library rules to keep in mind: at most 6 pictures per theme (`build.mjs` fails a theme with more), and drawings may not hold their own animation (no `<animate>` or `<style>`): motion is CSS keyframes on the decoration, and one decoration can animate one of its background layers alone through `background-size`/`background-position` lists (the candle's flame).

## What is in a theme folder

`<collection>/<n>-<intensity>-<site>/`

- `theme.css`: the theme, in the library's format (CSS only; pictures named as `ww-pic:<sha-256>`).
- `theme.json`: the same CSS with its details: collection, intensity, site, hostname, description, tags, fingerprint, pictures, drawings.
- `assets/`: every drawing the theme uses (`.svg`) and every painted picture (`.png` source, `.webp` as the library keeps it).
- `screenshots/`: `before.png`, `after.png` (the real site) and `card.jpg` (1280x800, for the homepage cards).

These folders are built: edit the sources in `_tools` and rebuild.

## Sources (`_tools`)

- `collections/*.mjs`: one file per collection: colours, shapes, drawings, and its four themes.
- `kits/*.mjs`: one file per website: how that site is dressed at each intensity, given a collection's colours.
- `recolor.mjs`, `sites.mjs`, `sites/*.vars.json`: recolouring a site through its own colour variables (read from the live site by `discover.mjs` / `discover-computed.mjs`).
- `art.mjs`: the homepage's worlds and characters (`site/art`), reused as drawings and pictures. `art2.mjs` and `art3.mjs`: the original motifs and scenes of the later eight collections.
- `extension.mjs`: a theme's CSS exactly as the extension applies it. Themes are looked at in this form.

```
cd website-design-themes/_tools
node build.mjs [filter]                   # build and check every theme (the library's rules, plus: every decoration lets clicks through)
node shoot.mjs <id part> --out x.png      # look at one on the live site, signed out, in headless Chrome
node shoot.mjs <id part> --final          # save before/after into its screenshots folder
node tour.mjs <id part> <out folder>      # walk it through many pages and states of its site (tours.mjs), four to a sheet
node bundle.mjs <id part> out.css         # the CSS as the extension applies it, to try by hand on a signed-in site
node sheet.mjs out.jpg a.png b.png ...   # several screenshots on one labelled sheet, for looking over a batch
OUT=dir OTHER=--dark ./shoot-batch.sh <ids>   # shoot each theme (and in the site's other mode) into dir
node check-palettes.mjs                   # contrast of every palette's key colour pairs
node paint/run.mjs <set> [name]           # paint a set's pictures with Codex, one at a time (resumable)
node seed.mjs                             # hand the finished themes to the website library's seed (web/seed)
node review.mjs                           # review every theme: http://localhost:4800 (below)
node audit.mjs [id part]                  # static audit of the library's themes (speed and the lessons): AUDIT.md
node audit-live.mjs [id part]             # each theme on its live site, theme off then on (close the review window first)
node audit-rules.mjs <id>                 # one theme: which rules and animations cost the time
```

**The library** (`library.json`): the 23 themes the website publishes: 20 for YouTube, Twitch, Spotify, Roblox, Pinterest, Calendar and Wikipedia (one of them, Brick by Brick YouTube, made in the extension and finished here), and since 2026-12-19 the first three for Google Docs (Storybook Sunrise Themed and Blush Ribbon Themed, made in the extension; Rose Petal Subtle, from the palette's Docs kit, `kits/docs.mjs`). Every other theme is retired: its sources and
folder stay here, `node seed.mjs` marks it retired in `web/seed`, and the seed takes it offline (unpublished by the
owner, so it can be republished). To bring one back, add its id to `library.json`, run `node seed.mjs` and the seed.

**Signed-in sites:** Pinterest and Google Calendar show little signed out, so `shoot.mjs`, `audit-live.mjs` and
`audit-rules.mjs` use a copy of the review window's profile (sign in there once). Before every Calendar picture the
account's event titles, places and calendar names are replaced with made-up ones (`anon-calendar.js`), and the account
picture is hidden on both (`anon-pinterest.js`). Look at every such screenshot before it goes public.

## Reviewing themes (`_tools/review.mjs`)

`node review.mjs`, then open http://localhost:4800. Every theme, grouped by collection, with its before and after
screenshots (click one to see it large; B / A switch, ← → move on). Mark each **Looks good**, **Needs work** or
**Drop** and write what should change: marks and notes are saved as you go to `website-design-themes/review.json`.

**Open live** opens the theme's website in its own Chrome window with the theme applied exactly as the extension
applies it, on every page of that site as you browse. **Reload theme** rebuilds it from the sources here
(`collections/`, `kits/`) and puts it back on the page, so a change shows in a second or two; **Theme off** compares
with the site as it is; **Site: light / dark** switches the website's own mode. The window keeps its own profile
(`.cache/review-profile`), so a site signed in to there stays signed in. A rebuilt theme's screenshots only change
with `node shoot.mjs <id> --final`: **New screenshot needed** on a card (set by Reload theme, or by hand; filter
"New screenshot needed") lists the themes to re-shoot at the end, as `reshoot: true` in `review.json`.

**Lessons from reviewing:** `THEME-LESSONS.md` lists the problems found on the real sites (speed, the sites' own
overlays, layout, colours) and how they were fixed. Check new and changed themes against it.

## Rules these themes keep

- The extension keeps theme CSS out of video players, and drops anything that could hide or block a video from every
  element that contains one. So characters and other things drawn in front of a page are attached to a part of the site
  that holds no video (its header or side rail), never to the page itself.
- Every decoration has `pointer-events: none` (the build fails otherwise); layers behind the page need none.
- Animations stop under `prefers-reduced-motion`.
- Each theme sets its colours for the site's light and dark modes alike.

## Publishing

`node seed.mjs` only fills `web/seed`. Nothing is public until the seed is run against the real database
(`npm --prefix web run db:seed`), which is the owner's step.

Screenshots of Google Calendar and Pinterest are taken signed in (see "Signed-in sites" above): on Calendar the event
and calendar names are replaced with made-up ones, and the account picture is hidden, before each picture.

Re-shot themes keep their old previews on the website until the seed is run with `SEED_REPLACE_PREVIEWS` (their seed
names, comma separated, or `all`); retired themes are taken offline by the same run.
