# The illustrator

With images allowed, the designer may call `draw_pictures` at any Intensity. Whether to, and how much goes in, is its call:
how many pictures (a background that fills the window, ornaments to place and move), the effort (low, medium, high; max only
at Ultra) and how often the illustrator looks at each. How often the page itself is checked is its call too.

A separate conversation draws them (`src/illustrator/illustrator.ts`), always with one of the best models (`drawingModel`) and
up to 128,000 tokens an answer. What it uses is added to the design's own tokens.

Ultra is an Intensity of its own, off to the side: a new design is made with the most effort and room too. It is chosen each
time, and changes afterwards are made as usual.

It draws as the homepage's worlds were drawn: by writing JavaScript that makes SVG, with the same tools. `guide.ts` teaches
it, with two of those worlds whole. `kit.txt` and the lessons come from `site/art` (`node site/art/build.mjs`).

## Making it belong

Tools, not rules: the designer is told what they can do (`HOW_TO_BUILD_A_WORLD`) and decides whether and how to use them.

- `room` measures the window before drawing: empty space, page-wide backgrounds that would hide a picture, the site's parts
  and cards. `fit` measures the result: what is covered, blocked, hidden, or hard to read (`src/content/room.ts`).
- Besides backgrounds and ornaments, the illustrator draws frames (nine-slice, for `border-image`) and bands (which repeat).
  It is shown these as they look in use.
- Ornaments are perched on parts of the site with CSS anchor positioning, so nothing has to run on the page.

## Where its code runs

In the studio (`studio.ts`, `public/studio.html`): a sandboxed extension page inside the side panel. Its rules allow no
internet, it has no origin, and it cannot reach the extension, the page or storage. Each program runs in a worker of its
own, stopped after 8 seconds. One text comes out, which the panel cleans (`svgPicture.ts`) and turns into a picture
(`panel.ts`): a WebP, or the SVG itself for a small one that moves. With the panel closed, the designer goes on without.

For the Chrome Web Store: the code is written by the AI, so it is not in the package. Sandboxed pages are Chrome's own way
to allow that, but a reviewer may ask; say what is above.
