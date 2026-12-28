// Moonlit Writer's Study: Google Docs as a magical study at night. A painted desk with two candles, books and potions
// under a wide window with the moon; the page is parchment; fireflies wake while you type; a word goal with a little
// celebration. The owner made it in the extension (42 chat rounds); it was then written again by hand for the library
// (2026-12-28): moonlit-study.css (the look), moonlit-study.js (its script), moonlit-study-scene.png (the painting).
import fs from 'node:fs';
import path from 'node:path';
import { ramp } from '../palette.mjs';
import { finish } from './_hand.mjs';

const here = import.meta.dirname;
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
/** The document page only: Docs' list of documents (same address start, same body classes but these) stays Google's. */
export const DOCUMENT = 'body:not([class*="docs-homescreen"])';

/** The book that opens Docs' side panel: worn leather, gold corners (Docs' own arrow sits on its cover). */
const BOOK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 40">
<path d="M9 1h39v38H9a8 8 0 0 1-8-8V9a8 8 0 0 1 8-8z" fill="#efe2c4"/>
<path d="M11 1h37v35H11a7 7 0 0 1-7-7V8a7 7 0 0 1 7-7z" fill="#5b3421"/>
<path d="M11 1h37v35H11a7 7 0 0 1-7-7V8a7 7 0 0 1 7-7z" fill="none" stroke="#2c170d" stroke-width="1.2"/>
<path d="M12 5h36M12 32h36M8.5 9v19" fill="none" stroke="#e8bd62" stroke-width="1" stroke-opacity=".85"/>
<path d="M8.5 9a4 4 0 0 1 3.5-4M8.5 28a4 4 0 0 0 3.5 4" fill="none" stroke="#e8bd62" stroke-width="1" stroke-opacity=".85"/>
<path d="M4.5 37.5h43.5" stroke="#bfae8a" stroke-width="1"/>
</svg>`;

/** Docs' mark at the top left: a golden quill. */
const QUILL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">
<path d="M31 3C19 4.500 11 11.500 9 23c2.600-.400 4.600-1.200 6.200-2.300-1 2-3 3.500-5.700 4.300L8.500 29c8.500.300 15.800-3.800 19.200-11.300-1.500.800-3.100 1.300-4.800 1.400 2.700-1.700 4.600-4 5.700-6.800-1.300.600-2.700 1-4.100 1.100C27.800 10.800 30 7.300 31 3z" fill="#f2c166"/>
<path d="M28.800 5.800C19.500 11.500 12 20 5 33" fill="none" stroke="#fff6d8" stroke-width="1.500" stroke-linecap="round"/>
<path d="M5 33l1.800-3.300" stroke="#3b2216" stroke-width="2.200" stroke-linecap="round"/>
</svg>`;

const docsStudy = {
  id: 'moonlit-writers-study-docs',
  site: 'docs',
  intensity: 'ultra',
  title: 'Moonlit Writer\'s Study',
  description: 'Google Docs as a writer\'s study at night: a painted desk with two flickering candles, old books and potions under a wide window with the moon, and a page of parchment. Fireflies wake while you type and settle when you stop to think. A word goal counts your words, with a little glitter on the way and a finish you choose: a potion that turns to gold, fireworks, or a full moon.',
  url: 'https://docs.google.com/document/u/0/',
  pathScope: { mode: 'prefix', paths: ['/document'] },
  appearance: 'dark',
  tags: ['night', 'magic', 'candles', 'writing', 'cosy', 'fantasy'],
  compatNotes: 'For documents in Google Docs (not the list of documents, Sheets or Slides). Checked signed in on a document: its menus, the toolbar\'s lists, comments, the outline, dialogs and the Share dialog. What you type keeps its own colours and fonts. The word goal reads Google Docs\' own word count; if Docs is not counting, the goal offers to switch "Display word count while typing" on for you.',
  css: (x) => finish(read('moonlit-study.css').replaceAll('@scene@', x.pic('scene')).replaceAll('@book@', x.svg('book', BOOK)).replaceAll('@quill@', x.svg('quill', QUILL)), DOCUMENT),
  script: { code: read('moonlit-study.js').trim(), about: 'Shows fireflies that wake while you type, and a word goal you can move: it reads Google Docs\' own word count (while Docs is not counting, a "Turn on" button on the goal ticks Docs\' "Display word count while typing" for you, once; if you switch on "Keep Docs counting" in the goal\'s settings, it does that each time a document opens), remembers your goal and where each document\'s count starts in this browser, and plays the finish you chose when the goal is reached.' },
};

export default {
  slug: 'moonlit-study',
  name: 'Moonlit Writer\'s Study',
  tags: ['night', 'magic', 'candles', 'writing', 'cosy', 'fantasy'],
  palette: { dark: true, accent: '#f2c166', link: '#f2c166', ramp: ramp({ page: '#1a142c', ink: '#efe7d8' }) },
  pictures: { scene: () => fs.readFileSync(path.join(here, 'moonlit-study-scene.png')) },
  themes: [docsStudy],
};
