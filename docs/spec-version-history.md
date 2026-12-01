# Spec: one history, and Claude and the editor working on the same edits

Status: agreed and implemented 2026-11-29.

## Why

A theme has two parts: Claude's stylesheet (CSS and page changes) and the element edits made in the editor. Today they
do not know about each other:

- Chat versions only hold Claude's part. Going back to "version 2" keeps today's element edits on top, so the page
  shows something that never was version 2.
- The editor's undo and redo live only in the open panel. Closing the panel, leaving Edit Mode or reloading loses them.
- Claude is not told about element edits and cannot change them. They sit on top of its CSS (so the editor always
  works, even on things Claude styled strongly), so a request about a hand-edited element seems to be ignored.

Goal: one history per theme, a calm chat, and Claude and the editor working on the same element edits, each able to
build on what the other did.

## 1. Two parts, clear roles

- **Claude's stylesheet**: the theme as a whole (palette, fonts, the general look). Only Claude writes it.
- **Element edits**: changes to particular elements (this heading's colour, these cards' shadow). The editor and
  Claude both read and change them. They sit on top of the stylesheet, as today.

Each element edit remembers who changed it last: the user or Claude (`by: 'claude'`; none means the user, so existing
edits need no change).

## 2. What a version is

A version is the whole theme: Claude's stylesheet, its page changes **and** the element edits. Restoring a version
makes the page look exactly as it did then.

Versions made before this change have no element edits saved. Restoring one of those leaves the current element edits
as they are (today's behaviour), and the version takes them on from then on. The same happens when Edit Mode starts
on such a version, so the edits made in that session still become a version of their own; until then, edits there are
never taken for new hand edits.

**The start.** A chat's first version is its start when nothing was asked before it: the welcome entry of a theme
begun by hand, a first chat for an existing theme, a cleared chat, a copy. It can be gone back to but has no number:
numbers count changes, so the first one is `v1`. Going back to it is "the start" ("Undo to the start", "↶ Went back to
the start"), and Claude is told the same, with the same numbers as the chat. A theme begun by hand starts from the page
as it was, so its first edits are their own version (`✋ 1 hand edit · v1`). A chat that begins with a request has no
start: Claude's first reply is `v1`.

## 3. When a version is made

- **Claude replies** with a change (as today). Its changes to element edits are part of that version.
- **Save in the editor** makes a version when there are hand edits since the last version. The editor still saves by
  itself as changes are made; that is not a version.
- **Leaving Edit Mode** makes a version if there are hand edits since the last one, so people who never press Save
  are covered.
- **Before the page leaves its current state** (chat undo or redo, going to another version, sending a message), hand
  edits not yet in a version are saved as one first. Nothing the user made is ever lost.

So an editing session gives one version (two if the user pressed Save part way), never one per slider move.

## 4. How the chat looks

- **Version numbers** stay, small, in the reply's footer (`v3`). No "on the page", "not applied" or "undone" text
  on bubbles.
- **Going back to a version**: hovering a reply (or focusing it with Tab) shows a small ↺ button. Its tooltip says
  "Go back to version 3". No links sit in the chat permanently.
- **Hand edits** are one quiet row, not a bubble, where they happened in the chat:
  `✋ 6 hand edits · v3`. Hovering lists them (Padding, Heading colour, Card shadow, …). It has the same ↺ on hover.
- **Claude changing element edits**: one quiet line under its reply, written by the extension (so it is always right):
  `✦ Updated 2 element edits`. Hovering lists them ("Heading colour", "Card shadow").
- **Undo and redo** stay as small bubbles: "↶ Went back to version 3", "↷ Went forward to version 4". Nothing is
  faded out.
- **Replaced versions** (newer versions that were replaced after going back and making a new change): their number
  becomes "replaced" (replaced versions leave the numbering). Their ↺ still works; it brings that version back as a new
  version ("↺ Brought back a replaced version · v5").
- **Whether the theme is on** is shown only by the existing note above the message box ("This theme is off on this
  page…"), never on bubbles.

## 5. Undo and redo

- **Chat undo and redo** (the buttons the chat already has) step through all versions, Claude's and hand edits alike.
  Their tooltip says where they go ("Undo to version 3 of 5").
- **A new change after going back** (a message to Claude or saved hand edits) becomes the newest version. The versions
  that had been undone are marked replaced (section 4) and can still be brought back.
- **Editor undo and redo** go back step by step within the open editing session (not saved, as today). When the
  session has no steps left, they continue into the versions, exactly like the chat's buttons. Their tooltip says
  what they will undo: "Undo Claude's change: “add a subtle paper texture” (v4)". Undoing a version takes back all of
  it (Claude's stylesheet and the element edits it changed).
- Example: hand edits, then a change with Claude, then back to the editor. The hand edits were saved as v3 when the
  editor closed and Claude's change is v4. The new editing session has no steps yet, so its Undo goes back to v3. The
  editor's own steps always start after the latest version, so they can never undo something Claude did later.
- **Reset work** in the editor goes back to how the theme was when Edit Mode opened it. If its version changed
  meanwhile (Claude replied in the chat, or undo went into the versions), it first goes back to that version, the way
  "go back to this version" does: what was there is kept as a version and can be brought back. The element edits
  are then put back as they were, as one undo step. It never goes further back than the start of the session; the
  versions (down to the original page) are for that.

## 6. What Claude is told

Kept short, in the existing places:

- **Element edits**: shown as CSS, a short block at the end of `<current_design>`, one rule per edit with the
  selector the page really uses, at most 30 rules, long values cut, with what and who in a comment:

  ```css
  /* Element edits (on top of everything above). Change one by writing a rule with its selector. */
  [data-ww-e~="e1a2b3c4"] /* h1 "Welcome", by user */ { color: #333; padding: 24px }
  [data-ww-e~="e9f8d7c6"] /* .card, all like this, by Claude */ { box-shadow: 0 2px 8px rgba(0,0,0,.2) }
  ```

- **Version history**: the existing note says when a version is hand edits ("version 3: hand edits by the user").
- **Undone changes**: at most 3 short lines, such as `Undone by the user: "add a subtle paper texture"`, so Claude does
  not suggest them again. The undone replies themselves stay out of the conversation Claude sees (as today).

## 7. Claude changes element edits

Claude only writes CSS; there is no extra field. Rules in its reply whose selector is exactly an edit's
`[data-ww-e~="<id>"]` are taken out of its stylesheet and into that edit:

- **Change**: `[data-ww-e~="e1a2b3c4"] { color: #1d4ed8 }` sets the edit's colour.
- **Remove part**: `[data-ww-e~="e1a2b3c4"] { color: revert-layer }` takes the colour out of the edit, so the theme's
  own colour shows again (`revert-layer` is real CSS for "step back to the layer underneath").
- **Remove all**: `all: revert-layer`, or every property with `revert-layer`, clears the edit.
- **Leaving an edit out keeps it.** An edit Claude does not mention stays as it is, even in a full redesign, so a
  redesign can never wipe out hand work by accident.
- **New element-level changes** go in the stylesheet as usual. Claude does not create edits (the editor does).

Rules:

- Values are cleaned exactly like the editor's (`validateEdits` / `upsertEdit`). Rules for unknown ids, and bad
  values, are dropped. A value equal to the edit's (compared as cleaned, so other spacing does not count) changes
  nothing, so a rule copied back unchanged never makes an edit Claude's.
- Every edit Claude changes gets `by: 'claude'`.
- The changes are saved together with Claude's stylesheet, as one version.

**Safety net.** If Claude styles the element some other way (`h1 { … }`) for a property an element edit already sets on the same element (on the
current page), the edit would still win and the change would look ignored. When a reply is applied, the page compares
each edited element's stylesheet values before and after (with the element edits switched off for a moment). A
property whose value changed was meant to change: its new value is put into the edit (`by: 'claude'`), so it shows and
stays adjustable in the editor. Elements not on the current page and hover or focus looks are not checked; their edits
stay as they are.

## 8. Who changed an element, in the editor

- **The tree**: an element whose edit you changed last keeps the dot ("Edited by you"). One Claude changed last shows
  ✦ in the same place, at the end of the row ("Edited by Claude"). A ✦ before an element's name still means an element
  Whimsy Web added.
- **The selected element's options**: when Claude changed it last, one small grey line under its name:
  "Changed by Claude · 2 min ago".
- Nothing on the page and nothing on individual options. It is per element: the latest change decides.

## Later

- **Shared colours and fonts (design tokens)**: Claude's theme names its colours and fonts ("Accent", "Heading font")
  and the editor offers them, so an element edit using "Accent" follows the theme when Claude changes its palette.

## Out of scope

- A separate History panel or list (the chat is the history).
- Saving the editor's undo steps between sessions.
- Who changed each property (it is per element).
