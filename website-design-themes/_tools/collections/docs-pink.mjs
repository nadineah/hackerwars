// Google Docs Pink: documents in pink, sweet and soft. A painted pink sky with clouds, cherry blossom, hearts,
// strawberries and a bow round a white page; a word goal with five hearts; and, if you like, a page that starts pale
// and turns pinker with the words you write. Written by hand (2026-12-28) at the owner's wish: docs-pink.css (the look,
// on top of the Docs kit), docs-pink.js (its script), docs-pink-scene.png (the painting).
import fs from 'node:fs';
import path from 'node:path';
import { docs } from '../kits/docs.mjs';
import { recolorPalette, tokens } from '../palette.mjs';
import { finish } from './_hand.mjs';
import { DOCUMENT } from './moonlit-study.mjs';

const here = import.meta.dirname;
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
/** Blush for the room, berry for the words, rose for what can be pressed. */
const C = { page: '#ffe6ef', ink: '#5a2a3f', accent: '#cc2f6b', link: '#b82a62' };

const HEART = 'M12 21.2C5.4 16.3 2 12.6 2 8.4 2 5.3 4.4 3 7.3 3c1.9 0 3.6 1 4.7 2.600C13.1 4 14.800 3 16.700 3 19.600 3 22 5.300 22 8.400c0 4.200-3.400 7.900-10 12.800z';
/** Docs' mark at the top left: a puffy heart. */
const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
<path d="${HEART}" fill="#f0609b" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>
<path d="M6.200 8.300c.200-1.500 1.300-2.500 2.600-2.600" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round" stroke-opacity=".85"/>
</svg>`;
/** The word goal's hearts: full, and waiting to be filled. */
const FULL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${HEART}" fill="#f0609b"/><path d="M6.200 8.300c.200-1.500 1.300-2.500 2.600-2.600" fill="none" stroke="#fff" stroke-width="1.600" stroke-linecap="round" stroke-opacity=".8"/></svg>`;
const EMPTY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${HEART}" fill="#ffeaf2" stroke="#f6a9c7" stroke-width="1.600" stroke-linejoin="round"/></svg>`;

const docsPink = {
  id: 'google-docs-pink',
  site: 'docs',
  intensity: 'ultra',
  title: 'Google Docs Pink',
  description: 'Google Docs in pink, sweet and soft: a painted pink sky with fluffy clouds, cherry blossom, hearts, strawberries and a satin bow round a clean white page. A word goal with five little hearts counts your words. Switch on "Pinker as you write" and the page starts pale and turns pinker with every word, all pink when you reach your goal.',
  url: 'https://docs.google.com/document/u/0/',
  pathScope: { mode: 'prefix', paths: ['/document'] },
  appearance: 'light',
  palette: recolorPalette(C, false),
  tags: ['pink', 'cute', 'kawaii', 'hearts', 'soft', 'writing'],
  compatNotes: 'For documents in Google Docs (not the list of documents, Sheets or Slides). Checked signed in on a document: its menus, the toolbar\'s lists, comments, the outline, dialogs and the Share dialog. What you type keeps its own colours and fonts. The word goal reads Google Docs\' own word count; if Docs is not counting, the goal offers to switch "Display word count while typing" on for you.',
  css: (x) => finish(docs(x, tokens(C, false)) + read('docs-pink.css').replaceAll('@scene@', x.pic('scene')).replaceAll('@heart@', x.svg('heart', MARK)).replaceAll('@heart-full@', x.svg('heart-full', FULL)).replaceAll('@heart-empty@', x.svg('heart-empty', EMPTY)), DOCUMENT),
  script: { code: read('docs-pink.js').trim(), about: 'Shows a word goal with five hearts that you can move: it reads Google Docs\' own word count (while Docs is not counting, a "Turn on" button on the goal ticks Docs\' "Display word count while typing" for you, once; if you switch on "Keep Docs counting" in the goal\'s settings, it does that each time a document opens), remembers your goal and where each document\'s count starts in this browser, and, with "Pinker as you write" on, makes the page pinker as the count grows.' },
};

export default {
  slug: 'docs-pink',
  name: 'Google Docs Pink',
  tags: ['pink', 'cute', 'kawaii', 'hearts', 'soft', 'writing'],
  palette: recolorPalette(C, false),
  pictures: { scene: () => fs.readFileSync(path.join(here, 'docs-pink-scene.png')) },
  themes: [docsPink],
};
