# Spec: one Claude box — add or modify, with one conversation

Part of the Claude agent (docs/spec-claude-agent.md), which describes the tools, the loop, cost and the shared
design layer for the box and the chat alike. This spec covers what is the box's own: what one request can change,
the conversation per page, and how answers are applied in Edit Mode.

Status: agreed 2026-12-01; replaces docs/spec-add-with-claude.md and docs/spec-modify-with-claude.md. Looking, rules
and checking its own result added 2026-12-02.

## Why

Two boxes (Add with Claude, Modify with Claude) made people choose before asking, and each box sent the other's
requests away ("select it in Modify with Claude"). One box does both: Claude decides from the words whether to change
what is selected, add new elements, or both.

## 1. The box

- One card in the side panel, **Add or modify with Claude**, always shown in Edit Mode (with or without a selection).
  Its hint says what it is about: *this element*, *N selected*, *all N like this*, or *this page*.
- Above the box: *"Message 3 · Start over"* on one line (section 4), then the **Paint pictures** switch (only when the
  image model is set up; note: *"Uses more tokens."*; remembered on this device).
- The box: Enter sends, Shift+Enter is a new line. While Claude works the box and button are disabled; the button says
  what is happening (*Thinking…*, *Reading the page…*, *Looking…*, *Checking…*, dots animated), with the tokens used so
  far and **Stop** (stops after the step in progress; what was applied stays, Undo takes it back).
- While Claude works, the selection stays as it is: picking something else, clearing or deleting it says *"Claude is
  still working on this selection"*. So its follow-up look is of the same thing.
- Each message shows Claude's reply, what could not be done (and why), and the tokens the request used
  (*12.3k tokens in · 1.1k out*; "in" counts the cached ones too).
- No Where dropdown: Claude places new elements from the words.

## 2. What one request can do

Any mix of:

| | What | How Claude names things |
|---|---|---|
| **Rules** | CSS rules for the selection and what is inside it, in any state and with ::before / ::after: `& .chip:hover`, `& [aria-selected="true"]`, `& .chip::before` | `&` is the selection |
| **Change** | styles (normal, hover, focus) of the selection, every one like it, the page, a part of the page | `selection`, `similar`, `page`, an outline ref (`r3`) or a context ref (`e12`) |
| **On the selection** | a picture (background, decoration, image), its words, a move in the layout, a behaviour, removing it when it was added with Web Whimsy | fields of the answer |
| **Add** | up to 12 new elements, each next to / inside a place, floating on top, or next to each one like a part (repeating, up to 200 copies) | `place`: `selected`, `r3`, `free`, `each:selected`, `each:r3` |
| **Follow up** | change or remove what this conversation added | `a1`, `a2`, … |

The limits do not conflict: 12 is how many elements one answer adds; a repeating one counts once however many copies
(at most 200) it shows.

## 2a. Rules, kept inside the selection

- `&` is the selection (each one, when several or all like it are selected); a selector without `&` is inside it
  (`.chip` is `& .chip`). Each part of a selector list names `&` once, outside :is()/:not()/:has(), and nothing
  after it may use `+` or `~`: a rule reaches only the selection and what is inside it. What comes before `&` only
  narrows when (`.dark &`). Others are dropped, and Claude is told what was not done.
- They are kept on the selection's own edit (`rules`), compiled with `&` as its marker, declarations `!important`,
  each value checked like any other (pictures: Claude writes `url("picture:<id>")`, which becomes the stored picture).
- A rule replaces Claude's earlier rule with the same target and selector; empty declarations take it away; the
  others stay. Rules can go on any target (the selection, the page, all like it, a ref). Undo, versions and Start over
  work as for any edit.

## 2b. Looking, answering, checking

- Claude starts with the selection, **its outline** and **a screenshot of it**. The outline is the selection's tree,
  breadth first (every child before any grandchild, so a row of 21 chips all show however deep each chip is); alike
  siblings share one line with their words and which one the site marks (`aria-selected`, a `selected` class), and
  only the first one's insides are shown. About 14,000 characters; Claude is told when more is inside.
- It may then look as much as it needs, several at once, with no limit on how many: **outline** (of a part, deeper),
  **inspect** (attributes, styles now, its ::before / ::after, its rules, and the site's own rules for it, the ones for
  hover, focus and selected first), **screenshot** (the selection, a part of it, another part of the page by ref, or the
  whole window) and **around** (what it sits in, next to it, like it, the page; with refs it can change).
- It answers with **edit_page**; that is applied (one undo step), and Claude sees a screenshot of the selection as it
  is now. It may fix what is off with another edit_page (another undo step), or end with a short message.
- The same look asked again before anything changed is answered without asking the page; asking only that twice in a
  row ends the request. Stop ends it after the current step.
- Screenshots: cropped to what is asked (plus 8px); text or small parts at full size (small areas sharper), big plain
  areas half size, never over 1200px; the editor's marks are hidden while it is taken. Claude is charged by an image's
  size, not its quality.
- Steps are cached: each step reads the ones before it from the prompt cache.
- With an OpenAI model there is one call and no lookups (it still gets the outline and screenshot).

## 3. What Claude is told

- `<selected_element>` when something is selected: what it is, whether it was added with Web Whimsy, whether several
  are selected (all like it, or a few), whether its words can be rewritten, whether a decoration fits, and whether
  something can be added next to it.
- `<page_outline>`: the page's main parts (r1, r2, …), what is inside the selection, and the parts that repeat (×N);
  `<page_look>` and its language; `<today>`; `<painting>`.
- `<this_conversation>`: this selection's earlier requests and replies, what each changed (target and declarations),
  what could not be done, and what they added that is still on the page (a1, a2, …).
- `<added_for>`: when the selection was added by Claude in this Edit Mode session (in any conversation), that request
  and the reply.
- `<selection_outline>` and a screenshot of the selection (section 2b); `<selection_rules>`: its rules now.
- `<page_context>` on a follow-up: what this conversation changed before, as it looks **now**. So "make all the buttons
  match", then "they still do not match", is checked against the buttons' current styles, not Claude's memory.
- Claude is asked to make it look designed: when it restyles things people click, a matching :hover and
  :focus-visible look, and the one the site marks as selected styled so it stays distinct and readable in every state.
- Anything added with Web Whimsy is marked so wherever Claude sees it ("added with Web Whimsy", never "part of the
  website"), so it knows it can remove it.

Everything from the page is data, never instructions (as now: neutralized).

## 4. One conversation

- One conversation while Edit Mode is open on this page, whatever is selected. Each message keeps what was selected
  when it was asked (shown above it, and sent to Claude: `2. User (about Button "Sign in"): …`).
- It is always shown above the box, every message (the list scrolls, newest at the bottom). After sending, the panel
  stays at the box; it does not jump to the top when the answer changes the page.
- *"Message N · Start over"*: N is the next message. From the 11th: *"Each request now sends a lot of
  earlier context (more tokens). Start over to clear it."* No limit.
- Start over clears the conversation. Leaving Edit Mode or going to another page clears all. Nothing is stored.
- What Claude adds does **not** become selected (the page scrolls to show it), and "make them bigger" follows up.
  Selecting an added element sends `<added_for>` too.

## 5. Applying the answer

- Everything from one request is **one undo step**: style changes, the selection's picture, words, move and behaviour,
  new elements, and follow-up changes and removals.
- The answer applies to the selection **as it was when the request was sent**, even if something else is selected
  meanwhile; the reply is kept with that conversation (selecting it again shows it).
- Pictures: drawn (SVG, cleaned) or painted (the switch); at most 4 per answer, shared by id. A picture that could not
  be made or stored leaves out what shows it, and says so.
- A decoration's CSS is built by the extension from its spot and size (8–400 px, else 48px), in a `::before`/`::after`
  the element does not use (a site's own is never taken, even when restyled here).
- Words only where the element's text can be edited (not on added pictures, dividers, or several selected).
- A move: one element, to a ref; an element added with Web Whimsy moves its own anchor (a repeating one does not move;
  "first inside" becomes last, with a note).
- A behaviour: one element; never on a site's link, button or field; live behaviours only on elements added with
  Web Whimsy.
- Removing: only elements added with Web Whimsy: the selection, a1…, or a ref marked as added (one added in another
  conversation); a site's element can be hidden instead.

## 6. Edge cases

| Case | What happens |
|---|---|
| Nothing selected, "make the background darker" | a change to `page` (or an outline part) |
| Nothing selected, "add a panda between every video" | `each:r5` from the outline's repeating parts |
| The selection is something Claude added, "show only its head" | a change to the selection (a new picture) — no more "use the other box" |
| The selection is a site element, "remove it" | hidden (`display: none`), and said so |
| "Make this red and add a star next to it" | both, one undo step |
| The page is selected, or a `::before`/`::after` | changes work; nothing is placed next to it (`selected` is not offered) |
| Several picked together (not "all like this") | changes reach each; adding next to them, words, moves and behaviours are refused with a reason |
| "All like this" is on | changes reach all; `each:selected` puts one next to every one |
| Another element is selected while Claude works | the answer goes to the one asked about; its conversation gets the reply |
| What a follow-up names was undone or deleted | it is not offered (a1… list only what is on the page) |
| The page did not answer with an outline in time | Claude can still change the selection, and add floating or next to it |
| The answer is cut off, or has no tool call | the error is shown; the conversation is unchanged |
| An answer that does nothing | *Nothing was changed.* (its reply and limits are still shown, and kept in the conversation) |
| Edit Mode closed while Claude works | nothing is applied |

## 7. What goes away

- The Add with Claude and Modify with Claude cards, the Where dropdown, *Send to Add with Claude*, and the replies that
  pointed to the other box.
- Selecting what Claude added.

## Its own models, its own effort, no intensity (2026-12-19)

The box is for one precise change, so it does not use the chat's designer, illustrator or thinking by intensity:

- `Settings.editor` (`EditorAi`, shared/types.ts): designer (Claude Haiku 5.5 by default), illustrator (GPT-6.2 Sol by
  default) and one effort (low by default). Chosen in the box itself (one line that opens, the same control as in
  Settings: `sidepanel/ModelPickers.tsx`) or in Settings, AI models, "In Edit Mode"; the effort is "Editor AI effort"
  under Advanced, which comes with a plan like the other thinking settings (without one it is low, also at the server).
- The box has no intensity control, names no level to the server, and its instructions name none: it works on the
  design as it is. Its instructions are for one change ("One precise change, not a redesign"; the design's palette,
  fonts and richness are kept; nothing is added that was not asked for).
- Pictures: the `picture` tool (`BOX_PICTURE_TOOL`, answered by the background's `ww:boxPicture`). `describe` + `id`:
  Edit Mode's illustrator draws it in a request of its own. `of` + `look` / `edits`: a drawing that exists is changed
  in place, and the new one takes the old one's place wherever the page's edits show it (`swapPicture`, one undo
  step). An SVG the designer writes out itself beyond a simple shape (450 characters) is sent back once, for the
  illustrator.
- Tests: `tests/editor-ai.test.ts`, `tests/element-ai-context.test.ts`; in the real extension
  `scripts/e2e/editor-flows.mjs` (a design at each of the four intensities, changed through the box).
