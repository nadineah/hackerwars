// The picture tool's drawing vocabulary: tags worked out into plain SVG, the same every time, within limits.
import { JSDOM } from 'jsdom';
import { dice, expandDrawing, MAX_MADE } from '../src/shared/drawingKit';
import { pictureWork } from '../src/content/picture';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const g = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element']) g[k] = (dom.window as any)[k];

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const parse = (s: string) => new g.DOMParser().parseFromString(s, 'image/svg+xml') as Document;
const pic = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 500"><defs><symbol id="flower"><circle r="5" fill="#f6b9c2"/></symbol><symbol id="tree"><path d="M0-20L8 0H-8Z"/></symbol></defs>${body}</svg>`;

// dice: the same numbers for the same seed
const a = dice(7);
const b = dice(7);
ok('the same seed gives the same numbers', [a.next(), a.next(), a.next()].join() === [b.next(), b.next(), b.next()].join());
ok('a different seed gives others', dice(8).next() !== dice(7).next());

// scatter
let r = expandDrawing(pic('<ww-scatter id="meadow" href="#flower" count="30" x="0" y="400" width="1000" height="80" size="0.5-1.5" turn="-20-20" fill="#fff|#f6b9c2" flip="0.5" opacity="0.6-1" seed="3"/>'));
let doc = parse(r.svg);
const uses = [...doc.getElementById('meadow')!.querySelectorAll('use')];
ok('scatter makes that many copies in a group that keeps the name', uses.length === 30 && r.made === 30 && !doc.querySelector('ww-scatter'), r.svg.slice(0, 300));
ok('every copy is inside the area', uses.every((u) => { const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(u.getAttribute('transform')!)!; return +m[1] >= 0 && +m[1] <= 1000 && +m[2] >= 400 && +m[2] <= 480; }));
ok('copies differ in size, turn and colour', new Set(uses.map((u) => u.getAttribute('transform'))).size === 30 && new Set(uses.map((u) => u.getAttribute('fill'))).size === 2);
ok('some are flipped, some not', uses.some((u) => /scale\(-/.test(u.getAttribute('transform')!)) && uses.some((u) => !/scale\(-/.test(u.getAttribute('transform')!)));
ok('lower copies are drawn in front', uses.map((u) => +/translate\([-\d.]+ ([-\d.]+)\)/.exec(u.getAttribute('transform')!)![1]).every((y, i, all) => i === 0 || y >= all[i - 1]));
ok('the same tag gives the same picture', expandDrawing(pic('<ww-scatter href="#flower" count="9" seed="4"/>')).svg === expandDrawing(pic('<ww-scatter href="#flower" count="9" seed="4"/>')).svg);
r = expandDrawing(pic('<ww-scatter href="#nothing" count="5"/>'));
ok('scatter of a shape that is not there is said, and dropped', r.made === 0 && /href must name a shape/.test(r.problems[0]) && !/ww-scatter/.test(r.svg));
r = expandDrawing(pic('<ww-scatter href="#flower" count="5" fill="url(http://x)|#abc"/>'));
ok('only plain colours are used', !r.svg.includes('url(http') && /fill="#abc"/.test(r.svg));
r = expandDrawing(pic('<ww-scatter href="#flower" count="999999"/>'));
ok('a huge count is held to the limit', r.made === 1000);

// hills and ridges
r = expandDrawing(pic('<ww-hills id="ground" y="380" rise="60" bumps="5" fill="#9db77a" seed="2"/>'));
const hill = parse(r.svg).getElementById('ground')!.querySelector('path')!;
ok('hills are one path across the picture down to its bottom', /^M0 500V[\d.]+C/.test(hill.getAttribute('d')!) && (hill.getAttribute('d')!.match(/C/g) ?? []).length === 5 && hill.getAttribute('d')!.endsWith('V500Z') && hill.getAttribute('fill') === '#9db77a', hill.getAttribute('d'));
r = expandDrawing(pic('<ww-ridge id="peaks" y="300" rise="200" peaks="4" fill="#b1a8c7" snow="#ffffff" seed="9"/>'));
const ridge = parse(r.svg).getElementById('peaks')!.querySelectorAll('path');
ok('a ridge has its mountains and, with snow, their caps', ridge.length === 2 && ridge[1].getAttribute('fill') === '#ffffff' && (ridge[1].getAttribute('d')!.match(/M/g) ?? []).length === 4);
const tops = [...ridge[0].getAttribute('d')!.matchAll(/L([\d.]+) ([\d.]+)/g)].map((m) => +m[2]);
ok('the peaks rise above the base, never above the rise', Math.min(...tops) >= 100 - 0.1 && Math.min(...tops) < 300);

// grass and dots
r = expandDrawing(pic('<ww-grass id="blades" x="0" y="470" width="1000" height="30" count="200" fill="#4a6a3f" seed="5"/>'));
ok('grass is one path of many blades', (parse(r.svg).getElementById('blades')!.querySelector('path')!.getAttribute('d')!.match(/M/g) ?? []).length === 200);
r = expandDrawing(pic('<ww-dots id="stars" count="50" x="0" y="0" width="1000" height="200" size="0.5-2" fill="#fff" opacity="0.3-1" seed="6"/>'));
ok('dots are circles in the area', parse(r.svg).getElementById('stars')!.querySelectorAll('circle').length === 50);

// limits, and a picture without the vocabulary
r = expandDrawing(pic(Array.from({ length: 6 }, (_, i) => `<ww-scatter href="#flower" count="1000" seed="${i}"/>`).join('')));
ok('all tags together stop at the limit, and say so', r.made === MAX_MADE && r.problems.some((p) => p.includes(String(MAX_MADE))));
r = expandDrawing(pic(Array.from({ length: 6 }, (_, i) => `<ww-scatter href="#flower" count="1000" seed="${i}"/>`).join('') + Array.from({ length: 50 }, () => '<ww-hills/><ww-ridge/>').join('')));
ok('past the limit, hills and ridges are left out too', r.made === MAX_MADE && !/ww-(hills|ridge)/.test(r.svg), r.made);
ok('a picture without tags is left as it is', expandDrawing(pic('<circle r="4"/>')).svg === pic('<circle r="4"/>'));
r = expandDrawing(pic('<ww-dots count="3" opacity="0.5" transform="translate(10 0)" seed="1"/>'));
ok('the tag\'s own transform stays on its group, its opacity on each copy', /<g transform="translate\(10 0\)">/.test(r.svg) && /<circle[^>]*opacity="0.5"/.test(r.svg), r.svg);

// through the picture tool: drawn with tags, the result is plain, cleaned SVG with named parts
const drawn = pictureWork({ action: 'draw', svg: `<svg viewBox="0 0 1000 500"><defs><symbol id="flower"><circle r="5"/></symbol></defs><ww-hills id="ground" y="400" fill="#9db77a"/><ww-scatter id="meadow" href="#flower" count="12" fill="#fff" y="420" height="60"/></svg>` });
ok('the tool draws with the vocabulary', drawn.ok && !/ww-/.test(drawn.svg!) && /meadow \(g\)/.test(drawn.text!) && /ground \(g\)/.test(drawn.text!), drawn);
const edited = pictureWork({ action: 'edit', svg: drawn.svg!, edits: [{ do: 'add', svg: '<ww-dots id="sparkles" count="8" fill="#ffe" seed="2"/>' }] });
ok('an edit can add with the vocabulary too', edited.ok && parse(edited.svg!).getElementById('sparkles')!.querySelectorAll('circle').length === 8, edited);

if (fails) process.exit(1);
