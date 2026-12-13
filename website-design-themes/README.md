# Web Whimsy curated themes

Twelve collections, four intensities each: 48 themes. ,  and  show them (rows: collections; columns: Subtle, Themed, Bold, Ultra).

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

Both add, on top of a site kit at level 1, the layer in `_tools/access.mjs`: everything larger through `zoom` (on the app container where a site places its menus by script, so menus still land under their button; Pinterest gets larger font tokens instead, since its pin grid does not follow zoom), a thick keyboard focus ring, underlined links in running text, roomier text (Easy Read) and stopped page animations (calm). `node contrast.mjs <id> [--urls a,b]` measures text contrast before and after (`contrast-check.js`, also pasteable into a signed-in page).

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
node seed.mjs                             # hand the finished themes to the website library's seed (web/seed)
```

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

Screenshots of Google Calendar and Pinterest were taken in a signed-in browser. On Calendar the event and calendar
names were replaced with made-up ones before the picture was taken.
