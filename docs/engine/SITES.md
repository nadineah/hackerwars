# Design engine: the tools on real websites

Date: 2026-12-10. Script: `scripts/e2e/sites.mjs` (`node scripts/e2e/sites.mjs <name> …`). Reports and screenshots: `bench-out/sites-<name>.json`, `bench-out/sites/` (not in git).

**What this is.** Every tool of the engine, run on nineteen public websites in a fresh, logged-out browser profile, with no AI: the test build's `mock-code` designer runs code the script writes. It answers "do the tools work on real sites, and do they leave them intact", which the fixture pages could not. **It says nothing about how well a model designs or what that costs.** No real model was called.

**What it is not.** A pass/fail gate. Live sites change by the minute; the script reports, and a person (or I) reads the report and the screenshots.

## What is run on each site

1. **Read the page**: the scene, how long it takes, how many names look machine-made.
2. **A style pass**: page background, heading colours, rounded corners, a hover look, one ornament. Then: does the background actually show? If not, set the site's own colour variables the scene lists and look again.
3. **Artwork** in seven kinds of place (background, overlay, around, an edge, two corners, a side) plus a page background.
4. **A picture changed after it was drawn** (recolour), **a picture added in the flow**, **custom CSS** with safe and unsafe parts.
5. **The reading tools**: inspect scene / outline / styles / design, docs, and the designer's own screenshot.
6. **The reviewer** (a mock one) at a final checkpoint: tests the screenshot, its privacy gate and the hand-over.
7. **Every layout tool**, one turn each: hide, show, resize, move, reorder, arrange, space, shift, clip, wrap, item, pin, ungroup. For each: did it take effect, is it still in effect three seconds later, what did the page's checks say, did the site throw errors.
8. **Reset** of all layout work; then **the design removed**: is the page as the site made it?

Screenshots are taken before, after the style pass, after the artwork, after the layout tools, after reset and after removal.

## Result of the final pass (all nineteen sites on the same build)

| Site | Elements | Scene (ms) | Machine-made names (of listed groups) | Layout tools in effect | Rolled back by the checks | Artwork places shown | In-flow picture | Reviewer ran | Left on the page after removal |
|---|---|---|---|---|---|---|---|---|---|
| Wikipedia (article) | 14,042 | 79 | 8 of 60 | 12 of 12 | | 7 of 7 | added | yes | nothing |
| GitHub (repository) | 2,733 | 220 | 17 of 60 | 6 of 7 | resize | 7 of 7 | added | yes | nothing |
| YouTube (search) | 6,114 | 195 | 1 of 25 | 6 of 6 | | 7 of 7 | added | yes | nothing |
| YouTube (watch) | 6,535 | 188 | 2 of 37 | 10 of 10 | | 7 of 7 | added | yes | nothing |
| BBC News | 1,478 | 19 | 30 of 42 | 8 of 8 | | 7 of 7 | added | yes | nothing |
| Stack Overflow | 3,320 | 82 | 0 of 60 | 10 of 11 | | 5 of 7 | added | yes | nothing |
| MDN | 5,635 | 42 | 0 of 38 | 8 of 8 | | 5 of 7 | added | yes | nothing |
| Hacker News | 780 | 35 | 0 of 8 | 0 of 1 | hide | 7 of 7 | added | yes | nothing |
| eBay (search) | 6,408 | 144 | 0 of 60 | 11 of 11 | | 7 of 7 | added | yes | nothing |
| Etsy (search) | 7,080 | 68 | 0 of 44 | 10 of 11 | | 7 of 7 | added | yes | nothing |
| IMDb (chart) | 15,013 | 62 | 4 of 56 | 8 of 9 | move | 7 of 7 | added | yes | nothing |
| The Guardian | 5,298 | 38 | 33 of 60 | 12 of 12 | | 7 of 7 | rolled back | yes | nothing |
| npm (package) | 465 | 20 | 1 of 60 | 9 of 10 | | 7 of 7 | added | yes | nothing |
| old Reddit (its sign-in page) | 323 | 41 | 1 of 20 | 2 of 2 | | 7 of 7 | not tried | refused (sign-in page) | nothing |
| Twitch (directory) | 2,238 | 64 | 47 of 60 | 9 of 10 | | 7 of 7 | added | yes | nothing |
| DuckDuckGo (results) | 2,681 | 75 | 49 of 60 | 6 of 7 | space | 5 of 7 | rolled back | yes | nothing |
| Substack (explore) | 1,099 | 18 | 5 of 18 | 4 of 4 | | 7 of 7 | added | yes | nothing |
| React docs | 2,345 | 34 | 0 of 41 | 8 of 8 | | 7 of 7 | added | yes | nothing |
| Craigslist (search) | 7,583 | 33 | 0 of 39 | 10 of 11 | space | 7 of 7 | rolled back | yes | nothing |

Totals:

- **Layout tools: 158 uses, 149 took effect and were still in effect three seconds later, 5 were rolled back by the page's checks, 4 could not run because the part had gone from the live page. None applied without effect.**
- **Nothing was left on any page** after the design was removed: no marks, no moved or added elements, the original background. Where parts were not where they started (BBC, Stack Overflow, IMDb, Twitch), the screenshots show the site's own doing (a full-page advert, a growing list, a carousel).
- **The sites threw no new errors** during any run, and none of the kind a moved or removed element causes in framework-driven pages.
- **Reading a page took 18 to 220 ms**, including the 14,000 and 15,000 element pages. The first change showed on the page within about one second of a turn starting.
- **Artwork**: 127 of 133 placements showed. The six that did not were taken off by the engine because they covered controls (the script puts ornaments on whatever boxes come first, not where a designer would).
- **A picture in the flow**: added on 15 of 18; rolled back on three where it pushed a sticky bar over controls.
- **The reviewer and the designer's screenshot** ran on 18 of 19; refused, correctly, on a sign-in page.
- **Custom CSS**: on every site the looks were kept and the four unsafe or structural declarations refused; no heading hidden, no blur, clicks intact.

The five rollbacks: hiding the table that holds all of Hacker News (the "no controls left" check; correct), a resize on GitHub, a move of an advert block on IMDb, and a spacing change on DuckDuckGo and on Craigslist. The last four each left a control covered or a part outside the page in real layout; they look genuine and were not investigated further.

## What the real sites showed that the fixtures had not

Each was a general fault (wrong in principle, or a fact the designer lacked), fixed with a regression test. None is a rule for one site.

| # | Found on | Fault | Fix |
|---|---|---|---|
| 1 | fixture browser test, confirmed on all | Follow-up turns treated the engine's own saved edits as hand-made (the browser's storage returns keys in another order) | Edits compared by content |
| 2 | fixtures | A hidden part could not be shown again; undoing layout was rolled back | Hidden and unlisted parts stay named; a batch that only undoes is never refused |
| 3 | GitHub | "Collapsed" and "off the page" for parts that were never visible (a hidden twin first in the document) | Measured by the first match that shows; only a part seen to have a size can lose it |
| 4 | GitHub, Substack | Ids a framework makes up on every load used to find a part again | Not used |
| 5 | BBC, GitHub, Guardian, Twitch, DuckDuckGo | Machine-made class names used without a word of warning | Listed, marked `fragile`; the designer is told to prefer sturdier parts |
| 6 | Wikipedia, YouTube | The page's `<body>` and a full-window app shell offered as ordinary parts for layout tools | The body is only ever "page"; a wrapper that fills the window is kind `page` and not moved, sized or hidden |
| 7 | YouTube, Wikipedia (seen in screenshots) | Work applied and not visible, reported as fine: a background under a wrapper that paints over it; a text colour that stops at a link | Two checks: "the page background you set does not show" (naming the part and its colour) and "the text colour does not reach its words" (naming the link) |
| 8 | YouTube, Wikipedia, eBay, Etsy | The designer had no way to recolour such parts sturdily | The scene lists the site's own colour variables, found by which ones the page's main parts really use; the checks name the variable to set |
| 9 | GitHub | Variable names lost their capitals (`--bgColor-default`) | Case kept through the whole edit path |
| 10 | YouTube, Stack Overflow, MDN | Ornaments on floating parts judged "cut off" by an ancestor that does not clip them | Clipping follows the boxes a part is really laid out in |
| 11 | GitHub, BBC, Stack Overflow, MDN | A picture added in the flow always rolled back (it shifts what follows, which is the point) | Expected shift; also no "covers a control" for a box that takes its own room |
| 12 | BBC, GitHub, Stack Overflow | A link shifted under the site's own floating bar blamed on the design | Only what the design added, moved or laid out counts as covering |
| 13 | eBay | A live page changing by itself blamed on the batch | Before rolling back, the batch is taken off and the page looked at again: a fault still there is the page's own |
| 14 | BBC, MDN, Etsy, Stack Overflow | No screenshot (so no reviewer) wherever an advert frame, a hidden password field or many web components existed | Frames that cannot be looked into are not drawn during the capture; only fields that are really showing count; higher scan limits |
| 15 | Substack | One ornament past the page's edge rolled the whole batch back | That ornament is taken off alone |
| 16 | Twitch, React docs, Craigslist | A background hidden by several columns went unreported | Nine sample points; any sizeable part counts |
| 17 | eBay | A resize by "at most" or "at least" was not verified | Checked like exact sizes |

## What this did not test

- **A real model.** Whether a model uses these tools well, and at what cost, is unknown.
- **Reddit and Amazon.** Both blocked the automated browser ("prove your humanity", an error page). They need a run by hand in your own browser.
- **Signed-in pages.** Everything was logged out.
- **Other window widths, and scrolled states.** One width (1,320 px), top of the page.
- **Time.** Whether a saved theme still applies after a site's next release. Machine-made names (on BBC, The Guardian, Twitch and DuckDuckGo most listed groups; on YouTube the colour variables themselves) were the open risk here. A fourth round reduced it (sturdier names first, other ways kept with every saved part, a note in the panel): see `STURDY.md`. A real release has still not been waited for.
- **Judgement.** The mock reviewer always says the same thing; what was tested is that a screenshot is taken, gated and handed over.
- **My script's own choices.** It picks targets mechanically (the first fitting box), which is cruder than a designer and is why some ornaments landed on button strips.

## Running it

```sh
WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
node scripts/e2e/sites.mjs wikipedia github          # any of the names in the script
SITES_PORT=9352 node scripts/e2e/sites.mjs news      # a second browser alongside
```

About three minutes a site. It loads public pages from this machine in a throwaway profile and sends nothing personal.
