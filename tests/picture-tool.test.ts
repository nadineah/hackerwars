// The AI's picture tool engine: naming parts, the map, a part's own SVG, and the commands.
import { JSDOM } from 'jsdom';
import { applyPictureEdits, boxOf, mapText, matrixOf, nameParts, normColor, partSource, pictureMap } from '../src/shared/pictureTool';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const g = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element']) g[k] = (dom.window as any)[k];

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};
const parse = (s: string) => new g.DOMParser().parseFromString(s, 'image/svg+xml') as Document;

const scene = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
<defs><symbol id="tree"><circle cx="0" cy="-20" r="10" fill="#6c8c58"/><rect x="-2" y="-10" width="4" height="10" fill="#5b4636"/></symbol></defs>
<rect width="400" height="200" fill="#B7D2E2"/>
<g id="house" transform="translate(200 150)"><rect x="0" y="-40" width="60" height="40" fill="#dccaa8"/><path id="roof" d="M-6-38L30-70L66-38Z" fill="#66707e"/><rect id="door" x="24" y="-20" width="12" height="20" fill="#7a4a34"/></g>
<circle cx="340" cy="40" r="20" fill="#fff2cf"/>
<use href="#tree" x="80" y="160"/>
<path d="M0 170C100 150 300 150 400 170V200H0Z" fill="#7e9d63"/>
</svg>`;

// naming: unnamed top-level parts get "kind-place"; named ones keep theirs; nothing named twice
const named = nameParts(scene);
const doc = parse(named);
const ids = [...doc.documentElement.children].filter((e) => !['defs', 'style'].includes(e.localName)).map((e) => e.getAttribute('id'));
ok('every top-level part is named', ids.every(Boolean), ids);
ok('own names are kept', ids.includes('house'));
ok('others are named by kind and place', ids.includes('rect-1') && ids.includes('circle-3') && ids.includes('use-4') && ids.includes('path-5'), ids);
ok('names are unique', new Set(ids).size === ids.length);
ok('naming twice changes nothing', nameParts(named) === named);

// the map: frame, parts with boxes and colours, named parts inside top-level ones
const map = pictureMap(named)!;
ok('map has the frame', map.viewBox.join(' ') === '0 0 400 200', map.viewBox);
const house = map.parts.find((p) => p.name === 'house')!;
ok('a group\'s box includes its transform', !!house.box && house.box[0] === 194 && house.box[1] === 80 && house.box[2] === 72 && house.box[3] === 70, house.box);
ok('an inner part is placed in the picture', map.parts.find((p) => p.name === 'door')!.box!.join(',') === '224,130,12,20', map.parts.find((p) => p.name === 'door')!.box);
ok('named parts inside are listed with their owner', map.parts.some((p) => p.name === 'roof' && p.inside === 'house') && map.parts.some((p) => p.name === 'door' && p.inside === 'house'));
const tree = map.parts.find((p) => p.name === 'use-4')!;
ok('a use is placed where its symbol draws', !!tree.box && tree.box[0] === 70 && tree.box[1] === 130 && tree.box[2] === 20 && tree.box[3] === 30, tree.box);
ok('colours are lowercase, most used first', house.colors[0] === '#dccaa8' && map.parts.find((p) => p.name === 'rect-1')!.colors[0] === '#b7d2e2', house.colors);
ok('the map reads as one line a part', mapText(map).split('\n')[0] === 'viewBox 0 0 400 200' && mapText(map).includes('  roof (path in house) at'));

// a part's own SVG
ok('a part\'s source', partSource(named, 'roof') === '<path id="roof" d="M-6-38L30-70L66-38Z" fill="#66707e"/>', partSource(named, 'roof'));
ok('no source for an unknown name', partSource(named, 'nope') === null && partSource(named, '"><x') === null);

// commands
const run = (edits: unknown) => applyPictureEdits(named, edits);
let r = run([{ do: 'replace', part: 'roof', svg: '<path d="M-8-38L30-80L68-38Z" fill="#7d4e3a"/>' }]);
ok('replace keeps the name', partSource(r.svg, 'roof') === '<path d="M-8-38L30-80L68-38Z" fill="#7d4e3a" id="roof"/>' && r.done === 1, partSource(r.svg, 'roof'));
r = run([{ do: 'replace', part: 'door', svg: '<rect x="24" y="-20" width="12" height="20"/><circle cx="33" cy="-10" r="1"/>' }]);
ok('replace with several elements groups them under the name', /<g id="door"><rect[^>]*\/><circle[^>]*\/><\/g>/.test(r.svg), r.svg);
r = run([{ do: 'replace', part: 'roof', svg: '<path id="house" d="M0 0"/>' }]);
ok('replace may not take a name used elsewhere', r.done === 0 && r.problems[0].includes('house'), r.problems);
r = run([{ do: 'replace', part: 'roof', svg: '<path d="M0 0' }]);
ok('unreadable SVG is said', r.done === 0 && /could not be read/.test(r.problems[0]), r.problems);

r = run([{ do: 'add', svg: '<g id="smoke"><path d="M220 80q-10-10 0-20" stroke="#fff"/></g>' }]);
ok('add goes on top', r.done === 1 && parse(r.svg).documentElement.lastElementChild?.getAttribute('id') === 'smoke');
r = run([{ do: 'add', svg: '<circle id="knob" cx="34" cy="-10" r="1"/>', into: 'house' }]);
ok('add into a part', r.done === 1 && parse(r.svg).getElementById('knob')?.parentElement?.getAttribute('id') === 'house');
r = run([{ do: 'add', svg: '<circle id="moon" cx="40" cy="40" r="10"/>', before: 'house' }]);
ok('add before a part', r.done === 1 && parse(r.svg).getElementById('house')?.previousElementSibling?.getAttribute('id') === 'moon');

r = run([{ do: 'remove', part: 'circle-3' }]);
ok('remove', r.done === 1 && !parse(r.svg).getElementById('circle-3'));
r = run([{ do: 'remove', part: 'chimney' }]);
ok('an unknown part names the parts there are', r.done === 0 && r.problems[0].includes('no part named "chimney"') && r.problems[0].includes('house'), r.problems);

r = run([{ do: 'recolor', from: '#B7D2E2', to: '#f6c493' }]);
ok('recolor everywhere, any case', r.done === 1 && r.svg.includes('fill="#f6c493"') && !/b7d2e2/i.test(r.svg));
r = run([{ do: 'recolor', from: '#7a4a34', to: '#2f5d3a', part: 'house' }]);
ok('recolor inside one part', r.done === 1 && partSource(r.svg, 'door')!.includes('#2f5d3a'));
r = run([{ do: 'recolor', from: '#123456', to: 'red' }]);
ok('recolor of an unused colour says the colours there are', r.done === 0 && r.problems[0].includes('#dccaa8'), r.problems);
r = run([{ do: 'recolor', from: '#7a4a34', to: 'url(http://x)' }]);
ok('recolor to anything but a colour is refused', r.done === 0);
ok('short colours compare with long ones', normColor('#ABC') === '#aabbcc');
r = run([{ do: 'recolor', from: '#b7d2e2', to: 'linear-gradient(180deg, #a9c6d8, #f6c493)' }]);
const grad = parse(r.svg).getElementById('ww-gradient-1');
ok('recolor to a gradient makes the picture\'s own', r.done === 1 && grad?.localName === 'linearGradient' && grad.closest('defs') !== null && parse(r.svg).getElementById('rect-1')?.getAttribute('fill') === 'url(#ww-gradient-1)', r.svg.slice(0, 400));
ok('the gradient has its stops, top to bottom', [...grad!.children].map((s) => s.getAttribute('stop-color')).join() === '#a9c6d8,#f6c493' && grad!.getAttribute('y1') === '0' && grad!.getAttribute('y2') === '1', grad && new g.XMLSerializer().serializeToString(grad));
r = run([{ do: 'recolor', from: '#b7d2e2', to: 'radial-gradient(#fff, #f6c493)' }, { do: 'recolor', from: '#fff2cf', to: 'linear-gradient(90deg, #fff, #ffd)' }]);
ok('two gradients get two names', r.done === 2 && !!parse(r.svg).getElementById('ww-gradient-1') && !!parse(r.svg).getElementById('ww-gradient-2') && parse(r.svg).getElementById('ww-gradient-1')?.localName === 'radialGradient');
r = run([{ do: 'recolor', from: '#123456', to: 'linear-gradient(#fff, #000)' }]);
ok('a gradient for an unused colour leaves nothing behind', r.done === 0 && !parse(r.svg).getElementById('ww-gradient-1'));

r = run([{ do: 'move', part: 'house', x: 20, y: -10 }]);
ok('move goes in front of its own transform', parse(r.svg).getElementById('house')?.getAttribute('transform') === 'translate(20 -10) translate(200 150)');
const moved = pictureMap(r.svg)!.parts.find((p) => p.name === 'house')!;
ok('the map follows a move', moved.box![0] === 214 && moved.box![1] === 70, moved.box);
r = run([{ do: 'scale', part: 'door', by: 2 }]);
const door = pictureMap(r.svg)!.parts.find((p) => p.name === 'door')!;
ok('scale is about the middle (and the map gives it in the picture)', door.box!.join(',') === '218,120,24,40', door.box);
r = run([{ do: 'flip', part: 'roof' }]);
const roof = pictureMap(r.svg)!.parts.find((p) => p.name === 'roof')!;
ok('flip stays in place', roof.box![0] === 194 && roof.box![2] === 72, roof.box);
r = run([{ do: 'scale', part: 'door', by: 0 }]);
ok('a silly size is refused', r.done === 0 && /0\.05 to 20/.test(r.problems[0]));

r = run([{ do: 'order', part: 'rect-1', to: 'front' }]);
ok('order to the front', parse(r.svg).documentElement.lastElementChild?.getAttribute('id') === 'rect-1');
r = run([{ do: 'order', part: 'path-5', to: 'back' }]);
const first = [...parse(r.svg).documentElement.children].find((e) => e.localName !== 'defs');
ok('order to the back (behind the rest, after defs)', first?.getAttribute('id') === 'path-5');
r = run([{ do: 'order', part: 'door', to: 'backward' }]);
ok('order one step back inside its group', parse(r.svg).getElementById('door')?.nextElementSibling?.getAttribute('id') === 'roof');

// several at once, some failing: the rest are done
r = run([{ do: 'remove', part: 'circle-3' }, { do: 'fly', part: 'house' }, { do: 'move', part: 'house', x: 1, y: 1 }]);
ok('the commands that can be done are done', r.done === 2 && r.problems.length === 1 && r.problems[0].startsWith('Edit 2'), r);
ok('no edits is said', run([]).problems[0].includes('list of commands'));
ok('the root is never a part', run([{ do: 'remove', part: 'svg' }]).done === 0);

// transforms
ok('rotate about a point', matrixOf('rotate(90 10 10)').map((n) => Math.round(n)).join(',') === '0,1,-1,0,20,0', matrixOf('rotate(90 10 10)'));
ok('a box of nothing is none', boxOf(parse('<svg xmlns="http://www.w3.org/2000/svg"><g id="e"/></svg>').getElementById('e')!) === undefined);

if (fails) process.exit(1);
