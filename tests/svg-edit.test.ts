// Basic editing of a drawn SVG picture: its colours, line width, parts, flipping and turning, always from the original.
import { JSDOM } from 'jsdom';
import { applySvgEdits, colorsOf, hasLines, NO_EDITS, partsOf, svgFromDataUrl } from '../src/shared/svgEdit';
import { svgDataUrl } from '../src/shared/svgPicture';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const g = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element']) g[k] = (dom.window as any)[k];

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

const panda = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" width="100" height="50">
<style>.ear{fill:#222222}</style>
<defs><linearGradient id="g"><stop offset="0" stop-color="#FFEEDD"/></linearGradient></defs>
<circle id="face" cx="50" cy="25" r="20" fill="#ffffff" stroke="#222222" stroke-width="2"/>
<g class="ear"><circle cx="30" cy="8" r="6"/></g>
<rect x="0" y="0" width="10" height="10" fill="url(#g)" style="stroke:black"/>
</svg>`;

const colors = colorsOf(panda);
ok('its colours: from attributes, styles and its style sheet, as written (lowercase); not gradients or "none"', colors[0] === '#222222' && ['#ffffff', '#ffeedd', 'black'].every((c) => colors.includes(c)) && !colors.some((c) => c.startsWith('url(')), colors);
ok('it has lines', hasLines(panda) && !hasLines('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" stroke="none"/></svg>'));
ok('its parts are named by id, class or what they are; definitions and styles are not parts', JSON.stringify(partsOf(panda)) === JSON.stringify(['face', 'ear', 'rect 3']), partsOf(panda));

ok('no edits: the same drawing', !/display="none"|transform=/.test(applySvgEdits(panda, NO_EDITS)));
const recoloured = applySvgEdits(panda, { ...NO_EDITS, colors: { '#222222': '#ff0000', black: '#00ff00' } });
ok('a colour changes everywhere it is used: attributes, style sheet and style attributes', !/#222222/i.test(recoloured) && (recoloured.match(/#ff0000/g) ?? []).length === 2 && /stroke:\s*#00ff00/.test(recoloured), recoloured);
const thick = applySvgEdits(panda, { ...NO_EDITS, stroke: 2 });
ok('lines twice as thick', /stroke-width="4"/.test(thick), thick);
ok('lines at the default width get a width', /<svg[^>]*stroke-width="3"/.test(applySvgEdits('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L9 9" stroke="red"/></svg>', { ...NO_EDITS, stroke: 3 })));
const noEar = applySvgEdits(panda, { ...NO_EDITS, hidden: [1] });
ok('a part can be hidden', /<g class="ear"[^>]*display="none"/.test(noEar), noEar);
const flipped = applySvgEdits(panda, { ...NO_EDITS, flipH: true });
ok('flipped across: mirrored inside the same box, definitions and styles stay at the top', /<g transform="matrix\(-1 0 0 1 100 0\)">/.test(flipped) && /viewBox="0 0 100 50"/.test(flipped) && /<svg[^>]*>\s*<style>/.test(flipped) && !/<g transform[^>]*>\s*<defs>/.test(flipped), flipped);
const turned = applySvgEdits(panda, { ...NO_EDITS, turns: 1 });
ok('a quarter turn: turned about its middle, the box tall instead of wide', /rotate\(90 50 25\)/.test(turned) && /viewBox="25 -25 50 100"/.test(turned) && /width="50"/.test(turned) && /height="100"/.test(turned), turned);
ok('four quarter turns are none', !/rotate/.test(applySvgEdits(panda, { ...NO_EDITS, turns: 4 })));

const data = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><text>ü</text></svg>');
ok('the drawing comes back out of its stored data address, also with non-English letters', svgFromDataUrl(data)?.includes('<text>ü</text>') === true && svgFromDataUrl('data:image/webp;base64,AAAA') === null);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
