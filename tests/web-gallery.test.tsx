import { renderToStaticMarkup } from '../web/node_modules/react-dom/server'; // (the website's own React, as its components use)
import { createElement } from '../web/node_modules/react';
import PreviewGallery from '../web/src/components/PreviewGallery';

// (built with the website's React: elements from another copy of React are not taken)
const render = (shots: { src: string; alt: string; label?: string }[]) => renderToStaticMarkup(createElement(PreviewGallery, { shots, title: 'T' }));

let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : String(x).slice(0, 400)); };
const shot = (n: number, label?: string) => ({ src: `/media/m${n}`, alt: `picture ${n}`, ...(label ? { label } : {}) });

ok('no pictures: nothing', render([]) === '');

const two = render([shot(1, 'Before'), shot(2, 'After')]);
ok('before and after side by side, no stack', two.includes('/media/m1') && two.includes('/media/m2') && !two.includes('shot-stack') && !two.includes('stacked'), two);

const five = render([shot(1, 'Before'), shot(2, 'After'), shot(3), shot(4), shot(5)]);
ok('more than two: only the first two are shown on the page', five.includes('/media/m1') && five.includes('/media/m2') && !five.includes('/media/m3') && !five.includes('/media/m5'), five);
ok('...the second as a stack of cards (two cards behind it at most)', five.includes('shot-stack') && (five.match(/shot-card c/g) ?? []).length === 2, five);
ok('...saying how many more, on the picture and under it', five.includes('+3') && five.includes('3 more pictures'), five);
ok('...and its button says so to screen readers', five.includes('Show the “After” picture large, and 3 more'), five);

const three = render([shot(1, 'Before'), shot(2, 'After'), shot(3)]);
ok('one more: one card behind, "1 more picture"', (three.match(/shot-card c/g) ?? []).length === 1 && three.includes('1 more picture<') && three.includes('+1'), three);

const unlabelled = render([shot(1), shot(2), shot(3)]);
ok('pictures without labels still say how many more', unlabelled.includes('1 more picture') && !unlabelled.includes(' · 1 more'), unlabelled);

if (fails) process.exit(1);
