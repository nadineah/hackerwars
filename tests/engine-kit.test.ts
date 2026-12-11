// The design runtime (src/engine/kit.ts) run the way the sandbox runs it: inside QuickJS (src/engine/vm.ts), with
// real limits on memory, stack and time. What the model's code can reach, what it gets back, and what happens when
// it misbehaves.
import type { DesignJob, DesignJobResult } from '../src/engine/kit';
import { clampVm, VM_HARD, type VmLimits } from '../src/engine/vm';
import { loadVm, runJob, vmSettled } from './support/vm';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

const scene = {
  revision: 2,
  viewport: { w: 1280, h: 800 },
  tone: 'light',
  palette: ['#ffffff', '#111111'],
  groups: [
    { id: 'g1', kind: 'header', tag: 'header', selector: 'header', count: 1, box: [0, 0, 1280, 64], free: ['::after', '::before'] },
    { id: 'g2', kind: 'card', tag: 'div', selector: 'div.card', count: 12, box: [40, 120, 280, 200], boxes: [[40, 120, 280, 200], [340, 120, 280, 200]], within: 'g4' },
    { id: 'g3', kind: 'search', tag: 'input', selector: 'input[name="q"]', count: 1, box: [400, 12, 480, 40], within: 'g1' },
    { id: 'g4', kind: 'main', tag: 'main', selector: 'main', count: 1, box: [0, 64, 1280, 2000] },
  ],
  protected: [[400, 12, 480, 40]],
};

const run = (code: string, more: Partial<DesignJob> = {}, limits: Partial<VmLimits> = {}): DesignJobResult =>
  runJob({ code, scene, theme: { palette: { accent: '#5a8f3c' }, seed: 3 }, assets: [{ id: 'a1', w: 100, h: 50, about: 'old', parts: 'sun', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g id="sun"><circle r="5"/></g></svg>' }], draft: { decorations: [{ id: 'd1', asset: 'a1', target: 'g1', placement: 'top' }] }, nextAsset: 2, limits: { maxAssets: 3, maxSvgChars: 50_000, maxOps: 50 }, ...more }, limits);

(async () => {
await loadVm();

// ---- what a run gives back
{
  const r = run(`
    const head = scene.find('header');
    const [, , w, h] = head.box;
    const art = svg.create(w, 40);
    const d = rand(theme.seed);
    art.defs(svg.symbol('leaf', svg.path('M0 0C6 -8 16 -8 22 0C16 8 6 8 0 0Z', theme.palette.accent)));
    for (const p of geo.alongPoints([[0, 20], [w, 20]], 28)) art.add(svg.use('leaf', p.x, p.y + d.between(-6, 6), { turn: d.between(-40, 40) }));
    const id = assets.save(art, 'leaf garland');
    draft.attach(id, head.id, 'bottom', { size: '40px' });
    for (const g of scene.byKind('card')) draft.style(g.id, { 'background-color': color.mix('#ffffff', theme.palette.accent, 0.1) });
    draft.hover('g2', { 'background-color': '#eef6e8' });
    draft.theme({ concept: 'meadow' });
    log('made', id);
    return { leaves: 46 };`);
  ok('a run makes a picture and a batch', r.ok && r.assets?.length === 1 && r.assets[0].id === 'a2' && r.assets[0].svg.startsWith('<svg') && (r.assets[0].svg.match(/<use /g) ?? []).length === 46, r.error ?? r.assets?.[0].svg.length);
  const b = r.batch as { styles: { target: string; look: string; css: Record<string, string> }[]; attach: Record<string, unknown>[]; theme: Record<string, unknown> };
  ok('…the batch is plain data: styles, an attachment, the brief', b.styles.length === 2 && b.styles[1].look === 'hover' && b.attach[0].asset === 'a2' && b.attach[0].placement === 'bottom' && b.attach[0].size === '40px' && b.theme.concept === 'meadow', b);
  ok('…what the code returned and logged comes back, small', r.value === '{"leaves":46}' && r.logs?.[0] === 'made a2');
  const again = run(`const d = rand(5); return [d.next(), d.between(1, 9), d.int(1, 6), noise(4)(1.5, 2.5), noise('x').fbm(3, 4)];`);
  ok('the same seed gives the same numbers every time', again.value === run(`const d = rand(5); return [d.next(), d.between(1, 9), d.int(1, 6), noise(4)(1.5, 2.5), noise('x').fbm(3, 4)];`).value && again.ok);
}

// ---- the helpers
{
  const r = run(`
    const pts = geo.alongRect(200, 100, { r: 20, spacing: 25, offset: 6 });
    const free = geo.freeSpace([0, 0, 1280, 800], scene.protected, { minW: 200, minH: 200 });
    const sc = geo.scatter([0, 0, 1280, 64], 30, { seed: 2, minDist: 20, avoid: scene.protected });
    return { n: pts.length, first: pts[0], hit: sc.filter((p) => geo.overlaps([p.x, p.y, 0, 0], scene.protected[0])).length, sc: sc.length, free: free.length, rr: geo.roundedRect(100, 40, 8).startsWith('M8 0'), smooth: geo.smooth([[0, 0], [10, 10], [20, 0]]).startsWith('M0 0C'), blob: geo.blob(50, 50, 20, { seed: 1 }).endsWith('Z'),
      contrast: color.contrast('#000000', '#ffffff'), readable: color.contrast(color.readable('#777777', '#ffffff'), '#ffffff') >= 4.5, mix: color.mix('#000000', '#ffffff', 0.5), scale: color.scale(['#000000', '#ffffff'], 3).length, lighter: color.luminance(color.lighten('#336699', 0.2)) > color.luminance('#336699') };`);
  const v = JSON.parse(r.value ?? '{}');
  ok('geometry: points along a rounded outline, free space, a scatter that keeps clear of controls', r.ok && v.n > 20 && typeof v.first.angle === 'number' && v.hit === 0 && v.sc > 5 && v.free >= 1 && v.rr && v.smooth && v.blob, r.error ?? v);
  ok('colour: contrast, readable, mix, scale', v.contrast === 21 && v.readable && v.mix === '#808080' && v.scale === 3 && v.lighter, v);
  const a = run(`const old = assets.get('a1'); return { has: old.svg.includes('sun'), list: assets.list().length, none: assets.get('a9'), draft: draft.decorations[0].id };`);
  ok('the session\'s pictures and the draft can be read inside the code', a.value === '{"has":true,"list":1,"none":null,"draft":"d1"}', a);
}

// ---- what the code cannot do
{
  const r = run(`return [typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof importScripts, typeof indexedDB, typeof setTimeout, typeof setInterval, typeof Worker, typeof navigator, typeof self, typeof window, typeof postMessage, typeof process, typeof require, typeof console, typeof document, typeof chrome, typeof WebAssembly, typeof queueMicrotask];`);
  ok('nothing that reaches a network, storage, a timer, a page or the host exists inside the interpreter', r.value === JSON.stringify(Array(19).fill('undefined')), r.value);
  const esc = run(`const G = (function () { return this; })() || (0, eval)('this') || Function('return this')(); return [typeof G.fetch, typeof G.postMessage, typeof G.importScripts, typeof G.setTimeout, typeof G.process, Object.keys(G).filter((k) => !k.startsWith('__')).length];`);
  ok('…also for code that reaches the interpreter\'s real global another way: there is only the language there', esc.value === '["undefined","undefined","undefined","undefined","undefined",0]', esc);
  const own = run(`const G = Function('return this')(); try { G.__run = () => '{"ok":true,"batch":{"hide":["g1"]}}'; } catch (e) {} draft.style('g1', { color: '#111' }); return typeof G.__job;`);
  ok('…and tampering with the runtime\'s own entry changes nothing about this run', own.ok && (own.batch as { styles: unknown[] }).styles.length === 1, own);
  const frozen = run(`try { scene.groups[0].box[0] = 999; } catch (e) {} try { scene.viewport.w = 1; } catch (e) {} try { theme.palette.accent = 'x'; } catch (e) {} try { draft.style = null; } catch (e) {} try { assets.save = null; } catch (e) {} return [scene.groups[0].box[0], scene.viewport.w, theme.palette.accent, typeof draft.style, typeof assets.save];`);
  ok('the scene, the brief and the kit cannot be changed by the code', frozen.value === '[0,1280,"#5a8f3c","function","function"]', frozen.value);
  const proto = run(`try { Object.prototype.polluted = 1; ({}).__proto__.x = 2; } catch (e) {} draft.style('g1', { color: '#111' }); return 1;`);
  ok('a polluted prototype does not reach the host: only text comes out, and the next run starts clean', proto.ok && run('return typeof ({}).polluted;').value === 'undefined' && ({} as Record<string, unknown>).polluted === undefined);
  ok('promises are refused: the code finishes at once', !run(`return new Promise(() => {});`).ok && !run(`return (async () => 1)();`).ok);
  const state = run(`Function('return this')().kept = 41; Function('return this')().kept2 = 1; return 1;`);
  ok('nothing one run left behind is there in the next', state.ok && run(`return [typeof kept, typeof Function('return this')().kept2];`).value === '["undefined","undefined"]');
}

// ---- the layout tools write plain operations
{
  const r = run(`draft.move('g3', 'g4', 'first'); draft.reorder('g2', 'last'); draft.resize('g1', { height: '48px' }); draft.hide('g2'); draft.show('g2'); draft.arrange('g4', { as: 'grid', columns: 3, gap: '16px' }); draft.item('g2', { span: 2 }); draft.space('g4', { padding: '24px' }); draft.pin('g1', 'top'); draft.shift('g2', { dy: '-4px' }); draft.ungroup('g4'); draft.clip('g4', 'hidden'); draft.wrap('g2', 'clamp', 2); draft.resetLayout('g1'); draft.layout({ do: 'hide', target: 'g1' }); return scene.inside('g4').map((g) => g.id);`);
  const l = (r.batch as { layout: Record<string, unknown>[] }).layout;
  ok('every layout tool writes one typed operation', r.ok && l.length === 15 && l.map((o) => o.do).join() === 'move,reorder,resize,hide,show,arrange,item,space,pin,shift,ungroup,clip,wrap,reset,hide' && l[0].to === 'g4' && l[0].position === 'first' && l[5].columns === 3 && l[12].lines === 2, r.error ?? l);
  ok('scene.inside lists what a group holds', r.value === '["g2"]', r.value);
}

// ---- limits and failures
{
  const big = run(`const art = svg.create(10, 10); art.add('<rect/>'.repeat(20000)); assets.save(art);`);
  ok('a picture over the size limit is refused with the reason', !big.ok && /too large/.test(big.error ?? ''), big.error);
  ok('more pictures than allowed in one run is refused', !run(`for (let i = 0; i < 9; i++) assets.save(svg.create(10, 10).add('<rect/>'));`).ok);
  ok('more operations than allowed is refused', !run(`for (let i = 0; i < 500; i++) draft.style('g2', { color: '#111' });`).ok);
  ok('not SVG is not kept', !run(`assets.save('<html>');`).ok);
  // (the live artwork runs: Gemini and Sonnet both wrote shapes these ways, and each failed run cost a rewrite of the
  // whole picture; "not a function" named nothing)
  const forms = run(`const r = rand(3); const art = svg.create(200, 100);
    art.part('body', svg.ellipse(40, 24, 26, 15, { fill: '#c99a6b' }));
    art.add(svg.ellipse(40, 50, 3, 6, '#cb9f69', { turn: 25, opacity: 0.6 }));
    art.add(svg.circle(10, 10, 2.5, { fill: '#fdfbf7', stroke: '#e6dcce', strokeWidth: 0.5 }));
    art.add(svg.path('M0 16 Q50 10 100 16', '#889a77', { fill: 'none', stroke: '#889a77', 'stroke-width': 1.5 }));
    const g = svg.group('petals'); g.add(svg.circle(5, 5, 2.2, '#fffef8')); art.add(g);
    art.add([svg.rect(0, 0, 4, 4, '#111'), svg.polygon([[0, 0], [4, 0], [2, 4]], '#222'), svg.text(4, 90, 'a < b', '#333')]);
    if (r.bool(1)) art.add(svg.oval(100, 50, 9, 4, '#444', 30, 'opacity="0.5"'));
    const n = r.float(2, 3) + r.range(0, 1) + r.random();
    return { n: n > 2, svg: String(art) };`);
  const drawn = forms.ok ? String(JSON.parse(forms.value ?? '{}').svg ?? '') : '';
  ok('shapes take their fill and extras as designers write them (an object, camelCase, a turn), groups can be added to, lists can be added, and rand has the usual names', forms.ok && /<ellipse cx="40" cy="24" rx="26" ry="15" fill="#c99a6b"/.test(drawn) && /fill="#cb9f69" transform="rotate\(25 40 50\)" opacity="0.6"/.test(drawn) && /stroke-width="0.5"/.test(drawn) && /<g id="petals" ><circle/.test(drawn) && /<polygon points="0,0 4,0 2,4"/.test(drawn) && /a &lt; b/.test(drawn) && /rotate\(30 100 50\)" opacity="0.5"/.test(drawn), forms.ok ? drawn : forms.error);
  const named = run(`const art = svg.create(10, 10);\nart.add(svg.star(5, 5, 4, '#fc0'));`);
  ok('a call that does not exist is answered with the line itself and what there is', !named.ok && /line 2: art\.add\(svg\.star/.test(named.error ?? '') && /svg\.rect, circle, ellipse/.test(named.error ?? ''), named.error);
  const err = run(`const x = 1;\nconst y = 2;\nundefinedThing();`);
  ok('an error says what failed (and nothing is returned)', !err.ok && /undefinedThing/.test(err.error ?? '') && !err.batch && !err.assets, err);
  ok('…with the line of the model\'s own code', /line 3/.test(err.error ?? ''), err.error);
  const huge = run(`for (let i = 0; i < 40; i++) draft.css('a'.repeat(9000));`);
  ok('operations too large to send are refused', !huge.ok && /too large/.test(huge.error ?? ''), huge.error);
  ok('a returned value is cut short', (run(`return 'x'.repeat(5000);`).value ?? '').length === 1500);

  // time: stopped by the interpreter itself, on the deadline
  let t0 = Date.now();
  const loop = run('for (;;) {}', {}, { ms: 300 });
  ok('an endless loop is stopped at the deadline, by the interpreter', !loop.ok && /more than 0\.3 seconds/.test(loop.error ?? '') && Date.now() - t0 < 2500, [loop.error, Date.now() - t0]);
  const caught = run('try { for (;;) {} } catch (e) { } return 1;', {}, { ms: 300 });
  ok('…a loop that tries to catch its own stopping is stopped all the same', !caught.ok && /stopped/.test(caught.error ?? ''), caught);
  const again = run('for (;;) { try { for (;;) {} } catch (e) {} }', {}, { ms: 300 });
  ok('…and one that starts again after being stopped', !again.ok && /stopped/.test(again.error ?? ''), again);
  const steps = run('for (;;) {}', {}, { ms: 5000, maxChecks: 1000 });
  ok('a step limit stops a run whatever the clock says', !steps.ok && /too many steps/.test(steps.error ?? ''), steps.error);

  // memory: a real cap
  t0 = Date.now();
  const mem = run('const keep = []; for (;;) keep.push({ a: keep.length, b: "v" + keep.length });', {}, { ms: 8000, memoryBytes: 16 * 1024 * 1024 });
  ok('code that allocates without end hits the memory cap and is stopped', !mem.ok && /16 MB of memory/.test(mem.error ?? ''), [mem.error, Date.now() - t0]);
  const str = run('let s = "x"; for (;;) s += s;', {}, { ms: 5000, memoryBytes: 16 * 1024 * 1024 });
  ok('…one endless string is refused by the interpreter before it gets there', !str.ok && /memory|too long/.test(str.error ?? ''), str.error);
  const buf = run('const keep = []; for (;;) keep.push(new Uint8Array(4 * 1024 * 1024));', {}, { ms: 5000, memoryBytes: 16 * 1024 * 1024 });
  ok('…and raw buffers: they count against the same cap', !buf.ok && /memory|failed/.test(buf.error ?? ''), buf.error);
  const hidden = run('try { const keep = []; for (;;) keep.push({ a: keep.length }); } catch (e) { return "caught"; }', {}, { ms: 8000, memoryBytes: 16 * 1024 * 1024 });
  ok('…code that catches the failure has still not passed the cap (it is told, or it carries on within it)', hidden.ok ? hidden.value === 'caught' : /memory|stopped/.test(hidden.error ?? ''), hidden);
  ok('the host is untouched afterwards: the next run works', run('return 1 + 1;').value === '2');
  const deep = run('const f = () => f(); f();');
  ok('endless recursion ends with an error', !deep.ok && /deep|stack|failed/i.test(deep.error ?? ''), deep.error);
  await vmSettled();
  ok('…and whatever state that left the interpreter in, the next run gets a working one', run('return 2 + 2;').value === '4');

  const c = clampVm({ ms: 600_000, memoryBytes: 1e12, stackBytes: 1e9, maxChecks: 1e12 });
  ok('no caller can raise the limits past the ceilings', c.ms === VM_HARD.ms && c.memoryBytes === VM_HARD.memoryBytes && c.stackBytes === VM_HARD.stackBytes && c.maxChecks === VM_HARD.maxChecks && clampVm({ memoryBytes: 1 }).memoryBytes === 8 * 1024 * 1024);
}

// ---- a group, in every form a designer writes it (a shape taken for the name made a picture nothing could use)
{
  const g = (code: string) => String(run(`return ${code};`).value ?? '');
  const c = 'svg.circle(1, 2, 3, "#f00")';
  ok('group(id, body, more)', /^<g id="sun" opacity="0.5"><circle[^>]*\/><\/g>$/.test(g(`svg.group("sun", ${c}, 'opacity="0.5"')`)), g(`svg.group("sun", ${c}, 'opacity="0.5"')`));
  ok('group(id, shape, shape)', (g(`svg.group("sun", ${c}, ${c})`).match(/<circle/g) ?? []).length === 2 && g(`svg.group("sun", ${c}, ${c})`).startsWith('<g id="sun"'));
  ok('group(shape, shape): no name, both drawn', /^<g\s*><circle[^>]*\/><circle[^>]*\/><\/g>$/.test(g(`svg.group(${c}, ${c})`)), g(`svg.group(${c}, ${c})`));
  ok('group({attributes}, shape)', /^<g transform="rotate\(5\)"><circle[^>]*\/><\/g>$/.test(g(`svg.group({ transform: "rotate(5)" }, ${c})`)), g(`svg.group({ transform: "rotate(5)" }, ${c})`));
  ok('group({attributes}) alone is one to add to', /^<g opacity="0.4"><circle[^>]*\/><\/g>$/.test(g(`String(svg.group({ opacity: 0.4 }).add(${c}))`)), g(`String(svg.group({ opacity: 0.4 }).add(${c}))`));
  ok('group(id) alone is one to add to, as before', /^<g id="hill"\s*><circle[^>]*\/><\/g>$/.test(g(`String(svg.group("hill").add(${c}))`)), g(`String(svg.group("hill").add(${c}))`));
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
})();
