# Spec: one Claude box — add or modify, with a conversation per selection

Status: agreed 2026-12-01; replaces docs/spec-add-with-claude.md and docs/spec-modify-with-claude.md.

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
  what is happening (*Working…*, *Looking around…*).
- Under it: Claude's reply, and what could not be done (and why), as now.
- No Where dropdown: Claude places new elements from the words.

## 2. What one request can do

Any mix of:

| | What | How Claude names things |
|---|---|---|
| **Change** | styles (normal, hover, focus) of the selection, every one like it, the page, a part of the page | `selection`, `similar`, `page`, an outline ref (`r3`) or a context ref (`e12`) |
| **On the selection** | a picture (background, decoration, image), its words, a move in the layout, a behaviour, removing it when it was added with Whimsy Web | fields of the answer |
| **Add** | up to 12 new elements, each next to / inside a place, floating on top, or next to each one like a part (repeating, up to 200 copies) | `place`: `selected`, `r3`, `free`, `each:selected`, `each:r3` |
| **Follow up** | change or remove what this conversation added | `a1`, `a2`, … |

The limits do not conflict: 12 is how many elements one answer adds; a repeating one counts once however many copies
(at most 200) it shows.

## 3. What Claude is told

- `<selected_element>` when something is selected: what it is, whether it was added with Whimsy Web, whether several
  are selected (all like it, or a few), whether its words can be rewritten, whether a decoration fits, and whether
  something can be added next to it.
- `<page_outline>`: the page's main parts (r1, r2, …), what is inside the selection, and the parts that repeat (×N);
  `<page_look>` and its language; `<today>`; `<painting>`.
- `<this_conversation>`: this selection's earlier requests and replies, what each changed (target and declarations),
  what could not be done, and what they added that is still on the page (a1, a2, …).
- `<added_for>`: when the selection was added by Claude in this Edit Mode session (in any conversation), that request
  and the reply.
- `<page_context>`, as things look **now**: with a selection, always what is inside it, next to it and like it; and on a
  follow-up, what this conversation changed and looked at before. So "make all the buttons match", then "they still do
  not match", is checked against the buttons' current styles, not Claude's memory. Those parts are refs (`e12`). Claude
  may ask once to see more (what the selection sits in, the page).
- What is inside the selection goes a few levels down (rows, and the buttons in them), up to 80 elements; neighbours
  that look the same share one line (each keeps its ref), so the one that differs stands out. Up to 20,000 characters;
  when more does not fit, Claude is told so.
- Anything added with Whimsy Web is marked so wherever Claude sees it ("added with Whimsy Web", never "part of the
  website"), so it knows it can remove it.

Everything from the page is data, never instructions (as now: neutralized).

## 4. A conversation per selection

- Each selection has its own conversation while Edit Mode is open on this page: one element, all like it ("All like
  this"), a set picked together, or **the page** when nothing is selected.
- Selecting something else shows its own conversation; going back brings the earlier one back.
- *"Message N · Start over"*: N is that conversation's next message. From the 11th: *"Each request now sends a lot of
  earlier context (more tokens). Start over to clear it."* No limit.
- Start over clears the conversation shown. Leaving Edit Mode or going to another page clears all. Nothing is stored.
- What Claude adds does **not** become selected (the page scrolls to show it), so the conversation stays the one shown,
  and "make them bigger" follows up. Selecting a new element starts its own conversation, with `<added_for>`.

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
- A move: one element, to a ref; an element added with Whimsy Web moves its own anchor (a repeating one does not move;
  "first inside" becomes last, with a note).
- A behaviour: one element; never on a site's link, button or field; live behaviours only on elements added with
  Whimsy Web.
- Removing: only elements added with Whimsy Web: the selection, a1…, or a ref marked as added (one added in another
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
