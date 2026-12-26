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
shows every line, and asks for a tick. Installing gives the look at once; the script comes unapproved and waits for that
person's own approval in the panel (the approval dialog), and a preview shows the look only.

## Owner's to-do before this is live

- Nothing to set for the AI review: it uses the existing `OPENAI_KEY` (owner, 2026-12-26). It starts working when the
  website's functions are next deployed.
- Terms, privacy policy and the store listing: say that themes may contain JavaScript, what it can do (read and change the
  page, use the network as the page can), that each script is shown and approved before it runs, and that no script is
  guaranteed safe. In the store's permission justification, name `userScripts` and its purpose.
- Store risk to weigh: Google's remote-code policy names the User Scripts API as the allowed route "for code provided by the
  user" and says other uses may be rejected. usermods is published with the same design; that is no guarantee.
- A revoked script and copies already installed (owner, 2026-12-26): revoking is the administrators' and only stops the
  website from handing that script out. A copy someone installed before is theirs and is left alone (they can switch
  the script or the theme off); installing the theme again brings what the website offers then.

## Checks

`scripts/e2e/scripts.mjs` (engine), `script-reach.mjs` (what a script can reach), `script-var-cost.mjs`, `pinned.mjs`,
`js-run.mjs` (a real request, the dialog, the page's cost), `js-resize.mjs`, `editor-script.mjs` (Edit Mode's AI: a real
request, the dialog, the effect, taking it away, unticked), `picture-script.mjs` (the illustrator's own script for a picture), `script-review-real.ts` (the real reviewer),
`tests/theme-script-review.test.ts` (the sharing pipeline).
