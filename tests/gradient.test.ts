// Gradients in Edit Mode: reading and writing them, and that every use survives edit validation and the sanitizer.
import { compileEdits, roundGradientBorder, validateEdits } from '../src/shared/edits';
import { addStop, currentGradient, gradientCss, gradientLayers, gradientPatch, layersOf, moveStop, pictureLayers, parseGradient, partnerOf, positionsOf, removeStop, reverseGradient, type Gradient } from '../src/shared/gradient';
import { sanitizeCss } from '../src/shared/validate';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

{
  // what holds a player: a rule that could dim or block it from outside is kept off the holder, but a ::before/::after
  // layer's own settings never reach the player (YouTube's whole app holds one: its backdrop layer was dropped)
  const P = ':where(:not([data-ww-player],[data-ww-player] *))';
  const H = ':where(:not([data-ww-holds-player]))';
  const out = sanitizeCss('ytd-app::before{content:"";position:fixed;inset:0;pointer-events:none}ytd-app{opacity:.5}#a::after{opacity:.3}#b{pointer-events:none}#c{color:red}', P, H);
  ok('a backdrop layer of what holds a player is kept (pointer-events on the layer only)', /ytd-app:where\(:not\(\[data-ww-player\],\[data-ww-player\] \*\)\)::before\{/.test(out), out);
  ok('...and so is an ::after layer with opacity', /#a:where\(:not\(\[data-ww-player\],\[data-ww-player\] \*\)\)::after\{/.test(out), out);
  ok('opacity or pointer-events on the holder itself is still kept off it', /ytd-app:where\(:not\(\[data-ww-player\],\[data-ww-player\] \*\)\):where\(:not\(\[data-ww-holds-player\]\)\)\{opacity/.test(out) && /#b:where\(:not\(\[data-ww-player\],\[data-ww-player\] \*\)\):where\(:not\(\[data-ww-holds-player\]\)\)\{pointer-events/.test(out), out);
  ok('a colour needs no holder guard', /#c:where\(:not\(\[data-ww-player\],\[data-ww-player\] \*\)\)\{color/.test(out), out);
}

{
  // what made designs sluggish is taken out (measured on YouTube, 2026-12-20)
  const out = sanitizeCss('ytd-app,ytd-browse{background-attachment:fixed;background-image:linear-gradient(red,blue)}#a{background:url(ww-asset-art:0123456789ab) center/cover fixed no-repeat}html{background-attachment:fixed}html,body{background-attachment:fixed}');
  ok('a fixed background on a part of the page scrolls instead (repainted at every scroll step)', /ytd-app,ytd-browse\{background-attachment:scroll/.test(out) && /#a\{background:url\([^)]*\) ?center\/cover scroll no-repeat/.test(out), out);
  ok('...the page root keeps it', /html\{background-attachment:fixed\}/.test(out) && /html,body\{background-attachment:fixed\}/.test(out), out);
  const anim = sanitizeCss('@keyframes glow{0%,to{box-shadow:0 0 4px gold}50%{box-shadow:0 0 18px gold}}@keyframes float{0%{transform:none}to{transform:translateY(4px);opacity:.8}}@media (prefers-reduced-motion:no-preference){.a{animation:glow 5s ease-in-out infinite}.b{animation:float 6s infinite}.c{animation:float 6s infinite,glow 4s infinite}.d{animation-name:glow;animation-duration:3s;animation-iteration-count:infinite}}');
  ok('a never-ending animation that repaints (a glowing shadow) runs a few times and rests', /\.a\{animation:glow 5s ease-in-out 3\}/.test(anim) && /\.d\{[^}]*animation-iteration-count:3/.test(anim), anim);
  ok('...transform and opacity keep moving for ever (the graphics card moves them)', /\.b\{animation:float 6s infinite\}/.test(anim), anim);
  ok('...one layer at a time', /\.c\{animation:float 6s infinite,glow 4s 3\}/.test(anim), anim);
  ok('...the keyframes themselves are unchanged', /@keyframes glow\{/.test(anim) && /box-shadow:0 0 18px gold/.test(anim), anim);
}

const g: Gradient = { kind: 'linear', angle: 135, stops: ['#7a5ea8', '#f6c177'] };
ok('writes a linear gradient', gradientCss(g) === 'linear-gradient(135deg, #7a5ea8, #f6c177)', gradientCss(g));
ok('writes a radial one', gradientCss({ ...g, kind: 'radial' }) === 'radial-gradient(circle, #7a5ea8, #f6c177)');
ok('reads back what it wrote', JSON.stringify(parseGradient(gradientCss(g))) === JSON.stringify(g), parseGradient(gradientCss(g)));
const computed = parseGradient('linear-gradient(135deg, rgb(122, 94, 168) 0%, rgba(246, 193, 119, 0.5) 100%)');
ok('reads the browser computed form (rgb stops with commas, positions)', !!computed && computed.stops.length === 2 && computed.stops[1] === 'rgba(246, 193, 119, 0.5)', computed);
ok('reads "to right" as 90deg', parseGradient('linear-gradient(to right, red, blue)')?.angle === 90);
ok('reads a radial with a shape', parseGradient('radial-gradient(circle at center, red, blue)')?.kind === 'radial');
ok('reads a border-image value (with its slice)', parseGradient('linear-gradient(90deg, red, blue) 1')?.angle === 90);
ok('not a gradient: a picture, several layers, none', parseGradient('url("data:image/png;base64,AA")') === null && parseGradient('linear-gradient(red, blue), url(x)') === null && parseGradient('none') === null);
ok('up to four colours are kept, more are cut to four', parseGradient('linear-gradient(90deg, red, green, blue, black)')?.stops.length === 4 && parseGradient('linear-gradient(90deg, red, green, blue, black, white)')?.stops.length === 4);

// where each colour sits
const placedG: Gradient = { ...g, at: [10, 70] };
ok('positions are written', gradientCss(placedG) === 'linear-gradient(135deg, #7a5ea8 10%, #f6c177 70%)', gradientCss(placedG));
ok('even positions are written as before (none)', gradientCss({ ...g, at: [0, 100] }) === gradientCss(g));
ok('positions are read back', JSON.stringify(parseGradient(gradientCss(placedG))?.at) === '[10,70]', parseGradient(gradientCss(placedG)));
ok('the computed form at 0% and 100% reads as even (no positions)', parseGradient('linear-gradient(90deg, rgb(255, 0, 0) 0%, rgb(0, 0, 255) 100%)')?.at === undefined);
ok('positions in px are not kept (spread evenly)', parseGradient('linear-gradient(90deg, red 10px, blue 80px)')?.at === undefined);
ok('a stop without a position is placed as CSS places it', JSON.stringify(parseGradient('linear-gradient(90deg, red 20%, blue)')?.at) === '[20,100]' && JSON.stringify(parseGradient('linear-gradient(90deg, red, green 30%, blue, white)')?.at) === '[0,30,65,100]', [parseGradient('linear-gradient(90deg, red 20%, blue)')?.at, parseGradient('linear-gradient(90deg, red, green 30%, blue, white)')?.at]);
ok('a position before an earlier one is moved up to it', JSON.stringify(parseGradient('linear-gradient(90deg, red 60%, blue 20%)')?.at) === '[60,60]');
ok('positionsOf spreads evenly when none are set', JSON.stringify(positionsOf({ ...g, stops: ['red', 'green', 'blue'] })) === '[0,50,100]');
const moved = moveStop(placedG, 0, 90);
ok('a colour moved past its neighbour stops at it (a sharp edge)', JSON.stringify(moved.at) === '[70,70]', moved.at);
const added = addStop({ kind: 'linear', angle: 90, stops: ['#000000', '#ffffff'] }, 50)!;
ok('a colour added in the middle is the mix of its neighbours, in order', added.stops[1] === '#808080' && JSON.stringify(added.at) === '[0,50,100]', added);
ok('at most four colours', addStop({ ...g, stops: ['red', 'green', 'blue', 'black'] }, 30) === null);
ok('a colour taken away (never below two)', removeStop(added, 1)?.stops.length === 2 && removeStop({ ...g }, 0) === null);
const rev = reverseGradient(placedG);
ok('reversed: each colour where its mirror was', rev.stops[0] === '#f6c177' && JSON.stringify(rev.at) === '[30,90]', rev);

const text = gradientPatch('text', g);
ok('text: clipped to the text, its fill see-through, its colour the first stop', text['background-clip'] === 'text' && text['-webkit-text-fill-color'] === 'transparent' && text.color === '#7a5ea8');
ok('text off: only the gradient parts are taken away (not the colour)', Object.values(gradientPatch('text', null)).every((v) => v === null) && !('color' in gradientPatch('text', null)));
ok('border: a border image', gradientPatch('border', g)['border-image'] === `${gradientCss(g)} 1`);
const val = (css: Record<string, string>) => (p: string) => css[p] ?? '';
ok('the background reads as a gradient, unless the text uses it', !!currentGradient('background', val({ 'background-image': gradientCss(g) })) && !currentGradient('background', val({ 'background-image': gradientCss(g), '-webkit-text-fill-color': 'rgba(0, 0, 0, 0)' })) && !!currentGradient('text', val({ 'background-image': gradientCss(g), '-webkit-text-fill-color': 'rgba(0, 0, 0, 0)' })));
ok('a partner colour differs', partnerOf('#7a5ea8') !== '#7a5ea8' && /^#[0-9a-f]{6}$/.test(partnerOf('#7a5ea8')));

// every use, through validation and the sanitizer (overlay stops have an alpha)
const overlay = gradientCss({ ...g, stops: ['rgba(122, 94, 168, 0.35)', 'rgba(246, 193, 119, 0.35)'] });
const edits = validateEdits([
  { id: 'ea000001', target: { selectors: ['#a'], tag: 'div' }, label: 'a', origin: 'site', css: { ...gradientPatch('background', g), ...gradientPatch('border', g) }, updatedAt: 1 },
  { id: 'ea000002', target: { selectors: ['#b'], tag: 'h1' }, label: 'b', origin: 'site', css: gradientPatch('text', g) as Record<string, string>, hover: gradientPatch('text', { ...g, kind: 'radial' }) as Record<string, string>, updatedAt: 1 },
  { id: 'ea000003', target: { selectors: ['#c'], tag: 'div' }, label: 'c', origin: 'site', css: {}, hover: { 'background-image': overlay, 'background-color': 'transparent', opacity: '1' }, updatedAt: 1 },
]);
// validation writes values compactly ("…)1", no spaces after commas): compared by what they mean
const same = (v: string | undefined, want: Gradient) => JSON.stringify(parseGradient(v)?.stops.map((c) => c.replace(/\s+/g, '').replace(/,0\./g, ',.'))) === JSON.stringify(want.stops.map((c) => c.replace(/\s+/g, '').replace(/,0\./g, ',.'))) && parseGradient(v)?.kind === want.kind;
ok('validation keeps every gradient declaration', edits.length === 3 && same(edits[0].css['background-image'], g) && same(edits[0].css['border-image'], g) && edits[1].css['background-clip'] === 'text' && edits[1].css['-webkit-text-fill-color'] === 'transparent' && same(edits[1].hover?.['background-image'], { ...g, kind: 'radial' }) && same(edits[2].hover?.['background-image'], parseGradient(overlay)!), edits);
const out = sanitizeCss(compileEdits(edits));
ok('the compiled gradients survive the sanitizer', out.includes('linear-gradient(135deg') && out.includes('radial-gradient(circle') && /background-clip:\s*text/.test(out) && /background-clip:\s*padding-box,\s*border-box/.test(out) && out.includes('rgba('), out);
const placedEdit = validateEdits([{ id: 'ea000004', target: { selectors: ['#d'], tag: 'div' }, label: 'd', origin: 'site', css: gradientPatch('background', { ...g, at: [15, 60] }) as Record<string, string>, updatedAt: 1 }]);
const placedOut = sanitizeCss(compileEdits(placedEdit));
ok('positions survive validation and the sanitizer', JSON.stringify(parseGradient(placedEdit[0]?.css['background-image'])?.at) === '[15,60]' && placedOut.includes('15%') && placedOut.includes('60%'), [placedEdit[0]?.css, placedOut]);

// a gradient behind a picture: the picture stays on top, the gradient is the box's background
{
  const pic = 'url("ww-asset-art:0123456789ab")';
  const g: Gradient = { kind: 'linear', angle: 90, stops: ['#ff0000', '#0000ff'] };
  const on = gradientPatch('background', g, undefined, pic)['background-image']!;
  ok('a gradient keeps the picture, on top', on === `${pic}, ${gradientCss(g)}`, on);
  ok('the gradient is read back from behind the picture', JSON.stringify(currentGradient('background', (p) => (p === 'background-image' ? on : ''))?.stops) === '["#ff0000","#0000ff"]');
  ok('taking the gradient away keeps the picture', gradientPatch('background', null, undefined, on)['background-image'] === pic);
  ok('no picture and no gradient: none', gradientPatch('background', null, undefined, gradientCss(g))['background-image'] === 'none');
  ok('layers split at top-level commas only', JSON.stringify(layersOf('url("a,b"), linear-gradient(90deg, red, blue)')) === JSON.stringify(['url("a,b")', 'linear-gradient(90deg, red, blue)']));
  ok('a value cut short gives no pictures (they would be broken)', pictureLayers('url("data:image/svg+xml,abc…').length === 0 && gradientLayers(on).length === 1);
}

// a gradient border under a picture: the picture on top, then the fill, then the border's gradient
{
  const pic = 'url("ww-asset-art:0123456789ab")';
  const out = roundGradientBorder({ 'border-image': 'linear-gradient(90deg, red, blue) 1', 'background-color': '#222222', 'background-image': pic });
  const layers = layersOf(out['background-image']);
  ok('a gradient border keeps the picture on top, with the fill under it', layers[0] === pic && /#222222/.test(layers[1]) && /red/.test(layers[2]) && layers.length === 3, out);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
