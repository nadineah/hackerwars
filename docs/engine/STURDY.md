# Design engine: designs that outlive a site's next build

Date: 2026-12-10. Asked for by the owner after the real-site runs (`SITES.md`) showed that on some sites most parts go by machine-made names.

## The problem

A design finds its parts by selector. Sites built with CSS modules, styled components and the like give their parts class names a build tool made (`bMdVsj`, `Header_title__a1b2c`, `ssrcss-tq7xfh-Promo`), and some name their colour variables the same way (`--t3e41d7b17b187f69`). Those names are different after the site's next release. A design that goes by them stops applying, in part, without anyone being told. On BBC News, The Guardian, Twitch and DuckDuckGo that was most of the listed parts.

Nothing can make such a name last. What can be done is to depend on it less. Five things were built; none is a rule for one site.

## 1. The sturdiest name is chosen first

`src/content/sturdy.ts`, `groupWay` in `src/content/scene.ts`. For the selector a group goes by, in this order:

1. A name a person wrote: an id of words, a class of words, a landmark tag, a custom element. A class of words next to a hash is used alone (`div.card.bMdVsj` goes by `div.card`).
2. A hook the site's developers left for their own tests and scripts: `data-testid`, `data-test`, `data-qa`, `data-component` and their like, when the value reads as a name.
3. The lasting part of a partly machine-made class: `Header_title__a1b2c` goes by "a class that starts with `Header_title__`", `ssrcss-tq7xfh-PromoContent` by "a class that ends with `-PromoContent`". Whole class names only, never the middle of one.
4. For the only `header`, `nav`, `main`, `aside` or `footer` of a page that has nothing but a hash: its tag. For one of several: its label for screen readers.
5. Only then the machine-made class as it is. Such a group is marked `fragile` in the scene, and the designer is told to prefer a sturdier group around it when one would do.

Whether a piece of a class is a word or a hash is told from its shape (letters only, enough vowels, no long run of consonants, camelCase with whole pieces). It is a guess and will sometimes be wrong both ways; point 2 below is the net under it.

## 2. Every saved part keeps other ways to be found

`src/content/anchors.ts`. When a request finishes and its design is about to be saved, the page is asked once (`anchors` page call) about every part the design changes: how many elements does its selector find now, and which other selectors find **exactly the same elements**? Up to four are kept with the edit (`target.again`: the count, the other ways, the page's path). Ways by name come first (a hook, a class of words, the lasting part of a class, a label, a role); a way by place (a path of tags from the nearest named part) comes last.

This costs nothing during a session and nothing in the prompt: it is one call at the end, and it is part of the one save a request makes.

## 3. On every page load, a part that is not found is looked for another way

`resolveGroup` in `src/content/identity.ts`. While a part's own selector matches, that is the part. When it matches nothing, the other ways are tried in order. One counts only when what it finds is about as many as there were:

| The edit | Ways it may use | How many it may find |
|---|---|---|
| changes a look (colour, corners, an ornament) | any | one part: at most 2; a list of n: at most 4n + 3 |
| moves, sizes or hides (anything the layout tools write, padding included) | by name only, never by place | one part: exactly 1; a list of n: at most 2n + 2 |

A wrong look is harmless; a wrong hide is not. So an edit that hides a part which could only be found again by place is **not applied** after a rename. That is on purpose.

One element (a move, a picture added beside a part) keeps its other ways by name in the selector list the editor already had; that list has always been tried in order and counts only when it finds one element.

Edits made by hand in Edit Mode, and designs saved before this existed, are untouched: they have no `again` and behave as before.

## 4. A selector that now means many times more is not trusted with structure

The same place. A part that was one, two or three elements and now matches more than 2n + 1 under its **own** selector (one part may become three, since another page of the site may have more of it; not four) is reported as `grown`. A look still applies; a move, size or hide does not. This closes the open item from the second Codex review ("a saved selector can match more later") for the engine's own edits. Lists that were longer than three may grow freely, since feeds do.

## 5. A renamed colour variable is found by the job it did

`src/content/liveVars.ts`. When the page style sets one of the site's machine-named variables, the design keeps what that variable coloured (the background, or the text, of which part, with that part's other ways). On a page load, once the page has loaded and the browser is idle, each such variable is checked: does a readable rule of the site still colour something through that name? If not, the variable that gives that part that colour **now** is looked up exactly as it was found the first time (`tokens.ts`) and gets the design's value too. When none or more than one could be it, nothing is set. Decided once per page; only designs that set such a variable pay for it.

## 6. The page says when parts no longer fit

`groupFits` in `identity.ts`, `ContentState.fit`, a line in the panel. Three counts per page: parts found another way (`refound`), parts found by no way **on the path the design was made on** (`lost`; on another path the part may simply not exist, so nothing is said there), and parts that grew (`grown`). When lost or grown parts exist, the panel's design list says: "2 parts of the design here no longer match this page: the website seems to have changed since it was made. Ask in the chat to redo what looks off." Parts found another way are not mentioned: they work.

## Tests

| What | Where | Checks |
|---|---|---|
| Words and hashes, the lasting part of a class, hooks; the selector a group goes by; the other ways and what is not kept; the draft, the stored edit and the sanitizer; a rewritten page (every hash changed): refound by name, by place for looks only, not for hiding; grown lists and grown single parts; lost only on its own path; a move found by its hook | `tests/engine-sturdy.test.ts` (jsdom) | 35 |
| A real browser: a fixture news page written as a build writes one; a whole chat turn saves a design; the same address is then served with every hash and the variable's name changed, and the page reloaded: what applies, what is deliberately not applied, the renamed variable, the counts, a follow-up turn on the new build | `scripts/e2e/sturdy.mjs` (in `npm run test:browser`) | 11 |
| Real sites, same script as `SITES.md`, eight sites rerun | `scripts/e2e/sites.mjs` | see below |

## Real sites, before and after

Eight of the nineteen sites were run again with the same script (the four where most names were machine-made, and four others to look for regressions). "Fragile" is how many of the listed groups go by a machine-made name as it is. The last three columns are about the parts the script's design changed and saved (about ten a site).

| Site | Fragile groups before | Fragile groups after | Saved parts | …with another way by name | …only by place | …no other way |
|---|---|---|---|---|---|---|
| BBC News | 30 of 42 | 1 of 39 | 8 | 3 | 1 | 4 |
| Twitch | 47 of 60 | 0 of 60 | 11 | 7 | 1 | 3 |
| GitHub | 17 of 60 | 4 of 60 | 10 | 4 | 1 | 5 |
| The Guardian | 33 of 60 | 32 of 60 | 10 | 3 | 1 | 6 |
| DuckDuckGo | 49 of 60 | 37 of 60 | 9 | 1 | 2 | 6 |
| Wikipedia | 8 of 60 | 6 of 60 | 8 | 6 | 2 | 0 |
| YouTube (search) | 1 of 25 | 0 of 23 | 5 | 4 | 1 | 0 |
| eBay | 0 of 60 | 0 of 60 | 7 | 2 | 2 | 3 |

- **Where sites leave something to hold on to, it is now used.** BBC (test hooks, component names in its classes), Twitch (component names) and GitHub (CSS-module names, component attributes) went from mostly fragile to almost none.
- **Where they do not, little changed.** The Guardian's classes are `dcr-` plus a hash and DuckDuckGo's are twenty random characters, with few hooks. Most of their parts are still fragile, and most of the saved ones have no other way either: a list of like elements can rarely be described by place so that exactly the same elements are found. A design there will still partly stop applying after a release. What is new is that the panel says so on the page it was made on.
- **"No other way" is not always a weakness.** On BBC the four parts without one already go by a test hook.
- **YouTube**: the page style's three machine-named variables were saved with what each coloured.
- **Nothing regressed**: on all eight, the layout tools that found a fitting part took effect as before, nothing was left on the page after removal, and the sites threw no new errors. Reading a page took 31 to 143 ms. (On BBC, Twitch, GitHub and DuckDuckGo one to three fewer tools ran than before because fewer parts fitted them: groups by component name are broader than groups by hash, and a live page differs from run to run.)

Earlier reports are kept in `bench-out/round3-reports/` (not in git).

## What this does not do

- **A real release was not waited for.** The rename is simulated (every hash and the variable name changed, structure kept). A real release may also restructure; then ways by place fail too, the edit is not applied, and the count says so.
- **A part with nothing but a hash and a place** keeps its looks across a rename and loses its hide or layout change. The designer is told such parts are fragile; a person who asked for the hide will see it come back and the panel will say a part no longer matches.
- **Partial renames are invisible.** If a selector still matches some of what it did, it is taken as it is.
- **Labels are in the site's language.** A way by label fails when the person switches the site's language; the next way is then tried.
- **Guessing words.** Whether a piece of a name is a word is told from its shape. A hash of small letters only ("dvalrg", seen on Twitch) cannot be told from a short word that way and is taken for a name; by my rough estimate about a third of six-letter all-letter hashes would pass. That is why a lasting part needs at least five letters and why every saved part keeps other ways as well.
- **Broad groups.** A group by component name ("every button built from Button") can be wider than the group by hash it replaces. The scene's own rule against a selector that reaches far more than was looked at still applies.
- **Hand-made edits and the classic pipeline** do not have this. Single hand-picked elements already had several selectors and a fingerprint; hand-made "all like this" groups go by one selector.
- **The panel's line** has not been seen by the owner, and its wording is mine.
