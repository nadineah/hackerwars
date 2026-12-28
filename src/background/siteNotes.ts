/**
 * Site notes: what is known about a particular website that the AI cannot see from the page and would otherwise have
 * to guess (owner, 2026-12-26: "in the prompt include a site specific notes section at the end"). They are said last
 * in a request's instructions, and only on that website, so the shared instructions stay the same for every request.
 *
 * Every line here was checked by hand in a browser on the date given: a note that is wrong is worse than none. Keep
 * each website's notes short, and say what to do. Why Google Docs has them: its document is drawn on a canvas, and in
 * the owner's "Moonlit Writer's Study" chat a word count widget took over twenty turns and never matched Docs' own
 * number (docs/spec-javascript.md).
 *
 * Measured by hand on 2026-12-26 (the test Doc, no design):
 *  - Docs' counter followed the text by 0.1 to 0.3 seconds while ten words were typed, three inserted with no key
 *    press, and undone (an earlier single measurement of 2.7 seconds did not repeat).
 *  - Docs' own function for extensions answered with no extension id: the whole text, live.
 *  - Words counted from that text by white space are NOT Docs' count in general: Docs counts "aa.bb", "3.5", "aa/bb"
 *    and "aa,bb" as two words each, "www.site.com" as three, "aa-bb" and "aa'bb" as one, a lone "-" or "&" as none.
 *    A note that said they were the same put a real run one word short (173 where Docs said 174, after "from.zebra").
 *    So the count comes from Docs' counter, and the text is for when the text is wanted.
 *  - The made-up clicks need each element's own place. With no clientX/clientY (both clicks at 0,0) the Tools menu
 *    opens, its item is found and clicked, and no dialog opens: the menu stays open, and a second try that clicks
 *    Tools again closes it (that is how two real runs failed their first tries). With places, or looking for the item
 *    before clicking Tools, it worked every time; the dialog opens within 0.1 s, on a page just loaded too.
 *  - Docs' counter chip: its words are in #kix-documentmetrics-widget-content, which has a colour of its own
 *    (rgb(31, 31, 31)) and aria-hidden="true". content/contrast.ts skipped all aria-hidden text then, so a run that
 *    gave the chip a dark background left the words unreadable; since 2026-12-27 it corrects such text when the site
 *    shows it. The note still names both parts, so the chip gets the design's own colours.
 */
const NOTES: Record<string, string> = {
  'docs.google.com': `Google Docs, checked on 2026-12-26:
- This website is also Google Sheets (/spreadsheets), Slides (/presentation) and Forms (/forms). A script for documents begins with the line //#ww-pages: /document.
- The document's words are drawn on a canvas: they are not in the page. Typing goes to iframe.docs-texteventtarget-iframe.
- Docs' own word count (the number in Tools > Word count) is shown live in div.kix-documentmetrics-widget (its text reads like "166 words") while Docs' setting "Display word count while typing" is on. It follows typing, pasting, deleting and undo within about half a second. With the setting off, that element is in the page but hidden (display: none) and empty. For a word count, read the number from it and watch that element for changes.
- Do not count the words yourself when Docs' number is wanted: Docs counts by rules of its own ("3.5" and "from.here" are two words each, a lone dash is none).
- A script can switch that setting on, as a person does: click #docs-tools-menu; then the visible .goog-menuitem whose text starts with "Word count"; in the dialog that opens ([role=dialog] with the words "Word Count") click its input[type=checkbox] when it is not checked, then its button "OK" (when it was checked already, "Cancel"). A click here is pointerdown, mousedown, pointerup, mouseup and click dispatched on the element in that order, each with clientX and clientY at the middle of that element: Docs ignores a menu item clicked at the same point as the click that opened the menu, and element.click() alone does not open its menus. Click #docs-tools-menu only when the menu item is not showing already (a second click closes the menu). Wait about half a second for the menu and a second for the dialog. Do it once after the page has loaded, only when the element is hidden, and log whether it then shows a number. The setting stayed on after a reload when tested; check it on each load all the same. Docs then shows that element at the bottom left of the window: give it the design's colours in the CSS, the background on div.kix-documentmetrics-widget and the text colour on #kix-documentmetrics-widget-content.
- The document's text, when the site's own code is allowed (script_site_code true): (await window._docs_annotate_getAnnotatedText('')).getText() is the whole text as it is at that moment. It is Docs' own function, it answers at once, and it follows every edit. Use it when the text itself is wanted (what was written, sentences, reading time), not for Docs' word count.
- Without the site's own code, the plain text is at /document/d/<id>/export?format=txt on this website. Docs answers about four such requests in ten seconds and then refuses for some seconds, and list markers are words in it.
- window.DOCS_modelChunk is empty once the page has loaded: do not read the text there.`,
};

/** The notes for a website, as the last section of a request's instructions; '' when there are none. */
export function siteNotes(host: string | undefined): string {
  const notes = host ? NOTES[host.toLowerCase()] : undefined;
  return notes ? `SITE NOTES (${host!.toLowerCase()})\nWhat is known about this website, checked by hand. Go by it; do not guess otherwise.\n${notes}` : '';
}
