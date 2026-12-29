// Moonlit Writer's Study: Google Docs as a magical study at night. A painted desk with two candles, books and potions
// under a wide window with the moon; the page is parchment; fireflies wake while you type; a word goal with a little
// celebration. The owner made it in the extension (42 chat rounds); it was then written again by hand for the library
// (2026-12-28): moonlit-study.css (the look), moonlit-study.js (its script), moonlit-study-scene.png (the painting), moonlit-study-leather.png (a worn leather cover, painted to match).
import fs from 'node:fs';
import path from 'node:path';
import { ramp } from '../palette.mjs';
import { finish } from './_hand.mjs';

const here = import.meta.dirname;
// (with Unix line ends whatever the checkout gave: the built script and style sheet are the same text on every machine)
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8').replace(/\r\n/g, '\n');
/** The document page only: Docs' list of documents (same address start, same body classes but these) stays Google's. */
export const DOCUMENT = 'body:not([class*="docs-homescreen"])';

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
  css: (x) => finish(read('moonlit-study.css').replaceAll('@scene@', x.pic('scene')).replaceAll('@leather@', x.pic('leather')), DOCUMENT),
  script: { code: read('moonlit-study.js').trim(), about: 'Fireflies wake while you type, and a word goal follows Google Docs’ word count. It keeps Docs’ word count switched on for you; you can turn that off in the goal’s settings.' },
};

export default {
  slug: 'moonlit-study',
  name: 'Moonlit Writer\'s Study',
  tags: ['night', 'magic', 'candles', 'writing', 'cosy', 'fantasy'],
  palette: { dark: true, accent: '#f2c166', link: '#f2c166', ramp: ramp({ page: '#1a142c', ink: '#efe7d8' }) },
  // (leather: a worn notebook cover painted to go with the scene, for the side panel's handle and the outline's button)
  pictures: { scene: () => fs.readFileSync(path.join(here, 'moonlit-study-scene.png')), leather: () => fs.readFileSync(path.join(here, 'moonlit-study-leather.png')) },
  themes: [docsStudy],
};
