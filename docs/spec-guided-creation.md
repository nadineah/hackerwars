# Guided creation and a simpler chat

The owner's specification of 2026-12-30 ("Guided Creation & Interface Simplification", with the addition "Visual
Artistic Style Selector"), in short, and how it is built. It is a change to the panel only: no new AI request, no
server change, no new stored flag.

## What the owner asked for

1. **Four cards instead of the suggested prompts.** The empty chat's heading is "Make [website] yours" (the site in the
   accent colour), and under it four cards, two by two, the same in Simplified and Advanced:
   Match my aesthetic · Inspired by a photo · Improve my experience · Add my pet.
2. **When the cards show.** Only while the theme is still to be made: no theme yet, or a new one nothing was made of.
   Not for a theme made by the AI, changed by hand, installed, opened or copied, nor for one that is merely switched
   off. A request that failed or was stopped, an editor opened without saving, and an empty first version do not count
   as a theme made. Told from the theme and its versions, not from the chat alone, and with no stored flag.
3. **Simplified loses two boxes.** Allow Artwork and Interactive Effects are not shown there; a new theme may use both.
   Advanced keeps its Permissions menu. Changing modes never overwrites a choice. Approving a script works as before.
   Intensity stays in Simplified.
4. **Controls that wait until they are useful.** Undo and Redo are hidden until one of them can be used, then both
   show (the one that cannot be used is greyed). Turn off is hidden while there is nothing to turn off.
5. **The message box.** New theme: "Or describe your own idea...". A theme there already: "What would you like to
   change about your theme?". The cards are optional; typing always works.
6. **Each card opens two screens in the chat's place**: a title, a close button, "1 of 2", Back and Continue, and on the
   last screen "Create my theme ✦" with the note "Creating your theme uses AI credits." Answers are kept when going
   back. Closing sends nothing, spends nothing, and leaves the chat, its box and its pictures as they were.
7. **Sending.** The answers become one request in plain sentences, written in the panel (no AI writes it); a picture
   goes with it as an attached image; the request is sent through the chat and shows as the person's message. Nothing
   in the answers changes the intensity, the models, where the theme applies or the permissions.
8. **The artistic style is chosen by picture** (Inspired by a photo: eight styles, "Match the original" first and
   chosen, shown with the person's own picture; Add my pet: six styles, "Cute cartoon" chosen): two columns of small
   cards, the chosen one with a gold edge and a tick. The example pictures come with the extension (WebP), show the
   same subject in every style, and are never sent to the AI.

The exact wording of every screen is in `src/sidepanel/guidePrompt.ts` (the choices) and `src/sidepanel/Guided.tsx`
(the headings and fields).

## How it is built

- `src/sidepanel/guidePrompt.ts`: the cards, the choices, and `guidePrompt()`, which writes the request. Only what was
  chosen or typed is in it; what was typed is kept in the person's words; it always fits in one message.
  `createNeeds()` says what is still missing (a picture for the two picture cards; words for a goal that says too
  little by itself, such as "Add something useful"). Tested in `tests/guide-prompt.test.ts`.
- `src/sidepanel/Guided.tsx`: `GuideCards` (the four cards), `GuideFlow` (the screens), `StylePicker` (the styles as
  pictures, shared by both picture cards). A picture is read with the chat's own `toAttachment`.
- `src/sidepanel/App.tsx`: the cards stand in the chat's start (`startHere`); an open card's screens take the chat's
  place (`guideShown`); "Create my theme" calls the chat's own `send` with the request and the picture. The answers
  are kept with the chat they were given in until that chat's theme is made, so a request that failed can be changed
  and sent again from the same card. "Try again" after a passing failure sends the picture again too.
- `public/styles/*.webp`: the fourteen example pictures (360 × 240), made once with ChatGPT's image generator.
- The real panel is walked through in `scripts/e2e/guided.mjs` (every screen, three widths, both modes; with `--live`
  the cards are really sent).

## Decisions made while building (2026-12-30)

- **Permissions are not kept per theme** in this extension: Allow Artwork is one choice for the panel, Interactive
  Effects one per website. So "a new theme in Simplified has both on, a theme there already keeps what was chosen" is
  done like this: the first request of a new theme sent in Simplified is allowed both, whatever is stored; every other
  request uses the stored choices, in either mode. Simplified never changes what is stored.
- **A theme that is this page's theme but has no chat open** (an installed one, or one whose chat was deleted) is a
  theme the person already has: the chat says "Tweak [name]", shows no cards, and a request changes that theme.
- **A page where nothing is switched on and no chat is open** shows the cards, even if the site has themes that are
  switched off: there is nothing to work on there, and "Continue your last chat" leads back to them.
- **Edit Mode's own AI box** keeps its two boxes (it is not the chat).
- **"Choose colors for me"** takes the chosen swatches away, and choosing a swatch turns it off again.
- **"Create my theme" waits** until something was answered (Match my aesthetic), a picture is in (the picture cards),
  or the goal has words when it needs them (Improve my experience); the line above the button says what is missing.

## After the owner's first try (2026-12-30, the same day)

- **Which pictures a request gets** is now said once in the shared instructions ("What the request asks for"): a look
  or a mood gets a picture behind the page; things named to see are each shown where they can be seen; additions or
  changes with no new look get only those, and the site keeps its own look; a request can be both. The page check
  that asked every Themed design for a picture behind the page is told by `no_backdrop: true` (it was `no_picture`,
  described as "names no picture") when none is wanted: a pet added as a companion had been given a wash behind the
  whole site by that check.
- **The requests say which kind they are.** Match my aesthetic: "Give this website a … look in …. I want to see … on
  the page itself, where they show, worked into the site's own parts…". Add my pet: "Add my pet … to this website…
  Do not give the website a new look: no picture behind the page, and its own colors and backgrounds stay", or with "A
  whole pet-inspired world": "Build this website's theme around…, with a picture behind the page". Improve my
  experience never asks for pictures.
- **Suggestions nobody has to think of.** Match my aesthetic asks "Buttons should include…" (three touches offered,
  those of the chosen details first, and a box for one's own) before a short "Anything else?". Add my pet asks "What
  are they like?" the same way.
- **A small picture on a button sits on its corner** where it shows there, and inside the button only where the site
  cuts it off. The page's checks measure it (`decorationsCut` in `src/content/overlap.ts`, "Decoration cut off") and
  say which way to go.
- **Few drawings, used often.** A first design draws at most one decoration at Subtle, two at Themed and three at
  Bold, besides the picture behind the page (Ultra is not held to a number); a user who asks for more gets what they
  ask for. A drawing costs 2 to 5 credits, using it again nothing.
- **Cheap tests for wording work:** `scripts/e2e/first-reply-probe.mjs` sends a recorded real first request with the
  current instructions and reads only the first reply (the pictures declared, `no_backdrop`).
  `scripts/e2e/picture-plan-probe.mjs` only asks the AI what it would make, which proved not to predict what it does.

## Reference photos reach whoever makes the picture (owner, 2026-12-31)

Before this, only the designer saw a photo the person attached: it described the pet or the room in words, and the
picture was painted or drawn from those words by a model that never saw the photo. The owner: "it needs to be able to
see these reference images along with the instruction texts."

- A `<picture>` line may say `photo="1"`: the number of the person's picture it is made from ("Reference image 1"), for
  a picture of something in the photo or one that takes its look from it. The shared instructions say so
  (`background/sharedPrompt.ts`, submission format); the designer's paint tool takes the same number.
- The photo is made small first (`background/index.ts` `referencePhoto`: a JPEG no longer than 768px on a side) and goes
  with the words: to the illustrator as a picture in its request (`illustrator.ts` `FROM_PHOTO`), and to the image
  model as the reference of an "edits" request (`images.ts` `PAINT_FROM_PHOTO`). A page screenshot is never a reference.
- Paintings go through our server, which now takes one reference picture (a JPEG, at most about 1 MB), sends it to the
  image model's "edits", and charges what reading it cost (`server/src/core/ai.ts` `image`, `money.ts` `imageCost`:
  about half a credit). Until the answer says what it read, 4,000 tokens are set aside for it.
- A picture made from the person's own photo is theirs: it is never marked as one of ours to collect.
- Only the request that carries the photo can use it. A later request ("draw her asleep") has no photo to give,
  and is made from words as before.

Measured on 2026-12-31 with the puppy and bedroom fixtures: the pet card painted (12 credits) and drawn (10), and the
photo card's backdrop painted from the photo (14). The painted puppy has the photo's pose, head turn and crossed paws.

## Simple drawing, and Allow Artwork on the two picture cards (owner, 2026-12-31)

- "Inspired by a photo" and "Add my pet" each have one more style, last in the list: **Simple drawing**, a picture drawn
  by the illustrator (an SVG), not painted. Its thumbnails were drawn by hand (`public/styles/photo-drawn.webp`,
  `pet-drawn.webp`), with the same subjects as the others.
- Those two cards need Allow Artwork, whichever style is picked ("to keep it simple"). In Simplified mode a new theme
  may always paint, so nothing changes there. In Advanced mode with Allow Artwork off, the card's second screen says so
  above its choices, with a button that switches it on; until then "Create my theme" waits. The other two cards never
  ask for it.

