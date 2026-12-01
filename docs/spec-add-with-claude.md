# Spec: Add with Claude — several elements, pictures, and repeating

Status: agreed and built 2026-12-01 (all six steps; not yet tried against Claude on a real page).

## Why

Testing Add with Claude showed three gaps:

- "A panda between each button in this header" got one element and the answer "I can only add one element per
  request". The limit comes from Claude's answer having room for one element, not from anything people need.
- Asked for a picture, Claude said it cannot make one and used an emoji. Emoji look different on every device, clash
  with the theme and are rarely what people want.
- On a page that keeps loading content (YouTube, a feed), "a picture between every video" should keep working for the
  videos loaded later, without asking Claude again.

Also, the Where option "Free, where you are looking" is hard to understand.

## 1. Several elements per request

- Claude's answer holds a **list** of elements (up to 12), not one.
- **The 12 counts what Claude writes, not what shows on the page.** A repeating element (section 3) is **one** of
  the 12, however many copies it shows (up to 200 at a time). So "a panda between every video" is one element with,
  say, 24 copies; "a heading, a picture and a button between every video" is three repeating elements. The two
  limits never compete: 12 elements per request, 200 copies per repeating element.
- **One by default.** Claude adds one element unless the request clearly asks for more: "between each button", "three
  cards", "a star next to every heading".
- Each element gets **its own place** (a ref from the page outline and before / after / inside). "Between each button"
  is one element after each button but the last.
- Everything one request adds is **one change**: one undo step, one entry in the version history.
- When several of them show the same picture (section 2), it is **made once** and shared.

## 2. Pictures

Three kinds, and which one is used:

| Kind | What it is | When |
|---|---|---|
| **Drawn** | an SVG Claude writes, in the theme's colours | the default for any picture |
| **Painted** | an image from the image model (the one designs already use) | when the **Paint pictures** switch is on |
| **Emoji** | a character | only when the user asks for an emoji |

### Drawn (SVG by Claude)

- Claude writes the SVG as part of its answer. It is free beyond Claude's answer, sharp at any size, and can use the
  page's colours from `<page_look>`.
- **It is never put into the page as markup.** It is cleaned, stored with the extension like a painted picture (an
  asset token), and shown as a picture (`background-image`). A picture cannot run anything, so the rule that nothing
  Claude writes runs on the page still holds.
- **The cleaner** keeps shapes, paths, text, gradients, patterns, masks, filters, `<style>` with CSS animation, and SMIL
  animation (`<animate>`, `<animateTransform>`, `<animateMotion>`, `<set>`). It removes scripts, event attributes
  (`on…`), `<foreignObject>`, links, and any reference outside the SVG itself (`href`/`xlink:href` other than `#id`,
  `url()` other than `url(#id)`, `@import`). If what remains draws nothing, the picture is dropped and the panel says so.
- **Animation:** Claude decides from the request whether a picture moves; there is no rule either way.
- **Reduced motion** (the system setting people with motion sensitivity turn on): handled by the extension, never
  mentioned to Claude. When the picture is stored, a rule is added inside it that stops its CSS animations for those
  people, and its SMIL animations are shown at their first frame. Everyone else sees it move.
- **Size:** Claude is told to aim for under about 30 KB. That is guidance, not a limit. The only hard limit is a safety
  ceiling of 200 KB, so one picture cannot fill the storage; above it the picture is dropped and the panel says so.

### Painted (image model)

- A switch under Where: **Paint pictures**, with the note *"Uses more tokens."* (no other note). It is remembered.
  It shows only when picture painting is set up in Settings.
- When it is on, Claude does not draw the picture; it describes it (a prompt, a shape, see-through or not), and the
  extension paints it with the image code designs already use, then stores it like any picture.
- A picture shared by several elements (or by a repeating one, section 3) is painted **once**.

### Claude says which kind it made, and offers the other

In its reply, in one short sentence: "I drew it as a simple picture; for something realistic, turn on Paint pictures."
Or, with painting on: "Painted. Turn Paint pictures off for a free drawn version in the theme's colours." Claude
never answers "I cannot make pictures" and never uses an emoji in place of a picture.

## 3. Repeating: "next to each one like it"

### What it is

- One added element that shows **next to every element like a given one**, including the ones the page loads later
  (as you scroll a feed). It is still **one edit**: the extension's existing pattern for "all like this" (a selector
  that matches every element like the selected one) is used as the place, instead of one element.
- The page does the repeating: when new content loads, the editor's existing watch for page changes puts a copy next
  to each new match. **No new request to Claude, and no new picture,** per copy.
- At most 200 copies at a time (the first 200 matches in page order); one undo removes them all. This limit is per
  repeating element and separate from the 12 elements per request (section 1): the repeating element counts once
  there.

### Where it comes from

- **The Where dropdown** gains **"Next to each one like it (repeats)"**. Tooltip: *"One after every element like the
  selected one, also ones the page loads later (as you scroll)."* With a selection it shows how many it matches now:
  "Next to each one like it (24, repeats)". With nothing selected it is greyed out: *"Select one first, e.g. a video."*
- **Claude can also choose it**, by its words, under any Where (section 4).
- **The outline Claude gets marks parts that repeat**, e.g. `[r7] video card ×24 (more load as you scroll)`, using
  what the editor already knows for "Select all 24 like this".

### Grids

On a page laid out as a grid (YouTube's home page), a copy "between" items becomes a tile of its own in the grid.
Claude can instead put a copy **inside** each item (e.g. a small picture in each card's corner, `inside` + its own CSS),
and its reply says which it did.

### "Every 5th"

Supported as "about every 5th" (`every: n`): sites reshuffle and load their lists in chunks, so the count can shift.

## 4. How Where works with Claude

**Where says where. The request can say how many.**

- **"Where it fits"** leaves everything to Claude: the place, one or several, and repeating.
- **Any other Where is kept.** The element goes there, never somewhere else Claude prefers.
- **The request can widen it to repeat.** With Where = "After the selected element" and "a panda between every video",
  Claude repeats it after each video like the selected one, since that keeps the place chosen, and says so: "Added after
  the selected video and after every one like it, including ones that load later." No need to change the dropdown.
- **A real contradiction is followed and explained, never overridden.** Where = "Inside the selected element" and
  "put it in the footer": it goes inside the selected element, and `limits` says: "I put it inside the selected element
  as chosen. Choose Where it fits to let me place it in the footer."

## 5. The Where dropdown

| Option | Notes |
|---|---|
| Where it fits | default |
| **Floating on top** | renamed from "Free, where you are looking". Tooltip: *"Sits over the page where you are looking, not in its layout."* |
| After the selected element | |
| Before the selected element | |
| Inside the selected element | |
| **Next to each one like it (repeats)** | new, section 3 |

Below it: the **Paint pictures** switch (section 2).

## 6. Selecting a copy of a repeating element

When one copy of a repeating element is selected, the Edit Bar (the panel on the page) shows a small chip,
**"Repeats · 24"** (tooltip: *"One next to each video like this, also ones that load later."*), with **Only this one /
All of them**:

- **All of them** (default): a change to its look reaches every copy (they are one edit).
- **Only this one**: that copy becomes an element of its own (its own edit, placed after that one element), and the
  others stay as they are.

The side panel shows the same at the top of the element's options.

## 6b. Follow-ups while Edit Mode is open

People often want to change what was just made ("make the pandas bigger", "remove the second one").

- **The conversation lasts while Edit Mode is open on this page.** Each request sends the earlier ones of this
  session with it. Leaving Edit Mode, or going to another page, ends it; after that, Modify with Claude on the
  reselected element(s) changes them (it knows they were added with Whimsy Web). No chat history is stored.
- **What is sent, per earlier message:** the request, Claude's reply, and what it added: each element still on the
  page with a short name (a1, a2, …), its kind, words, a short note on its look, whether it repeats and whether it has
  a picture. Elements undone or deleted since are left out.
- **In a follow-up Claude can change or remove what it added this session**, as well as add more. Everything one
  request does is one change (one undo step).
- **No limit on length.** Above the text box: *"Message 3 · Start over"*. From the 11th message on it also warns:
  *"Each request now sends a lot of earlier context (more tokens). Start over to clear it."* **Start over** clears the
  conversation at any time; what was added stays on the page.
- Elements added in an earlier Edit Mode session are not part of it (Modify with Claude handles those).

## 7. What Claude is told, and what it answers

Kept short; added to today's instructions:

```
- Add one element unless the request clearly asks for several (at most 12), each with its own place.
- place "each:<ref>" puts one next to every element like that one, also ones the page loads later; it is still one
  element of the 12, however many copies it shows. Use it when the
  request says every / each / between all of a part that repeats (marked ×N in the outline).
- <placement>: if given, keep it. You may still repeat it ("each:") when the request asks for every one. If the request
  wants a different place, keep the placement and say in limits how to get the other.
- Pictures: draw an SVG (picture.svg), in the page's colours. Animate it if that suits the request. Aim for under
  about 30 KB. <painting> on: describe it instead (picture.paint). Never use an emoji for a picture unless asked.
  Say in reply which you did, and that the other is possible.
```

**The answer** (`add_element`): `elements: [{ kind, place, position, text, declarations, behavior?, picture? }]`,
`pictures: [{ id, svg? | paint?: { prompt, shape, transparent } }]` (shared by id), `limits`, `reply`.
`kind` gains `picture` (a box showing a picture, sized by its CSS).

**The message** gains `<painting>on|off</painting>` and the ×N marks in the outline.

## 8. Checked before anything is added

- At most 12 elements in the answer (a repeating one counts once); places must be refs from the outline, "selected",
  "each:<ref>", or "free". At most 200 copies of each repeating element are shown at a time.
- SVGs are cleaned (section 2) and stored; painted pictures go through the existing picture checks.
- A repeating place must resolve to the pattern the editor itself uses for "Select similar" (Claude names a ref; the
  extension builds the pattern, never Claude).
- Everything Claude sends is checked again as for single elements today (CSS, text, behaviours).

## 9. Order of work

1. Several elements per request (one change, one undo).
2. Drawn SVG pictures: the cleaner, storing, reduced motion, Claude's instructions; emoji only on request.
3. Repeating: the place pattern, copies on new content, the ×N outline marks, the Where option, Claude choosing it.
4. The Paint pictures switch.
5. The "Floating on top" rename, and the Edit Bar "Repeats" chip with Only this one / All of them.
6. Follow-ups (section 6b): the session's earlier messages sent along, changing and removing what was added, the
   counter, the warning after 10, Start over.

## Out of scope

- Claude looking at its result afterwards and correcting it.
- Repeating site elements' behaviours (a copy button on every code block): the same pattern later, its own decision.
