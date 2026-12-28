# JavaScript in themes ("Interactive Effects")

Owner's decision of 2026-12-25, replacing the 2026-12-13 rule that themes are CSS only: a theme may carry JavaScript
written by the AI, built as a traditional userscript manager. Technical reference: the open-source `kballenegger/usermods`
extension. Branch `add-javascript`.

## What the owner decided

- Chrome's `chrome.userScripts`, standard JavaScript, the page's own elements, the browser's own networking. No decorative
  layer or bridge, no scanning or AI review of scripts people make for themselves.
- A script may change how a page behaves when asked (a counter, a small tool), not only decorate. Free accounts have it too.
- Off until allowed: nothing runs before the user approved that exact script. A changed script asks again.
- Requests the site itself could not make (through the extension, as usermods' `GM_xmlhttpRequest`): **not in version 1**.
- Shared themes with a script: the existing review pipeline plus an AI security review and an administrator's approval of
  the exact script. Themes without a script go through the pipeline unchanged.
- Never say a script is safe or cut off from the network.

## How it works in the extension

| Part | Where |
| --- | --- |
| A design's script (`code`, `about`, `siteCode`, `off`, `approved`: fingerprints of approved texts) | `src/shared/script.ts` |
| Registration with Chrome, following what is stored; stop and start on open pages | `src/background/scripts.ts` |
| The AI: section 5 of the shared instructions, the settings line, `script` / `script_about` / `script_site_code` / `needs_javascript` on `submit_design` | `src/background/sharedPrompt.ts`, `anthropic.ts` |
| The panel: tick boxes, Permissions menu, setup card, approval dialog, Settings section, theme-row buttons | `src/sidepanel/Scripts.tsx` |

- **Runs** only for a design that is on, whose script is not switched off and whose exact text (and where it runs) the user
  approved. For its own website only; a page-only design on its page only; top frame; after the page has loaded.
- **Where it runs**: beside the site's code (Chrome's user-script world: it sees the page's elements, not the site's own
  variables). With "Use site's own code" ticked for that website (Advanced, unticked by default) a script may ask to run
  inside the site's code; the approval dialog says so and it is a separate approval.
- **What it cannot reach** (measured from inside a script, `scripts/e2e/script-reach.mjs`): no messaging to the extension,
  no extension storage, tabs or user-scripts API, none of the extension's files. It can read the page and make requests as
  the page can, to that same site and to services that allow any site.
- **Stopping**: the script is given `whimsy.signal` and `whimsy.onStop(fn)`. When the design is switched off, changed or
  left, the content script sends a plain event and the script takes its listeners, timers and elements away.
- **Chrome's switch**: user scripts run only when the user turned on "Allow User Scripts" for the extension (Developer
  mode before Chrome 138). With it off nothing is registered and everything else works as before. The first request that
  needs a script shows the setup card; the request is kept and carries on when the switch is on.
- **Versions**: a version's snapshot holds its script. Going back brings that script back; a text approved before runs
  without asking, a new text asks.
- **Edit Mode** (owner, 2026-12-26): its AI writes scripts too. Its box has the same Interactive Effects box as the chat
  (one setting per website; "Use site's own code" is the chat's, in Advanced). Its own instructions (`elementAi.ts`) carry
  the chat's lines on how a script is written (`SCRIPT_RULES` in `sharedPrompt.ts`, one text for both); the request says
  the setting in `<javascript>` and shows the theme's script in `<theme_script>`; `edit_page` has `script`,
  `script_about`, `script_site_code` and `needs_javascript`. The panel saves the script on the theme the edits are on
  (the `setScript` write; a theme is made when the page has none), after the edits of the same answer, as a version
  ("Script: added / changed / removed"), so going back a version takes it away. The approval dialog and the setup card
  are the chat's.
- **Pictures made with a script** (owner, 2026-12-26): while Interactive Effects is ticked, the illustrator is told with
  every new drawing that it may answer with a script of its own instead of the SVG, written any way it likes, where code
  makes the picture easier or better (`PICTURE_SCRIPT` in `illustrator.ts`; no helpers or tags of ours are named). The
  script runs once in the extension's sandbox (no page, no extension API, no network, four seconds; `sandbox/worker.ts`)
  and only the SVG it returns is used, cleaned like any drawing. It never runs on a page, so there is no warning and no
  approval, and Chrome's switch for user scripts is not needed. A script that fails is sent back once with the reason.
  Seen with real requests: illustrators still write most pictures by hand (a starry sky, a 24-fold mandala with SVG's own
  `use`); a 300-seed golden-angle sunflower was made with a script.
- **Built-in behaviours stay**: a link is never put on a site's own link or button by a built-in behaviour (it could send a
  sign-in elsewhere); a script does that, with the user's approval.

## What the AI is told (kept short; measured reasons)

- Prefer CSS and SVG; no script for an ordinary change of look; leave a saved script alone on an unrelated follow-up.
- A script does not draw: pictures are named pictures put on its elements by the CSS. (Script-drawn butterflies were smudges;
  illustrator-drawn ones were good.)
- A variable that changes often goes on the element that uses it, never on `html` or `body`. (Measured: 685 ms of restyling
  per second and a frozen page, against 20 ms.)
- A frame loop only while something moves; `playbackRate`, not duration, to change an animation's speed.
- Typing: that a key was pressed and when; a word counter may tell a space or line break apart. Nothing typed is kept or sent.

## Sharing (website)

A theme version may hold a script (`Version.script`); it is part of the version's fingerprint, so approval of a package is
approval of that exact script. The eighth check, "Script security review" (`web/src/lib/review/checks.ts`):

1. No script: passes at once. Nothing else changes for such themes.
2. Our own scan of the text (`theme-core/src/script.ts` `scriptFindings`). What it blocks makes the version invalid, so it
   cannot be submitted: built-up code, `document.write`, loading other scripts, **any use of the network, and any address
   outside the theme's own website** (owner, 2026-12-26: what a server does with what it is sent, or sends back after
   approval, no review can see; a person who installs the theme can have a connection added to their own copy). Also a
   script over 20,000 characters. What it flags (which keys are pressed, field values, cookies, hidden forms) is for the
   reviewer. The refusals say why and what the maker can do.
3. The AI's review (`web/src/lib/review/script-review.ts`): GPT-6.2 Sol unless `SCRIPT_REVIEW_MODEL` names another, with the
   OpenAI key the extension's server already has (`OPENAI_KEY`, handed to the checks' worker by `web/function.cjs`). Its answer is read strictly; unreadable, unreachable or not set up is never a
   pass. It is advice. Its answer is capped at 3,000 tokens: the dearest review costs under 6 cents, a usual one about
   half a cent.
4. The administrator's page shows the whole script, what it says it does, both sets of findings and the recommendation.
   Approval needs the box "I have read this theme's script", and a written reason when the check did not pass.
5. "Revoke script" withdraws a published version's script (the look stays). The revocation is kept with that version for good: a later version's script is reviewed and approved on its own. A copy already installed keeps the script until the person installs the theme again (the extension then sees the changed fingerprint and replaces the copy with the look alone); a theme that changes while someone is deciding to install it is not installed.
6. An installed theme's script runs only where its look does: the pages the theme declares, never a sign-in, security or payment page.
7. In the automatic scan, what stands only in a comment (a mention of fetch, another website's address) is shown to the reviewer and is not a refusal.

The moderators' queue marks submissions that have JavaScript. Everywhere a script is shown (the admin page, the public page,
the publish form, the extension's install confirmation) it is put in as text, never as markup, so reading it cannot run it.

The public page marks a theme that has JavaScript and shows the script. The extension's install confirmation says so too,
and shows every line (no tick is asked for since 2026-12-28: it granted nothing). Installing gives the look at once; the script comes unapproved and waits for that
person's own approval in the panel (the approval dialog), and a preview shows the look only.

## Owner's to-do before this is live

- Nothing to set for the AI review: it uses the existing `OPENAI_KEY` (owner, 2026-12-26). It starts working when the
  website's functions are next deployed.
- Terms, privacy policy and the store listing: say that themes may contain JavaScript, what it can do (read and change the
  page, use the network as the page can), that a script may be tried on the page while a request is worked on and is kept only once shown and approved, and that no script is
  guaranteed safe. In the store's permission justification, name `userScripts` and its purpose.
- Store risk to weigh: Google's remote-code policy names the User Scripts API as the allowed route "for code provided by the
  user" and says other uses may be rejected. usermods is published with the same design; that is no guarantee.
- A revoked script and copies already installed (owner, 2026-12-26): revoking is the administrators' and only stops the
  website from handing that script out. A copy someone installed before is theirs and is left alone (they can switch
  the script or the theme off); installing the theme again brings what the website offers then.

## What the AI knows about a script it cannot run (2026-12-26, after the owner's "Moonlit Writer's Study" chat)

A script runs only after the user approves it, so the AI never sees its own script run in the turn that wrote it. In
that chat it listened for keys on the wrong document, held its own animations still, counted keys for a word count,
guessed at Google Docs' variables, and said "That fixed it!" of a script that had not started. What was added, all of
it worked out by the extension, with no AI:

- The page context names where typing goes when it is an inner frame of the site, and says when most of the window is
  drawn on a canvas (`content/extract.ts` `behindTheElements`).
- The page's checks say how the design's script stands: not running (waiting for approval), running, or running with
  the errors it threw. The wrapper counts a script's own errors on the page (`shared/script.ts` `wrapped`,
  `content/checks.ts` `scriptLines`). A script that threw is a fault a turn is held for, also in a later turn.
- `!important` is taken off the properties a design's own keyframes animate, on the design's own elements
  (`shared/validate.ts` `freeAnimated`): an important declaration wins over any animation. Elsewhere an animation
  that changes nothing is named to the AI (`content/tookEffect.ts` `animationsHeld`).
- What a script adds carries a class beginning `ww-`, and the checks of the site's own parts leave it out
  (`content/designOff.ts` `OURS`). Before, a script's floating widget was a "part laid out against the window by
  your rules" after every turn, and every reply began by explaining it.
- In a follow-up the faults the page had before the turn are set apart from the turn's own
  (`background/faultLines.ts` `oldFaultsApart`).
- The instructions (`SCRIPT_RULES`, drafts for the owner): a count comes from the page's own content or the site's
  own count, never from keys; a request to the same website for the page's own text is allowed, seldom; a script that
  has not run is never said to work.

Later the same day, at the owner's word ("asking for approval mid turn is fine"; "it can't just guess at fixes"):

- **A script is tried while the AI works, and approved after** (owner: "don't have approval mid turn but just let it
  do its thing and approve after"; first built as an approval dialog in the middle of the turn, which a hard case
  needed three times in one turn). A script the AI saves starts at once on the tab the turn works in, as a trial
  (`background/scripts.ts` `tryOn`, `index.ts` `tryScript`): nothing is registered with Chrome, so it does not come
  back on a reload, another tab or another day; the page says for a few seconds that a script is being tried. The AI
  is told, with the page's checks, and corrects it in the same turn. The approval dialog is held while the turn runs
  and asks once, for the final text, when it has ended: approved, the script is registered and goes on; Cancel stops
  it and sets it aside. A script that freezes the page is taken out of the design and the page loaded again.
  Which design is on trial on which tab is kept for the browser session (`chrome.storage.session`), because Chrome
  may stop and start the background while a trial runs and Cancel must still find the page; a tab that loads anew or
  closes has no trial any more; a design tried on a second tab is stopped on the first; a design set aside while its
  trial was being started is stopped as soon as it has started; a single-page site moving to a page the design does
  not belong on stops the trial there (all from two Codex reviews, 2026-12-26).
- **What the script logs comes back to the AI.** Inside the script `console` is the wrapper's: the last eight lines,
  short, are kept on the page (a `meta` in the head) and said in the checks ("It logged (last lines): …"). The
  instructions tell the AI to log what its script finds and read that before it builds on it, and to say when
  something would take the site's own code.
- **The dialog says what this change does.** `script_change` (one sentence, with a changed script) is kept as
  `DesignScript.change` and shown as "What changed" when the script takes the place of an approved one. The dialog is
  three short parts: what it does or what changed; one line with where it runs, any web addresses, the caution and
  the link to the script; the two buttons.
- **A script that freezes the page.** Seen: an observer on the whole page whose work wrote into the page, without end.
  Inside the script `MutationObserver` is the wrapper's too: one that runs more than 300 times in a second is
  disconnected and counted as the script's error. The page's checks give up after 15 seconds and say the page is
  frozen; right after an approval, a page that no longer answers has its script switched off and is loaded again.

- **Several named scripts in one design** (owner: "do multiple scripts but only the one switch to turn them off.
  review can divide the scripts into sections but just still shows them all on one page"). A design's scripts are
  ONE text, each script after a line `//#ww-script: name | what it does` (`theme-core/src/script.ts` `scriptParts`,
  `joinScripts`, `scriptSections`). So approval (one fingerprint), the one off switch, versions, sharing and the
  review go on as they were, and whoever reads the text sees the sections; the moderators' page and a theme's public
  page show each script under its name, on the one page. The AI sends one script at a time (`script_name`, `script`,
  `script_about`): `shared/script.ts` `withSaid` adds, replaces or takes away that one and leaves the others, with
  the one worked on first (it is what the user sees first when asked to approve). Each runs by itself: one that
  throws leaves the others running. (A syntax error is another matter: the text is one program to Chrome, so none
  of it starts. Chrome gives no message, but the wrapper says how it ended and a trial that hears nothing tells the
  AI "The script did NOT start: its text cannot be read as JavaScript", which holds the turn open for the correction.)
  Together a design's scripts may be 60,000 characters: one that would go over is not taken (cut at the limit, a
  script the design has would end in the middle), and the AI, or Edit Mode's reply, says so. A text with no section line is one script, "main".
- **More tries while a script is tried** (`SCRIPT_TRIES` = 5 against 3): a script is put right one step at a time.
- **Site notes** (`background/siteNotes.ts`; owner: "in the prompt include a site specific notes section at the
  end"): what is known about one website that the AI cannot see from the page, checked by hand, said as the last
  section of a request's instructions and only on that website. Google Docs has them (the document's text from Docs'
  own function when the site's own code is allowed; else where its own word count shows and how a script switches it
  on; why the plain text is not that count). With them the cheapest model tried, which had declined the word count before, built it for three cents
  and matched Docs' own number in one of two runs.

Measured on Google Docs: the plain text is not Docs' own count (list markers are words in it: 172 against Docs' 166
on the test Doc). Docs' own number is in Tools > Word count and in its pill ("Display word count while typing"), which
a script can switch on with clicks of its own. The pill followed an edit by 0.1 to 0.3 seconds when measured again
(ten words typed by keys, three inserted with no key press, undo); one earlier measurement of 2.7 seconds did not
repeat, and "Docs' counter runs three seconds behind" was taken out of the site notes.

The text itself is in the page's memory (checked by hand, 2026-12-26, `scripts/e2e/docs-probe-text.mjs`; the owner's
question "isn't the best way direct access to the underlying data?"). Docs has a function of its own for extensions,
`window._docs_annotate_getAnnotatedText(id)`: it answered with no id at all, a promise of an object whose `getText()`
is the whole text as it is at that moment (933 characters; the answer is live and asking again takes 0.2 ms). It is
seen only by a script that runs inside the site's own code ("Use site's own code", unticked unless the user ticks it).
But the text is not the count. Words counted from it by white space were Docs' number on the document as it stood
(168 = dialog 168 = pill 168), and a first version of the notes said to count that way; the recommended model did
exactly that in a real chat (helium-11) and came out one word short (173 where Docs said 174), because the run had
typed "from.zebra". Docs counts by rules of its own, measured token by token (`scripts/e2e/docs-probe-count-rule.mjs`): two
words each for "aa.bb", "aa,bb", "aa/bb", "aa:bb", "3.5", "1,000", "aa(bb)"; three for "www.site.com"; one for
"aa-bb", "aa'bb", "aa_bb"; none for a lone "-" or "&". So the notes now say: Docs' number comes from Docs' counter
(exact by its nature, 0.1 to 0.3 s behind), never from words counted by the script; the text function is for when
the text itself is wanted. The same text is also reachable by walking the page's
objects from a listener list (`closure_lm_<number>.listeners.resize.7.handler.O.Ka.D.jb.Wa.D`, found in 0.2 s by a
phrase of it), but its names are minified and the number changes on each load: not something to build on. Not
checked: a long document, one with footnotes or headers (Docs leaves those out of its count), another account.

Why the counter was not always switched on at the first try (two real runs, helium-10 and helium-12, found by
reading what the AI sent): its first script made the clicks with no place (`clientX`/`clientY` left out, so every
click at 0,0). Docs then opens the Tools menu, the item is found and clicked, and nothing happens: Docs ignores a menu
item clicked at the same point as the click that opened the menu. The menu stays open, and the next version's click
on Tools closes it. Shown by hand (`scripts/e2e/docs-probe-clicks.mjs`): no place, no dialog and the menu left open;
places, or looking for the item before clicking Tools, the dialog every time (it opens within 0.1 s, on a page just
loaded too). The last script of the failing turn worked as an approved script on a new load: it had the places, and
failed on trial only because the version before it had left the menu open. The notes now say both.
The document's text can be had from the site's own address for it
(`/document/d/<id>/export?format=txt`), which follows typing, pasting and deleting within a second or two and needs
neither the word count pill nor "Use site's own code". Docs answers about four such requests in ten seconds and then
refuses (429) for some seconds. `window.DOCS_modelChunk` is gone once the page has loaded.

## Checks

`scripts/e2e/docs-script-chat.mjs` (that chat again with a real AI: theme, fireflies on typing, word count widget,
draggable; what the checks still find after each turn), `docs-widget-edits.mjs` (a saved run's widget against words
pasted and a paragraph deleted, no AI), `widget-chat.mjs` (a widget asked for on another website and then used:
`--case wiki-visits`, `--case youtube-time`),
`scripts/e2e/scripts.mjs` (engine), `script-reach.mjs` (what a script can reach), `script-var-cost.mjs`, `pinned.mjs`,
`js-run.mjs` (a real request, the dialog, the page's cost), `js-resize.mjs`, `editor-script.mjs` (Edit Mode's AI: a real
request, the dialog, the effect, a second named script beside it, taking one away, then the other, unticked), `picture-script.mjs` (the illustrator's own script for a picture), `script-review-real.ts` (the real reviewer),
`tests/theme-script-review.test.ts` (the sharing pipeline).
