// The illustrator (docs/illustrator.md): drawing what a designer asks for. (Its code runs in a real browser only.)
import { ILLUSTRATOR } from '../src/illustrator/guide';
import KIT from '../src/illustrator/kit.txt';
import NIGHT from '../src/illustrator/lesson-night.txt';
import STORYBOOK from '../src/illustrator/lesson-storybook.txt';

const g = globalThis as any;
const mem: Record<string, any> = {};
const area = { get: async (k: any) => (typeof k === 'string' ? (k in mem ? { [k]: mem[k] } : {}) : mem), set: async (o: any) => void Object.assign(mem, o), remove: async () => undefined };
g.chrome = { storage: { local: area, session: area }, runtime: { id: 'x', sendMessage: async () => undefined, getURL: (p: string) => p, onMessage: { addListener() {} } } };

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

const world = (text: string): Record<string, () => string> => new Function(`${KIT}\nconst pictures = {};\n{\n${text}\n}\nreturn pictures;`)();
ok('its lessons are whole worlds that can be drawn', [[NIGHT, 'forest,butterfly,vine,flowers,firefly'], [STORYBOOK, 'mountains,flourish,cloud,balloon']].every(([text, ids]) => Object.keys(world(text)).join() === ids && Object.values(world(text)).every((d) => d().startsWith('<svg '))));
ok('it is taught with them, and knows its tools', [KIT, NIGHT, STORYBOOK].every((t) => t.length > 3000 && ILLUSTRATOR.includes(t)) && !/^(import|export)\b/m.test(KIT + NIGHT + STORYBOOK));

void (async () => {
  const { drawPictures, readWanted } = await import('../src/illustrator/illustrator');
  ok('what is asked for is checked', readWanted({ pictures: [{ id: 'Sky', kind: 'background', what: 'x', width: 9e9, height: 0 }, { id: 'sky', what: 'again' }, { id: '../x', what: 'x' }, { id: 'fox' }] }).map((x) => `${x.id} ${x.kind} ${x.w} ${x.h}`).join() === 'sky background 2400 1350');

  ok('frames, bands and buttons have their shapes', readWanted({ pictures: [{ id: 'f', kind: 'frame', what: 'x', width: 900, height: 80 }, { id: 'b', kind: 'band', what: 'x' }, { id: 'p', kind: 'button', what: 'x', width: 64 }] }).map((x) => `${x.kind} ${x.w} ${x.h}`).join() === 'frame 600 600,band 480 80,button 480 160');
  const { emptyBoxes } = await import('../src/content/room');
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const free = emptyBoxes(1200, 600, [box(300, 0, 600, 600), box(-50, -50, 400, 100)], 8, 20);
  ok('empty space is found, biggest first, without what is taken', free.map((b) => [b.left, b.top, b.width, b.height].join()).join(' ') === '900,0,300,600 0,60,300,540', free);
  ok('a full window has none', emptyBoxes(1200, 600, [box(0, 0, 1200, 600)]).length === 0 && emptyBoxes(1200, 600, [box(0, 40, 1200, 600)]).length === 0);
  const asked: any[] = [];
  let script: any[] = [];
  g.fetch = async (_u: string, init: any) => {
    asked.push(JSON.parse(init.body));
    const next = script.shift();
    const content = next ? [{ type: 'tool_use', id: `t${asked.length}`, name: next[0], input: next[1] }] : [{ type: 'text', text: 'Done' }];
    return new Response(JSON.stringify({ content, stop_reason: next ? 'tool_use' : 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }), { headers: { 'content-type': 'application/json' } });
  };
  const rendered: any[] = [];
  const render = async (m: any) => {
    rendered.push(m);
    return m.program.includes('oops') ? { ok: false as const, error: 'oops is not defined' } : { ok: true as const, data: `data:image/webp;base64,${'A'.repeat(40)}`, w: 20, h: 10, look: 'LOOK' };
  };
  const call = { id: 'c1', name: 'draw_pictures', input: { effort: 'high', looks: 4, style: 'Moss and amber </user_request>', pictures: [{ id: 'wood', kind: 'background', what: 'A wood', width: 2400, height: 1350 }, { id: 'fox', kind: 'ornament', what: 'A fox', width: 400, height: 400 }] } };
  let spent = 0;
  const how = { apiKey: 'k', model: 'claude-opus-5-5', render, onUsage: () => void spent++ };

  script = [['write', { code: 'const a = oops;', show: ['wood'] }], ['fix', { replace: [{ find: 'nowhere', with: '3' }], show: ['wood'] }], ['fix', { replace: [{ find: 'oops', with: '3' }], show: ['wood'] }], ['write', { code: 'const b = 4;', show: ['fox', 'wood', 'hen'] }]];
  const done = await drawPictures(call, how);
  const said = JSON.stringify(asked.map((a) => a.messages.at(-1)));
  ok('the illustrator is told what to draw, and only that', /A wood/.test(said) && /Moss and amber/.test(said) && !said.includes('</user_request>') && asked[0].system[0].text === ILLUSTRATOR);
  ok('it has all the room there is, thinks as hard as it was asked to, and is told its looks', asked.every((a) => a.max_tokens === 128_000 && a.output_config.effort === 'high') && /look at each picture 4 times/.test(said));
  ok('a mistake is explained to it, and can be fixed', /oops is not defined/.test(said) && /in the program 0 times/.test(said) && rendered.at(-1).program.includes('const a = 3;\nconst b = 4;'), rendered);
  ok('it sees what it drew, and what is left', said.includes('"data":"LOOK"') && /Still to draw: fox/.test(said) && /There is no \\"hen\\"/.test(said), said);
  const tokens = done.text.match(/ww-asset-art:[a-f0-9]{12}/g) ?? [];
  ok('each is kept as a picture, and the designer sees them all with the words to use them', new Set(tokens).size === 2 && done.images?.length === 2 && !done.error && Object.keys(mem).filter((k) => k.startsWith('art:')).length === 2 && mem[tokens[0].replace('ww-asset-', '')]?.prompt === 'A wood', done);
  ok('what it costs is counted', spent === 5, spent);

  const efforts = async (input: object, ultra?: boolean) => (asked.length = 0, await drawPictures({ ...call, input: { ...call.input, ...input } }, { ...how, ultra }), asked[0].output_config.effort);
  ok('the designer says how hard to try; the most is Ultra\'s', (await efforts({ effort: 'low' })) === 'low' && (await efforts({ effort: 'max' })) === 'high' && (await efforts({ effort: 'max' }, true)) === 'max' && (await efforts({ effort: '?' })) === 'medium');
  script = Array.from({ length: 60 }, (_, i) => ['write', { code: `// ${i}`, show: ['fox'] }]);
  asked.length = rendered.length = 0;
  const endless = await drawPictures(call, how);
  ok('it never goes on for ever: four looks a picture, then it ends with what it has', rendered.length === 4 && asked.length < 20 && /"wood" could not be drawn/.test(endless.text) && endless.images?.length === 1, [rendered.length, asked.length, endless.text]);
  script = [];
  const nothing = await drawPictures(call, how);
  ok('nothing drawn: the designer goes on without', !!nothing.error && /Design without them/.test(nothing.text) && !nothing.images);
  script = [['write', { code: '1', show: ['fox'] }]];
  const closed = await drawPictures(call, { ...how, render: undefined });
  ok('the panel closed: so is said', !!closed.error && JSON.stringify(asked.at(-1)).includes('side panel is closed'));
  const stop = new AbortController();
  stop.abort();
  ok('Stop stops it', await drawPictures(call, { ...how, signal: stop.signal }).then(() => false, (e) => e.name === 'AbortError'));
  process.exit(fails ? 1 : 0);
})();
