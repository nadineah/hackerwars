// Blush Ribbon: a soft pink Google Docs with satin bows, made in the Web Whimsy extension. Blush and cream, rose for what
// you can press, a pink gingham round the page, and four satin bows (the page's top corners, the ends of the toolbar).
import fs from 'node:fs';
import path from 'node:path';
import { ramp } from '../palette.mjs';

const here = import.meta.dirname;
const INK = '#4a2030';
const PAGE = '#fdf1f5';
/** Page to ink (for the palette checks; Docs is coloured through its own tokens, not recoloured). */
const palette = { dark: false, accent: '#9e3f64', link: '#9e3f64', ramp: ramp({ page: PAGE, ink: INK }) };

/**
 * Made in the extension on 2026-12-19 (Google Docs, Themed, the recommended models): one request and four follow-ups in
 * its chat (rose for the tabs, the outline and Upgrade; a gingham round the page; the toolbar bows clear of the buttons
 * and whole; the gingham actually showing). Its stylesheet lives beside this file as the extension saved it; its two
 * bows are the illustrator's own SVG drawings, kept beside it and put in where the stylesheet named them.
 */
const docsThemed = {
  site: 'docs',
  intensity: 'themed',
  title: 'Blush Ribbon for Google Docs · Themed',
  description: 'Google Docs tied with satin bows: blush pink and cream all round, a soft pink gingham behind the page, little ribbon bows on the page\'s top corners and at both ends of the toolbar, and rose for the tabs, the outline and the buttons. The page you write on stays white and calm.',
  url: 'https://docs.google.com/document/u/0/',
  compatNotes: 'Made in the Web Whimsy extension on a Google Docs document, signed in, and checked on its menus, the toolbar\'s lists, comments, the Share dialog and the Docs home page. What you type keeps its own colours and fonts.',
  css: (x) => {
    let css = fs.readFileSync(path.join(here, 'blush-ribbon-docs-themed.css'), 'utf8');
    for (const hash of ['14dc9374003a', '76bd60c39869']) css = css.replaceAll(`url(ww-asset-art:${hash})`, x.svg(`bow-${hash}`, fs.readFileSync(path.join(here, `blush-ribbon-${hash}.svg`), 'utf8')));
    return css;
  },
};

export default {
  slug: 'blush-ribbon',
  name: 'Blush Ribbon',
  tags: ['pink', 'bows', 'ribbon', 'gingham', 'girly', 'soft'],
  palette,
  themes: [docsThemed],
};
