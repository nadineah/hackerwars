// The illustrator changes a picture (owner, 2026-12-24): what it is asked, what it may answer, how a picture waits
// for room on our server, and how much a drawing may write.
import { JSDOM } from 'jsdom';
import { AiFailure } from '../src/shared/failure';
import { answersMouse, askIllustrator, changeRequest, drawingLimit, FROM_PHOTO, INLINE_FOR_MOUSE, MOTION, PICTURE_SCRIPT, pictureScript, readChange } from '../src/background/illustrator';
import { generatorWorker } from '../src/sandbox/worker';
import { inlineSvg } from '../src/shared/inlineSvg';
import { notNow, ROOM, roomFreed, whenThereIsRoom } from '../src/background/net';
import { pictureWork } from '../src/content/picture';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const g = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element', 'document']) g[k] = (dom.window as any)[k];

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};

const PEBBLE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><g id="pebble"><path d="M10 30C10 10 90 10 90 30S10 50 10 30Z" fill="#7fc8c0"/></g><g id="rim"><path d="M14 30C14 14 86 14 86 30" fill="none" stroke="#ffffff"/></g></svg>';

(async () => {
  // ---- what the illustrator is sent, and what it may answer
  const named = pictureWork({ action: 'named', svg: PEBBLE });
  ok('the picture goes to the illustrator cleaned, with its parts named, and with its parts map', named.ok && /id="pebble"/.test(named.svg ?? '') && /pebble/.test(named.text ?? '') && /rim/.test(named.text ?? ''), named);
  const ask = changeRequest({ svg: named.svg!, description: 'A piece of sea glass', change: 'make it translucent with a bright frosted rim' });
  ok('it is told what the picture shows, the change, the picture as it is, and to change only what was asked', /What it shows: A piece of sea glass/.test(ask) && /The change: make it translucent with a bright frosted rim/.test(ask) && ask.includes(named.svg!) && /everything you do not name stays exactly as it is/.test(ask) && /Keep the viewBox and the names/.test(ask));
  ok('...with every edit command, to answer with those and not the whole picture', ['replace', 'add', 'remove', 'recolor', 'move', 'scale', 'flip', 'order'].every((d) => ask.includes(`"do":"${d}"`)) && /Reply with a JSON list of edit commands and nothing else/.test(ask) && /If the change touches most of the picture, reply with the whole changed SVG/.test(ask));
  const commands = readChange('Here you go:\n```json\n[{"do":"recolor","from":"#7fc8c0","to":"#a8e6df","part":"pebble"},{"do":"add","svg":"<g id=\\"shine\\"><path d=\\"M30 18L50 14\\" stroke=\\"#fff\\"/></g>"}]\n```');
  ok('an answer of commands is read as commands (whatever is written around it, and with SVG inside them)', !!commands && 'edits' in commands && commands.edits.length === 2, commands);
  const whole = readChange('Sure.\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><g id="pebble"><circle r="5"/></g></svg>');
  ok('...a whole picture as a whole picture, and anything else as nothing', !!whole && 'svg' in whole && /^<svg/.test(whole.svg) && readChange('I cannot do that.') === null && readChange('[1, 2]') === null, whole);
  const changed = commands && 'edits' in commands ? pictureWork({ action: 'edit', svg: named.svg!, edits: commands.edits }) : null;
  ok('the commands change only what they name: the pebble is recoloured, the shine added, the rim as it was', !!changed?.ok && /#a8e6df/i.test(changed.svg ?? '') && /id="shine"/.test(changed.svg ?? '') && /id="rim"/.test(changed.svg ?? '') && /stroke="#ffffff"/.test(changed.svg ?? '') && changed.done === 2, changed);

  // ---- waiting for room: "not right now" from our server is asked again, anything else is not
  ROOM.firstMs = 1;
  ROOM.stepMs = 1;
  ROOM.mostMs = 3;
  const tooMany = () => new AiFailure('refused', 'That’s a lot at once.', 429, 'too_many');
  const wait = () => new AiFailure('refused', 'That’s a lot at once.', 429, 'wait');
  const used = () => new AiFailure('refused', 'You’ve used up your AI credits.', 402, 'no_allowance');
  ok('too many at once, and an allowance only set aside for now, mean "not right now"; used up does not', notNow(tooMany()) && notNow(wait()) && !notNow(used()) && !notNow(new Error('x')));
  let tries = 0;
  const made = await whenThereIsRoom(async () => {
    if (++tries < 4) throw tries % 2 ? tooMany() : wait();
    return 'drawn';
  });
  ok('a picture turned down for now is asked for again until there is room', made === 'drawn' && tries === 4, { made, tries });
  tries = 0;
  const out = await whenThereIsRoom(async () => {
    tries++;
    throw used();
  }).catch((e: unknown) => (e instanceof AiFailure ? e.code : 'other'));
  ok('credits used up end it at once (asking again would not help)', out === 'no_allowance' && tries === 1, { out, tries });
  ROOM.giveUpMs = 20;
  tries = 0;
  const gaveUp = await whenThereIsRoom(async () => {
    tries++;
    throw tooMany();
  }).catch((e: unknown) => (e instanceof AiFailure ? e.code : 'other'));
  ok('...and it gives up after a while, so a turn never hangs waiting', gaveUp === 'too_many' && tries > 2, { gaveUp, tries });
  ROOM.giveUpMs = 120_000;
  const stop = new AbortController();
  tries = 0;
  const stopping = whenThereIsRoom(async () => {
    tries++;
    throw tooMany();
  }, stop.signal).catch((e: unknown) => (e instanceof Error ? e.name : 'other'));
  stop.abort();
  ok('a stopped turn stops waiting', (await stopping) !== 'other' && tries <= 2, tries);
  // (it asks again as soon as one of our own requests has ended, not only when the clock says so)
  ROOM.firstMs = 60_000;
  ROOM.mostMs = 60_000;
  let refusedTimes = 0;
  ROOM.onRefused = () => void refusedTimes++;
  tries = 0;
  const t0 = Date.now();
  const woken = whenThereIsRoom(async () => {
    if (++tries < 2) throw tooMany();
    return 'drawn';
  });
  await new Promise((r) => setTimeout(r, 10));
  roomFreed();
  ok('...and at once when one of our own requests has ended (a place is free then), without waiting for the clock', (await woken) === 'drawn' && tries === 2 && Date.now() - t0 < 5_000 && refusedTimes === 1, { tries, ms: Date.now() - t0, refusedTimes });
  ROOM.firstMs = 1;
  ROOM.mostMs = 3;
  // (fewer pictures are made together once our server has turned one down: live-css.test.ts has the count of six)
  const { picturesAtOnce, declaredPictures } = await import('../src/background/anthropic');
  let openNow = 0;
  let mostOpen = 0;
  const slowPicture = async (c: { id: string; input: Record<string, unknown> }) => {
    mostOpen = Math.max(mostOpen, ++openNow);
    await new Promise((r) => setTimeout(r, 10));
    openNow--;
    return { id: c.id, text: `Drawn. Use it as url("ww-art-${String(c.input.describe).padStart(12, '0')}") in CSS. Its parts:\nshape` };
  };
  const sixNamed = Array.from({ length: 6 }, (_, i) => ({ name: `q${i + 1}`, describe: String(i + 1) }));
  const sixCss = () => ({ css: sixNamed.map((p) => `.${p.name} { background: url("ww-picture:${p.name}") }`).join(' '), ops: [], pictures: sixNamed });
  picturesAtOnce(true);
  await declaredPictures(sixCss(), slowPicture as never, new Map());
  const before = mostOpen;
  await whenThereIsRoom(async () => {
    if (++tries < 4) throw tooMany();
    return 'x';
  });
  picturesAtOnce(true);
  mostOpen = 0;
  await declaredPictures(sixCss(), slowPicture as never, new Map());
  ok('an account that pays has six made together, until our server turns one down: then three, so it is not asked for too many again', before === 6 && mostOpen === 3, { before, mostOpen });

  // ---- how much a drawing may write: lower where it was measured, the full most elsewhere
  ok('Sol and Sonnet at low and medium: 8,000 (measured); at high, and for Helium, which writes more: 16,000', ['gpt-6.2-sol', 'claude-sonnet-5-5'].every((m) => drawingLimit(m, 'low') === 8000 && drawingLimit(m, 'medium') === 8000 && drawingLimit(m, 'high') === 16000) && drawingLimit('gemini-helium', 'low') === 16000 && drawingLimit('gemini-helium', 'medium') === 16000 && drawingLimit('gpt-6.2-sol', undefined) === 16000);
  ok('Opus: 8,000 at low; at medium it wrote up to 7,200, too near that, so 16,000 there and at high', drawingLimit('claude-opus-5-5', 'low') === 8000 && drawingLimit('claude-opus-5-5', 'medium') === 16000 && drawingLimit('claude-opus-5-5', 'high') === 16000);
  ok('Haiku, which wrote a drawing too long for 16,000 at high, may write the 20,000 our server takes, at every level', (['low', 'medium', 'high'] as const).every((l) => drawingLimit('claude-haiku-5-5', l) === 20000) && drawingLimit('claude-haiku-5-5', undefined) === 20000);
  const sent: number[] = [];
  const answers: Record<string, unknown>[] = [];
  const realFetch = globalThis.fetch;
  g.fetch = async (_u: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body).max_output_tokens);
    const body = answers.shift() ?? {};
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body, clone() { return this; } };
  };
  const text = (t: string) => [{ type: 'message', content: [{ type: 'output_text', text: t }] }];
  const usage = { input_tokens: 10, output_tokens: 20 };
  let counted = 0;
  answers.push({ status: 'completed', output: text('<svg>one</svg>'), usage });
  const first = await askIllustrator({ apiKey: 'k', model: 'gpt-6.2-sol', ask: 'Draw a pebble', effort: 'low', onUsage: () => void counted++ });
  ok('a drawing by Sol at low is asked for with 8,000 tokens at most', first === '<svg>one</svg>' && sent.join() === '8000' && counted === 1, { first, sent, counted });
  // ---- a drawing made from the user's own photo: the photo goes with the words (owner, 2026-12-31)
  {
    const usual = g.fetch;
    const bodies: string[] = [];
    g.fetch = async (u: string, init: { body: string }) => (bodies.push(init.body), usual(u, init));
    answers.push({ status: 'completed', output: text('<svg>pet</svg>'), usage }, { status: 'completed', output: text('<svg>plain</svg>'), usage });
    await askIllustrator({ apiKey: 'k', model: 'gpt-6.2-sol', ask: 'Draw the puppy', photo: 'QUJDRA==', effort: 'low', onUsage: () => undefined });
    await askIllustrator({ apiKey: 'k', model: 'gpt-6.2-sol', ask: 'Draw a pebble', effort: 'low', onUsage: () => undefined });
    g.fetch = usual;
    const [withPhoto, without] = bodies;
    ok('a drawing from the user\'s photo sends the photo with the words, and says it is the reference', withPhoto.includes('data:image/jpeg;base64,QUJDRA==') && withPhoto.includes('Draw the puppy') && withPhoto.includes(JSON.stringify(FROM_PHOTO).slice(1, 60)), withPhoto.slice(0, 600));
    ok('...and a drawing from words alone sends no picture and no such note', !without.includes('input_image') && !without.includes('image/jpeg') && !without.includes(FROM_PHOTO.slice(0, 40)), without.slice(0, 400));
    sent.length = 0;
    counted = 0;
  }
  sent.length = 0;
  counted = 0;
  answers.push({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: text('<svg>cut'), usage }, { status: 'completed', output: text('<svg>whole</svg>'), usage });
  const redone = await askIllustrator({ apiKey: 'k', model: 'gpt-6.2-sol', ask: 'Draw a castle', effort: 'medium', onUsage: () => void counted++ });
  ok('one cut off there is made once more at 16,000 (both requests counted)', redone === '<svg>whole</svg>' && sent.join() === '8000,16000' && counted === 2, { redone, sent, counted });
  sent.length = 0;
  answers.push({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: text('<svg>cut'), usage });
  const high = await askIllustrator({ apiKey: 'k', model: 'gpt-6.2-sol', ask: 'Draw a city', effort: 'high', onUsage: () => undefined });
  ok('at the full most there is nothing higher to ask again with', high === '<svg>cut' && sent.join() === '16000', { high, sent });
  g.fetch = realFetch;

  // ---- motion inside a picture is the illustrator's: SVG animation elements, added into the part that moves
  ok('the illustrator is told how to make a picture move, with every change', /SVG animation elements \(animate, animateTransform, animateMotion, set\)/.test(MOTION) && /Do not use a <style> sheet for motion/.test(MOTION) && /repeatCount="indefinite"/.test(MOTION) && ask.includes(MOTION) && /"do":"add","svg":"<animateTransform …\/>","into":"leaf"/.test(ask));
  const swaying = pictureWork({ action: 'edit', svg: named.svg!, edits: [{ do: 'add', into: 'rim', svg: '<animateTransform attributeName="transform" type="rotate" values="-2 50 30;2 50 30;-2 50 30" dur="4s" repeatCount="indefinite"/>' }, { do: 'add', into: 'pebble', svg: '<animate attributeName="opacity" values="1;0.7;1" dur="3s" repeatCount="indefinite"/>' }] });
  ok('a change that adds motion to a part is kept: the animation sits inside that part', !!swaying.ok && swaying.done === 2 && /<g id="rim"[^>]*>[\s\S]*<animateTransform[\s\S]*<\/g>/.test(swaying.svg ?? '') && /<animate /.test(swaying.svg ?? ''), swaying);
  ok('...with a still version for people who ask for less motion, the same picture without it', !!swaying.still && !/<animate/.test(swaying.still) && /id="rim"/.test(swaying.still), swaying.still?.slice(0, 300));
  const sheet = pictureWork({ action: 'edit', svg: named.svg!, edits: [{ do: 'add', svg: '<g id="shine"><path d="M30 18L50 14" stroke="#fff"><set attributeName="stroke" to="#ffe" begin="2s"/></path></g>' }] });
  ok('...and a new part may bring its own motion with it', !!sheet.ok && /id="shine"/.test(sheet.svg ?? '') && /<set /.test(sheet.svg ?? ''), sheet);

  // ---- motion that answers the mouse: the illustrator's too, on the events of a part; it works where the picture is inline
  ok('the illustrator is told how a part answers the mouse: an animation that begins and ends on the events of that part', /begin="balloon.mouseover" end="balloon.mouseout"/.test(MOTION) && /begin="balloon.click"/.test(MOTION) && /must be a filled shape/.test(MOTION));
  const BALLOON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 90"><g id="balloon"><ellipse id="body" cx="30" cy="32" rx="24" ry="30" fill="#e0605a"><set attributeName="fill" to="#5a8de0" begin="balloon.mouseover" end="balloon.mouseout"/></ellipse><path id="string" d="M30 62Q26 76 30 88" fill="none" stroke="#555"/></g></svg>';
  const hovering = pictureWork({ action: 'draw', svg: BALLOON });
  ok('a picture whose part changes colour while pointed at is kept as drawn, and known to answer the mouse', !!hovering.ok && /begin="balloon.mouseover"/.test(hovering.svg ?? '') && answersMouse(hovering.svg ?? '') && !answersMouse(swaying.svg ?? '') && !answersMouse(PEBBLE), hovering);
  ok('...the designer is told it only does so inline, not as a background', /only where the picture is placed inline/.test(INLINE_FOR_MOUSE) && /As a background it stays still/.test(INLINE_FOR_MOUSE));
  const inline = inlineSvg(hovering.svg ?? '', 'ww7');
  const shown = inline ? new g.XMLSerializer().serializeToString(inline) : '';
  ok('placed inline, its animation still begins and ends on its own part (under the ids it has in the page)', /begin="ww7_balloon.mouseover"/.test(shown) && /end="ww7_balloon.mouseout"/.test(shown) && /data-part="balloon"/.test(shown), shown.slice(0, 500));
  const outside = inlineSvg(BALLOON.replace(/balloon.mouseover/, 'masthead.mouseover'), 'ww8');
  ok('...and one that names something of the page, not of the picture, loses that trigger', !!outside && !/masthead/.test(new g.XMLSerializer().serializeToString(outside)));

  // ---- a picture made by a script of the illustrator's own (owner, 2026-12-26: allowed while Interactive Effects is ticked)
  ok('it is told a script is allowed, how to give it, that it runs by itself with no page or network, and that the SVG is still fine', /you may reply with a script instead of the SVG, written any way you like/.test(PICTURE_SCRIPT) && /<picture_script>/.test(PICTURE_SCRIPT) && /no page, no document and no network/.test(PICTURE_SCRIPT) && /Otherwise reply with the SVG as usual/.test(PICTURE_SCRIPT) && !/\bkit\b/.test(PICTURE_SCRIPT));
  const STARS = "const dots = [];\nlet s = 7;\nconst rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;\nfor (let i = 0; i < 40; i++) dots.push('<circle cx=\"' + Math.round(rnd() * 400) + '\" cy=\"' + Math.round(rnd() * 200) + '\" r=\"2\" fill=\"#fff\"/>');\nreturn '<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 400 200\"><g id=\"stars\">' + dots.join('') + '</g></svg>';";
  ok('a script between the picture_script lines is read, with a code fence around it taken off', pictureScript(`A night sky.\n<picture_script>\n${STARS}\n</picture_script>`) === STARS && pictureScript('<picture_script>\n```js\n' + STARS + '\n```\n</picture_script>') === STARS);
  ok('an answer that is the SVG itself has no script (also one in a code fence, or with an empty script)', pictureScript(PEBBLE) === null && pictureScript('```js\nreturn 1;\n```') === null && pictureScript('<picture_script>\n</picture_script>') === null);
  // the sandbox's worker runs it as it would there: plain JavaScript, no helpers of ours needed
  let posted: { ok?: boolean; svg?: string; error?: string } = {};
  g.self = { postMessage: (m: typeof posted) => (posted = m) };
  generatorWorker();
  g.self.onmessage({ data: { id: 1, code: pictureScript(`<picture_script>\n${STARS}\n</picture_script>`) } });
  const kept = posted.svg ? pictureWork({ action: 'draw', svg: posted.svg }) : null;
  ok('such a script runs in the sandbox with nothing of ours, and its picture is cleaned and kept like any drawing', posted.ok === true && (posted.svg?.match(/<circle/g) ?? []).length === 40 && !!kept?.ok && /stars/.test(kept.text ?? ''), { posted: JSON.stringify(posted).slice(0, 200), kept: kept?.error });
  g.self.onmessage({ data: { id: 2, code: 'undefinedThing(); return 5;' } });
  const threw = posted;
  g.self.onmessage({ data: { id: 3, code: 'return 5;' } });
  ok('a script that fails, or returns no picture, says why (the illustrator is then asked once more)', threw.ok === false && /script failed/i.test(threw.error ?? '') && posted.ok === false && /must return the picture/.test(posted.error ?? ''), [threw, posted]);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
