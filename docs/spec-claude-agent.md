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
| `tour` | The chat: every screen of the page, top to bottom (up to 6), then back to where the person was |
| `measure` | The chat: the size, place and computed CSS of everything a selector finds |
| `try` | The chat: CSS on the page without saving it, with a screenshot; gone when a design is saved or the request ends |
| `film` | The chat: something moving, as stills at chosen moments (as the page loads, pointed at, or always) |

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
