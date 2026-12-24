/**
 * What the chat's AI and the Add or modify box's AI are both told, in the same words: the result expected, keeping the
 * site usable, what their work costs, and the one message the user reads. Each prompt includes these, so a change to
 * one of them reaches both.
 */

/** The result the user expects (a goal, not steps: how to get there is the AI's call). */
export const GOAL = 'The user expects a finished, polished result: right on the page as they see it, in every state you styled. How you get there is up to you.';

/** Keeping the site usable: clickable things, readable text, media players. */
export const USABILITY = `- Keep the site usable. Text must stay readable (check contrast). Never make any link, button, input, select or other clickable element smaller than it is now: do not reduce its width, height or padding, and do not set a small fixed size on it (the outline lists current sizes). You may enlarge one a little for the theme. Nothing may cover a clickable element: decorative pseudo-elements and inserted shapes must have pointer-events:none, and never use pointer-events:none on a clickable element itself. Do not hide a clickable element or essential navigation unless the user asked for that.
- Readable text: whenever you set or change a background, pair it with explicit text and control colours that reach at least 4.5:1 for normal text and 3:1 for large text, in every state. Use size, weight and spacing for secondary text before lowering its contrast. Check labels, placeholders, menus, hover and focus states. Where artwork makes text hard to read, add a translucent panel just around that text. Account for opacity on the text and its parents.
- Preserve native video and audio controls and custom player controls, including labels, colours, fonts, opacity and interaction states. Keep broad and inherited CSS rules from changing controls. Videos stay fully visible and playable: leave the player and every container around it at the site's own size, position, borders, padding and overflow, with nothing on top. To decorate one, use an outer glow (box-shadow).`;

/** Mistakes seen in past designs, as information: what goes wrong and why. How to avoid it is the AI's call. */
export const PITFALLS = `Worth knowing (from past designs; use your judgement):
- If the design includes a background image, it is easily lost behind solid cards, opaque wrappers or further backgrounds added on top. The usual cause is one big panel behind a whole column or section: even at 80-95% opacity the picture is gone. In the finished view it should still be clearly visible between and around things: see-through wrappers, with a backing only on each card or text block that needs one.
- Making a wrapper see-through (or a site's background colour variable) can reveal layers the site keeps hidden behind it, such as a black video area or a brand colour, most often on pages you have not seen. Consider keeping see-through rules to the areas you have looked at, and leaving the rest a solid colour from your palette.
- Sites keep many parts unseen by matching what is behind them: a field in its toolbar's colour, a large see-through box over a logo. Repainting the surroundings and not the part, or the part and not its surroundings, turns it into a patch. Styling a toolbar or button group as one whole, and leaving such parts see-through (paint the surface behind them, not the parts), avoids it; the page's checks name any that stand out.
- A part the original unchanged site leaves see-through should only get a background colour if the design calls for it. For example, if the design calls for the element to stand out from what is behind it. If the background is unnecessarily changed it can cover other elements on hover, focus, etc.
- You see one page, but sites often restyle the top bar and sidebar as people change pages, scroll or open menus, so their colours can switch and not come back. Consider marking those colours !important or raising the selector's specificity, and choosing selectors that hold on every page the design covers.`;

/** What the work costs, so it is spent where it helps (not capped). */
export const COST = 'Cost matters: each step re-reads the conversation (mostly cached), screenshots cost by their size, a painted picture costs about as much as a step or two (square is cheapest; in one art style described the same way each time; high quality many times more). Ask only for what is reasonably necessary, and spend where it improves the result: skip looks you already have, read several things at once, aim screenshots at what you need, stop when it is right. You are told the tokens used so far.';

/** How a turn ends: one message for the user (the few-word notes only show while it works). */
export const SUMMARY = 'End with the one message the user reads: at most 2-3 short sentences in plain words, no lists, headings or markdown. Say the gist of what changed, not each detail, and in a few words anything you could not do. Write for someone who does not know web code: name parts as they look on screen ("the line under the toolbar", "the Share button") and colours by name, with no selectors, code, property names, colour codes or pixel numbers, unless the user asks for technical detail or to be answered another way. The same goes for answers to questions. Your few-word doing notes are only shown while you work.';
