# Spec: one Claude agent for the chat and the Add or modify box

Status: agreed 2026-12-02 (one agent, two entry points; Polish becomes a hint; Intensity is a style hint and the
pictures switch). Builds on docs/spec-claude-box.md, which it extends to the chat.

## Why

The chat runs a fixed pipeline: plan pictures, paint them, write the design, then as many screenshot reviews as the
Polish setting says, then pick the best version. Claude cannot look at anything it was not sent, cannot check its work
unless Polish asked for it, and its instructions cap it ("CSS under ~25,000 characters", "keep ops few", picture
counts). The Add or modify box now lets Claude look, act and check on its own. The two should be one agent: the same
tools, the same instructions, the same loop. They differ only in what Claude starts with.

## 1. The agent

- **Claude decides** what to look at, what to change, and whether to check and refine. No limits on how many lookups,
  changes or checks; no caps written into its instructions.
- **No JavaScript of its own.** It can use every built-in behaviour (links, toggles, countdowns, …), which are the only
  code that runs.
- **Cost is told, not capped.** Its instructions say what costs money (each step re-reads the conversation, mostly
  from the cache; screenshots by their size; painted pictures most of all), and each step says how many tokens the
  request has used so far. The person sees the count and can Stop at any time.

## 2. Tools

Look (answered by the page, in or out of Edit Mode):

| Tool | What it gives |
|---|---|
| `outline` | The tree of any part (`&` the selection, any selector, a ref), children before grandchildren, alike siblings on one line |
| `inspect` | Attributes, styles now, ::before / ::after, Web Whimsy's rules on it, the site's own rules (states first) |
| `screenshot` | The selection, any part, the window, or the whole page further down; cropped and sized by content |
| `around` | What the selection sits in, next to it, like it, the page; with refs |
| `design` | The Web Whimsy design on the page: its layers (a chat's theme, the editor's element edits, Claude's own) and their CSS, searched or read in parts |
| `interact` | Point at (hover), focus or scroll to something, like a person; the page shows that look (its own and Web Whimsy's) and the person sees a dashed outline with "✦ Claude is pointing here". `leave`, or the end of the request, puts it back |

Selectors in lookups: `&` is the selection; one without `&` is anywhere on the page; or a ref.

Change (one call, `edit_page`, applied at once, one undo step):

| Part | What |
|---|---|
| `rules` | CSS rules for any target: the selection (`&`), the page (`&` is its body: anything on it), every one like it, a ref. States, ::before / ::after. A rule replaces the one with the same target and selector; empty declarations remove it; others stay |
| `keyframes` | Animations the rules use, per target (played only without reduced motion) |
| `changes` | Simple declarations for a whole element (normal, hover, focus) |
| `selection` | Its picture, words, move, behaviour, removal |
| `elements` / `update` / `remove` | New elements anywhere (repeating next to each one like a part), changes to and removal of what was added |
| `pictures` | Drawn as SVG |

Pictures:

| Tool | What |
|---|---|
| `paint_picture` | Only when painted pictures are allowed: the image model paints it, Claude sees it, then uses it by id |

After each `edit_page` Claude gets a screenshot of what it changed, and decides whether to refine or end.

## 2a. What the person sees

- The Add or modify box looks like the chat: the same bubbles, the same composer (Send, and Stop while it works).
- While Claude works, its bubble says what it is doing in its own few words (every tool call carries them: "Checking the chips", "Trying the hover look"), with the dots and the tokens used so far. Each finished message shows the tokens it used.
- What Claude tries on the page shows on the page (section 2), and the selection stays as it is until it is done.

## 2b. One design layer

The chat and Edit Mode change the same design. The chat is shown the element edits as CSS, now including the rules and
animations Claude made in Edit Mode; the box reads the whole design with `design`, and `inspect` tells the design's
rules ("[Web Whimsy design]") from the site's.

## 3. Two entry points

- **Add or modify box** (Edit Mode): starts with the selection, its outline and a screenshot, the page outline, and
  the conversation. Changes go into the design's element edits through the panel (undo with the editor's Undo).
- **Chat**: starts with the page outline, the person's screenshot or references, the current design, Intensity and
  Polish as hints. Changes go into the same design; the reply is one chat version (undo: back one version).

Both write the same things (element edits with rules), so either can change what the other made.

## 4. Settings become hints

- **Polish**: removed 2026-12-03. Every user wants a polished result, so Claude is told that outcome and decides itself when and how much to look (screenshots of the view or of parts, trying hover looks).
  Quick costs less but is not capped.
- **Intensity** (Subtle / Themed / Bold, since 2026-12-03): how far the redesign goes. Every prompt explains all three; the one the user chose is said last. Chosen at the start of a chat.
- **Allow images** (per message, needs an OpenAI key): painted pictures are allowed; whether to paint any, and how many, is Claude's call at every level.
  Claude chooses how many to paint.

## 5. Phases

1. **The box gets the full toolkit** (done 2026-12-02): rules and keyframes on any target, so the box can change
   anything on the page; `interact`, `design`, page-wide selectors and refs in every lookup; `paint_picture` with the
   result shown to Claude; the cost note and the running token count; the live status bubble and the chat's look; the
   chat seeing Edit Mode's rules; the written caps gone (ceilings against runaway answers stay in the code only).
2. **The chat uses the agent** (done 2026-12-02, Claude models): the loop runs in the background (src/background/agent.ts);
   the page script answers its lookups (`ww:look`, also outside Edit Mode); `paint_picture` paints and shows each picture
   (used by its token); the first `submit_design` is saved as the turn, and the same conversation goes on: Claude may
   check the page and submit again (each saved as that turn's version, never over a change made meanwhile; the same
   design submitted twice ends it). Polish is a hint in its instructions; Intensity still sets the design rules and
   whether it may paint. The written limits (CSS size, few ops) are gone; the cost note and token count are there.
   OpenAI models keep the old single-call path.
3. **Tidy up** (done 2026-12-02): the tools both use live in src/background/agentTools.ts (with the tool-results
   message, so both loops answer Claude the same way); the chat's old pipeline is gone (plan_artwork, the review passes,
   pick-best; src/background/polish.ts became src/background/versions.ts, only the version saving the check uses); the
   "come back to finish the review" notice and Skip review are gone; Polish hints in the panel say what each level
   asks of Claude; the box spec points here.

## 6. Cheaper, sturdier, dependable first (2026-12-18)

Measured on Gemini 3.8 Flash through our server (six designs: Wikipedia, YouTube, GitHub x two prompts, Themed): a
design cost $0.085 in 9.8 requests and 100 seconds on average, 45% of it after the first save. The design engine (docs/engine) is
parked; what worked in it was brought here. What changed, and why:

- **What the model is told about the page** (src/content/extract.ts). Besides the layout and the outline:
  - *The site's own colour variables* (tokens.ts): the variables its main parts are coloured through, with what each
    colours. The instructions say to start the palette there: one rule recolours every part that uses the variable,
    also on other pages and in parts the model never saw. This is what makes a whole page match.
  - *The page's parts*: groups of alike elements (the engine's scene, plus the items a page repeats), each with the
    selector that finds them all, chosen to hold when the site is rebuilt (sturdy.ts).
  - *Names that last*: wherever the model is shown an element (the outline, the lookups), a build's hashes are left
    out: `.video-card` stays, `Header_title__a1b2c` is shown as `[class*="Header_title__"]`, `bMdVsj` not at all.
  - The outline leaves out what the site keeps out of the page (display: none), so it reaches the real content.
- **Fewer requests.** The first request carries a screenshot of the window, and so does the answer to every save, so
  no request is spent asking for a look (the "look at your work before you finish" rule is met by that picture).
  Fixes after the first save are `change: "edit"` with only the rules that change. A fix marked `last: true` ends the
  turn with its reply when the page's checks find nothing (no request to say goodbye).
- **A first design is dependable, a follow-up attempts whatever is asked.** The first design of a conversation is
  told so (FIRST_PASS), and keeps the page's light or dark unless the request names the other (`firstDirection`:
  decided in code from the request's words). A follow-up is told the opposite (LATER_PASS): any direction, however bold.
- **No longer required**: a drawn picture in every design, motion at Bold (both are suggestions now).
- **With no AI** (free, on every design, also the ones in the library):
  - `src/content/scheme.ts`: when a design turns a light page dark (or the reverse), the browser is told
    (`color-scheme`), so scroll bars and the insides of fields follow. Scroll bar colours themselves are never set:
    that would bring back scroll bars a site hides on purpose.
  - `src/content/logo.ts`: the site's logo against what is behind it, pictures and drawn (SVG) logos; a lost logo is
    in the page's checks the model reads after each save.
  - Readability: text over a gradient that is nearly one colour is judged (and corrected) like text over a plain
    colour; it used to be skipped.

Tools for this work: `scripts/e2e/live.mjs --online --pipeline classic` (a real design through our server, signed in
from `%USERPROFILE%\.webwhimsy\account.txt`), `scripts/e2e/cost-breakdown.mjs` (where a run's money went, request by
request), `scripts/e2e/context.mjs` (what the model is told about a page; free), `scripts/e2e/cache-probe.mjs`.

Known and open: Gemini's automatic caching only works inside one conversation, so the first request of every turn
pays full price for the instructions and tools (about 8,500 tokens, 0.6 cents); a cache kept on our server for them
would save that on every turn but costs a little per hour, so it pays only with steady use. A follow-up turn costs
about as much as a first design.

Second round the same day (follow-ups, page speed, painted pictures):

- **Quick corrections.** A follow-up edit the model marks `last: true` ends the turn at once when the page's checks
  find nothing (index.ts agentCheck): a small correction is one request, 12 to 30 seconds, 1 to 3 cents. Measured
  on YouTube and GitHub: every correction asked for was made; one left a blemish the quick ending did not catch.
- **`inspect` answers are shorter.** Alike elements share most of their rules: each rule is written out once
  ("the same 14 as listed above"), a rule for everything on the page ("*") is left out, and a long rule is cut at
  400 characters. An answer was about 10,000 tokens on GitHub, the largest cost in a follow-up.
- **Page speed** (src/content/popups.ts). The pop-up colour check looked the whole page over on every change the site
  made and every mouse movement: 500 to 700 ms of the extension's 760 to 1,070 ms on YouTube (a load and 8 scrolls).
  It now looks at what a change itself brings at once, and over the whole page at most four times a second while the
  person is doing something, once a second otherwise: 383 and 498 ms. The video-player code was never the cost
  (35 to 80 ms; under 1 ms per restyle for the part it adds to each rule). Measured with
  `website-design-themes/_tools/ext-perf.mjs --run bench-out/live/<run> [--url <page>]` and `rule-cost.mjs`.
- **Painted pictures** (the "allow images" box). A ticked box means a new design has at least one painted picture;
  small accents (80 to 140px cut-outs) are preferred over one large picture; at Bold a painted picture moves gently
  as a whole (transform and opacity only). About 1.5 cents a picture. At Bold the page is expected to feel alive
  (a scene, a few things that move), worded as an expectation, not sent back when missing. Open: no check yet for a
  picture lying over content (the engine's `wordsUnder` / `roomInCorners` could be brought over).
- **A picture over the page's words** (src/content/overlap.ts, shared with the engine's quality checks). The design's
  own pictures placed over the page (an element it inserted, or a ::before / ::after with a picture, placed by
  position; not a backdrop behind the page) are asked what lies beneath them, point by point; one over words or a
  logo is in the page's checks with the words, and for a floating one the corners of the window measured empty and how
  wide a picture fits there. It runs only when the checks are asked for (after a save), never on a page load: about
  10 to 20 ms, about 120 ms when a fault is found. Real-browser test: `node scripts/e2e/overlap.mjs`.
- **Ultra** (level 4, shared/types.ts `ULTRA_LEVEL`). Beside the three levels in the panel, small and quiet, with the
  hint "Warning: this may use a lot of tokens". Its instructions: everything Bold is, taken as far as it goes (a full
  scene, several pictures, motion in many places, a recomposed layout, a treatment for every kind of part, several
  rounds of looking and refining). The caution of a first design and the "keep the page light or dark" line do not
  apply to it. A number out of range never becomes Ultra (`clampLevel`: 9 is Bold).
- **Words straight on a busy picture** (src/content/bareText.ts). The first Ultra designs put a scene behind the page
  and left the page's own boxes see-through: fish through the article, a turtle behind a button. Nothing is over the
  words, so the check above says nothing, and the readability check cannot judge text with a picture behind it. This
  one asks each text in the window what is behind it; those with no backing of their own before a picture are
  counted, and the picture is drawn small off the page to tell a busy scene from a quiet texture (dots, paper grain),
  which words sit on happily. Six or more such texts on a busy picture are one line in the page's checks, with the
  parts they are in and the fix (a see-through backing just around the text). The checks answer a moment later for
  it (the picture has to load): about 30 to 60 ms in all.
- **Ultra goes further than Bold.** Its brief (ULTRA_PASS) says so, the answer to its first save asks for a few
  rounds of taking it further, and a change may be marked `last` only after two of them.

## 7. A design shown while it is written (2026-12-18)

Until now the page did not change until a whole design was written and saved: about 40 seconds of nothing on Gemini.
Now the page starts changing within seconds, and the chat says what is being worked on, at no extra cost in tokens.

- **How.** The chat's AI writes a design's CSS as plain text in its reply, between `<css>` and `</css>`, and then
  calls submit_design with css left empty (src/background/liveCss.ts; the agent loop takes what was written as the
  submission's CSS). Text arrives piece by piece from every model. As it comes, the rules that are whole so far go to
  the page a few times a second (`ww:live`, a style of its own after every design's, compiled like a saved design:
  sanitised, clear of video players), and it goes away when the design is saved and shows itself, or when the turn
  ends any other way.
- **Why text and not the tool call.** Measured with scripts/e2e/gemini-stream-probe.mjs: Gemini delivers a tool
  call's arguments in one lump at the end, also when streaming and also when asked to stream them. Its text streams
  from about one second in. Written as text the CSS also needs no escaping, so it is about 10% fewer output tokens.
- **What the chat shows.** The model starts each group of rules with a short comment ("Video cards", "Search box");
  the latest one is the progress line (`workingOn`). No words of its own are spent on it.
- **Order.** A new design is written and submitted before anything is drawn or painted (pictures come next, with an
  edit), and within it the page's colours and the site's colour variables come first: the first visible change is
  the palette.
- **Through our server.** `/ai/gemini` with `stream: true` passes Google's stream through and is billed from the
  usage its pieces report (GeminiUsageReader); Claude's route already streamed.
- **Guards.** CSS written without the call: asked once to submit. A submission that claims a design (its checklist)
  with no CSS at all: sent back once.
- **Haiku thinks at low effort in the chat's loop** (providers.ts `turnEffort`): at medium it thought for 19 of 28
  seconds before writing a word.

Measured (one run each, Themed, "enchanted forest"): Gemini 3.8 Flash on YouTube: first change 5.3 s, saved design
20.7 s, turn 38.5 s, $0.040. Haiku 5.5 on Wikipedia: first change 8.8 s, saved 19.7 s, turn 28.9 s, $0.0034.

Models on the same six designs (before the live change): Gemini 3.8 Flash $0.045, 58 s, 3.5 requests, draws
pictures; Sonnet 5.5 $0.040, 20 s, 2 requests, no pictures; Haiku 5.5 $0.0045, 33 s, 2 requests, no pictures. None
broke a page. The Claude models take "pictures are a suggestion" at its word.

## 8. Pictures by the illustrator, and logos put right by the page (2026-12-18)

**Pictures.** A designer model asked to draw inside its own reply draws poorly or not at all (Haiku used the picture
tool in 1 of 20 designs and wrote small SVGs into the CSS; Gemini drew well but spent 3 cents and 45 seconds on it).
The same models draw well when a picture gets a request of its own (`scripts/e2e/illustrator-probe.mjs`: Haiku about
a quarter of a cent and 20 seconds, on a par with Sonnet at 3 to 4 cents). So:

- Before its `<css>`, the designer names each picture on a line: `<picture name="seabed" w="1200" h="180">what it
  shows, with colours</picture>`, and uses it by name, `url("ww-picture:seabed")` in the CSS or an insert op with
  `svg: "ww-picture:seabed"` (`liveCss.ts` `picturesWritten`).
- The moment a line is whole, the illustrator starts on it (`AgentSetup.picture`, `startEarly` in anthropic.ts), so
  it is drawn while the CSS is still being written. `declaredPictures` puts the drawn pictures where the names are
  before the design is saved; a name nothing drew shows nothing. At most 4 a submission.
- The illustrator is `ILLUSTRATOR_MODEL`, Sonnet 5.5 at low effort (about 3 cents and 20 seconds a picture), wherever
  Claude can be reached, whatever model designs; otherwise the design's own model. The owner judged the three models'
  drawings side by side and only Sonnet's were good enough (Haiku: a quarter of a cent, too plain; Gemini: the same
  price as Sonnet, twice the time, murky). Low effort draws the same as medium for about 15% less.
- A picture's name lasts the whole turn: one named in the first reply and placed by a later edit is found
  (`declaredPictures` looks the name up among the turn's pictures). Its instructions are the engine's (`DRAW_SYSTEM`, `drawRequest`). The picture tool has the
  same thing as `describe`.
- With the painted-pictures box ticked, named pictures go to the image model instead (`pictureCall`): up to 400px a
  cut-out, larger a painted rectangle; a painted one goes into an insert op as an img.
- A picture gets a place of its own (a band at the top of the main content). After the save, a design from Themed up
  with no picture is told one is expected, and a measured fault it ends on without trying (a check's fault line, a
  background picture that shows under 15%) is sent back once (`faultsIn`): fix it, do not offer to.

**CSS that must not be lost** (agent.ts): CSS written as text is the submission's CSS unless the call's own css field
is longer (a model put one line of brief there); CSS written in a reply that does not submit (alone, or beside other
calls) is kept for the submission that follows (`owed`).

**Logos** (content/logo.ts). Asked to fix a logo lost on a dark bar, a model puts a pale card behind it or turns all
of it white. Now the page does it (`fixLogos`, after a design is applied and before the checks are read): a drawn
logo's grey or black shapes that are lost are made light (its coloured mark stays), a one-colour picture is turned
over; nothing gets a backing. A logo the site does not name is found as the picture in the header's link home. The
prompt says the logo is left alone; only what cannot be put right this way is reported, with no card suggested.

## 9. The person chooses the models (2026-12-19)

Owner's decision after the model comparison (seven models as illustrator on five subjects, eight as designer on three
sites; report https://claude.ai/artifact/Jy1NaSN4vEXJ1rBfZizvVM): the choice of models is the product's advantage, so
people pick the designer and the illustrator themselves. Only a model that failed in testing is left out.

- **The lists** are `DESIGNER_MODELS` and `ART_MODELS` in `src/shared/types.ts`, each entry with the word shown beside
  its name ("Gemini Helium (recommended)"). The first of each is the default: Helium designs, GPT-6.2 Sol draws
  (measured together: about 12 cents and 75 seconds a design). `settings.model` is the designer, `settings.artModel`
  the illustrator. A model saved as "Web Whimsy chooses" from before is read as the recommended designer; the model
  no longer hands a request over to another one.
- **Thinking** (`settings.thinking`, a `ThinkingPlan`): low, medium or high for the designer and for the illustrator
  at each intensity level; low at Subtle, Themed and Bold, medium at Ultra unless changed (Settings, AI models,
  Advanced). It goes out as Claude's effort, Gemini's thinking level or OpenAI's reasoning effort. Only low was
  measured; thinking is paid for as output.
- **OpenAI models** run the whole workflow through `src/background/openaiTurn.ts` (the Responses API; a reply's own
  items, with its sealed reasoning, go back unchanged). Signed in, they go through our server's `/ai/openai`
  (`server/src/core/ai.ts` `cleanOpenAI`, `openai`): only our own functions as tools, only pictures as bytes, nothing
  stored at OpenAI, billed by OpenAI's own count (cache reads and writes are inside its input count).
- **A design still waits for its pictures** (owner: otherwise people would think it broken). Nothing asks the person to
  stay on the tab: the design is saved whichever tab is in front, and the look that checks it waits for the tab
  (`waitInFront`), saying "Resuming visual checks" when it goes on.
- **A picture a design inserts is never one of a row's columns** (`outOfRows` in `src/content/apply.ts`): asked for
  inside a flex row or a grid of columns, it goes just before that row. A banner put first in YouTube's two-column
  results row had pushed every result off the screen.
- **Adapt to this site / this page** (the Library: the row's menu, and quick buttons under a design that is on). The
  AI gives where the person is the look of a design they have for another page: `ww:generate` with `adapt`, the theme
  as the brief (`adaptNote`: its CSS is a reference, never rules to copy), at the theme's own intensity, its pictures
  offered for reuse (recommended; the designer decides). A theme from another site becomes this whole site's design,
  one of the same site this page's. Measured: a Wikipedia design adapted to GitHub in 24 seconds for under half a cent
  on Haiku, with the picture reused.
