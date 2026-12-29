import { renderToStaticMarkup } from '../web/node_modules/react-dom/server'; // (the website's own React, as its components use)
import { createElement } from '../web/node_modules/react';
import PreviewGallery from '../web/src/components/PreviewGallery';

// A theme page's pictures, large, one at a time (2026-12-29): as the page is first drawn, before anything moves.
// (built with the website's React: elements from another copy of React are not taken)
const render = (shots: { src: string; alt: string; label?: string }[]) => renderToStaticMarkup(createElement(PreviewGallery, { shots, title: 'T' }));

let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : String(x).slice(0, 400)); };
const shot = (n: number, label?: string) => ({ src: `/media/m${n}`, alt: `picture ${n}`, ...(label ? { label } : {}) });
/** The picture that shows (the one marked "on"). */
const showing = (html: string) => /<img[^>]*src="([^"]+)"[^>]*class="on"/.exec(html)?.[1] ?? /<img[^>]*class="on"[^>]*src="([^"]+)"/.exec(html)?.[1];

ok('no pictures: nothing', render([]) === '');

const two = render([shot(1, 'Before'), shot(2, 'After')]);
ok('with a Before and an After it opens on After (the theme itself), and says which it is', showing(two) === '/media/m2' && two.includes('hero-label">After<'), two);
ok('...with arrows and a small picture of each to go between them', two.includes('hero-arrow prev') && two.includes('hero-arrow next') && (two.match(/<button[^>]*aria-label="Show the “(Before|After)” picture"/g) ?? []).length === 2, two);
ok('...and the large one opens larger still', two.includes('aria-label="Show the “After” picture large"'), two);

const five = render([shot(1, 'Before'), shot(2, 'After'), shot(3), shot(4), shot(5)]);
ok('more pictures: every one has its small picture, none is left out', [1, 2, 3, 4, 5].every((n) => five.includes(`/media/m${n}`)) && five.includes('aria-label="Show picture 5"'), five);

const one = render([shot(1, 'After')]);
ok('a single picture: shown, with no arrows and no row of small ones', showing(one) === '/media/m1' && !one.includes('hero-arrow') && !one.includes('hero-thumbs'), one);

const unlabelled = render([shot(1), shot(2), shot(3)]);
ok('pictures without labels: the first shows, with no label on it', showing(unlabelled) === '/media/m1' && !unlabelled.includes('hero-label'), unlabelled);

if (fails) process.exit(1);
