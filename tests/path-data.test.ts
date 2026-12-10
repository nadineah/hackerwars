// Editing an SVG path point by point (src/shared/pathData.ts).
import { curve, ends, handlesOf, moveHandles, movePoint, parsePath, removePoint, shapeToPath, splitSegment, straighten, toggleClosed, writePath } from '../src/shared/pathData';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};

const rel = parsePath('m10 10 h20 v20 l-20 0 z')!;
ok('relative commands are made absolute, H and V become L', writePath(rel) === 'M10 10L30 10L30 30L10 30Z', writePath(rel));
const s = parsePath('M0 0 C 0 10 10 10 10 0 S 20 -10 20 0')!;
ok('S becomes C with its first control point mirrored', writePath(s) === 'M0 0C0 10 10 10 10 0C10 -10 20 -10 20 0', writePath(s));
const t = parsePath('M0 0Q5 10 10 0T20 0')!;
ok('T becomes Q, mirrored', writePath(t) === 'M0 0Q5 10 10 0Q15 -10 20 0', writePath(t));
const arc = parsePath('M0 0a5 5 0 016 6')!;
ok('arc flags written together are read', writePath(arc) === 'M0 0A5 5 0 0 1 6 6', writePath(arc));
ok('numbers written together are read (1.5.5)', writePath(parsePath('M1.5.5L-2-3')!) === 'M1.5 0.5L-2 -3');
ok('nonsense is not a path', parsePath('hello') === null && parsePath('')!.length === 0);
ok('a Z goes back to where its part began', ends(rel)[4].end.x === 10 && ends(rel)[4].end.y === 10);

const h = handlesOf(s);
ok('each curve has two control points and an end', h.filter((x) => x.kind === 'control').length === 4 && h.filter((x) => x.kind === 'anchor').length === 3);
const moved = movePoint(s, h.find((x) => x.kind === 'anchor' && x.seg === 1)!, 0, 5);
ok('moving an end brings the control points either side of it', writePath(moved) === 'M0 0C0 10 10 15 10 5C10 -5 20 -10 20 0', writePath(moved));
const both = moveHandles(s, [h.find((x) => x.kind === 'anchor' && x.seg === 1)!, h.find((x) => x.kind === 'control' && x.seg === 1 && x.at === 2)!], 0, 5);
ok('an end and its own control point picked together move once, as one', writePath(both) === writePath(moved), writePath(both));
ok('taking a point away removes its segment', writePath(removePoint(rel, 2)) === 'M10 10L30 10L10 30Z');
ok('taking the first point away starts the part at the next', writePath(removePoint(rel, 0)) === 'M30 10L30 30L10 30Z');
ok('a point added on a line is half way along it', writePath(splitSegment(rel, 1)!) === 'M10 10L20 10L30 10L30 30L10 30Z');
const split = splitSegment(s, 1)!;
ok('...and on a curve, without changing its shape', split.length === 4 && split[1].c === 'C' && split[2].c === 'C' && Math.abs((split[1].p as number[])[4] - 5) < 0.01);
ok('a curve straightened; a line curved', writePath(straighten(s, 1)) === 'M0 0L10 0C10 -10 20 -10 20 0' && curve(rel, 1)[1].c === 'C');
ok('a part closed and opened', writePath(toggleClosed(rel, 2)) === 'M10 10L30 10L30 30L10 30' && writePath(toggleClosed(parsePath('M0 0L1 1')!, 1)) === 'M0 0L1 1Z');

const at = (o: Record<string, number>) => (n: string) => o[n] ?? 0;
ok('shapes as paths', shapeToPath('rect', at({ x: 1, y: 2, width: 3, height: 4 })) === 'M1 2L4 2L4 6L1 6Z' && shapeToPath('circle', at({ cx: 5, cy: 5, r: 2 }))!.split('C').length === 5 && shapeToPath('polygon', at({}), '0,0 5,0 5,5') === 'M0 0L5 0L5 5Z' && shapeToPath('text', at({})) === null);
ok('a rounded rect keeps its corners', shapeToPath('rect', at({ x: 0, y: 0, width: 10, height: 10, rx: 2 }))!.includes('A2 2'));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
