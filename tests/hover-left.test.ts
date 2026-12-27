// Controls that, pointed at, still get the site's own background under a design (src/content/hoverLeft.ts), and how a
// design's script stands, as the page's checks say it (src/content/checks.ts scriptLines). jsdom lays nothing out:
// elements say where they are. The design is a <style data-whimsyweb>, switched off for a moment by the check.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/doc', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLStyleElement', 'CSSStyleRule', 'DOMRect', 'getComputedStyle']) g[k] = (dom.window as any)[k];
g.innerWidth = 1200;
g.innerHeight = 800;
dom.window.Element.prototype.getBoundingClientRect = function () {
  const b = (this.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};

import { hoverLeft } from '../src/content/hoverLeft';
import { scriptLines } from '../src/content/checks';
import { MAX_SCRIPT_CHARS, scriptAnswer, scriptLogName, scriptMark, scriptTaken, withCode, withSaid, wrapped } from '../src/shared/script';
import { joinScripts, scriptParts, scriptSections } from '../theme-core/src';
import type { Design } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 600));
  }
};

// a light bar with three icon buttons: the site marks "pointed at" with a class of its own for two, with :hover for one
const SITE = `<style>
  #bar { background-color: rgb(249, 251, 253); }
  .btn.btn-hover { background-color: rgb(237, 237, 237); }
  #share.btn-hover { background-color: rgb(11, 87, 208); }
  #folder:hover { background-color: rgb(237, 237, 237); }
</style>
<div id="bar" data-b="0,0,1200,60"><div id="history" class="btn" role="button" data-b="900,10,40,40"></div><div id="comments" class="btn" role="button" data-b="950,10,40,40"></div><div id="share" class="btn" role="button" data-b="1000,10,90,40">Share</div><div id="folder" role="button" data-b="300,10,24,24"></div></div>`;
const page = (design: string) => {
  document.head.innerHTML = '';
  document.body.innerHTML = SITE + `<style data-whimsyweb="d${Math.random()}">${design}</style>`;
};

page('#bar { background-color: rgb(26, 20, 44); }');
const dark = hoverLeft();
ok('a dark bar: the site\'s light pointed-at background, slight on the site and strong here, is named with the site\'s own way of marking it', dark.length === 1 && /^Pointed at, still the site's own background: /.test(dark[0]) && /div#history\.btn-hover \(rgb\(237, 237, 237\) on your rgb\(26, 20, 44\)\)/.test(dark[0]) && /div#comments\.btn-hover/.test(dark[0]) && /div#folder:hover/.test(dark[0]), dark);
ok('...a button that changes strongly on the site itself (a filled button) is the site\'s own look, not named', !/div#share/.test(dark[0] ?? ''), dark);
ok('the design is on again, and nothing of the try is left on the controls', !document.querySelector<HTMLStyleElement>('style[data-whimsyweb]')!.disabled && !document.querySelector('.btn-hover') && !document.getElementById('folder')!.getAttribute('style'));

page('#bar { background-color: rgb(26, 20, 44); } .btn.btn-hover { background-color: rgb(60, 50, 90) !important; } #folder:hover { background-color: rgb(60, 50, 90) !important; }');
ok('a design that gives the state a tint of its own: nothing to say', hoverLeft().length === 0, hoverLeft());

page('#bar { background-color: rgb(243, 234, 216); }');
ok('a light bar under the design too: the site\'s light background is no strong change, nothing to say', hoverLeft().length === 0, hoverLeft());

document.head.innerHTML = '';
document.body.innerHTML = SITE;
ok('no design on the page: nothing to say', hoverLeft().length === 0);

// ---- how the design's script stands
const ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const root = document.documentElement;
ok('a script that is not running: said plainly, with what follows for the reply', /is not running on this page\. Nothing it does can be seen or tried now/.test(scriptLines([ID])[0]) && /not that it works/.test(scriptLines([ID])[0]));
root.dataset[scriptMark(ID)] = 'h1';
ok('a running script with no error', /is running, with no error so far/.test(scriptLines([ID])[0]));
root.dataset[`${scriptMark(ID)}Errors`] = '3';
root.dataset[`${scriptMark(ID)}Error`] = "Cannot read properties of null (reading 'classList')";
ok('a running script that threw: how often, and the first message', /has thrown 3 errors; the first: "Cannot read properties of null \(reading 'classList'\)"/.test(scriptLines([ID])[0]), scriptLines([ID]));
ok('no script in the designs shown: nothing is said', scriptLines([]).length === 0);
const meta = document.createElement('meta');
meta.name = scriptLogName(ID);
meta.content = JSON.stringify(['export answered 200', 'words 172', 'pill shown: false']);
document.head.appendChild(meta);
ok('what the script logged is passed on, its last lines', /It logged \(last lines\): "export answered 200" \| "words 172" \| "pill shown: false"/.test(scriptLines([ID])[0]), scriptLines([ID]));
meta.remove();

// what a change to a script does is kept with it, for the approval dialog (owner, 2026-12-26)
const v1 = withCode(undefined, 'one();', 'Makes fireflies follow typing.', false, 'ignored: there was no script before')!;
const v2 = withCode({ ...v1, approved: ['h1'] }, 'one(); two();', 'Fireflies, and a word count widget.', false, 'Adds a word count widget with a Reset button.')!;
ok('a new script has no "what changed"; a changed one carries what this change does, and its approvals', v1.change === undefined && v2.change === 'Adds a word count widget with a Reset button.' && v2.about === 'Fireflies, and a word count widget.' && v2.approved?.join() === 'h1');
// several named scripts in one design (owner, 2026-12-26: one switch for all, shown together in sections)
const one = withSaid(undefined, { code: 'fire();', about: 'Fireflies follow typing.', name: 'Fireflies' })!;
ok('a first script is kept under its name, with a line that names it and says what it does', one.code === '//#ww-script: fireflies | Fireflies follow typing.\nfire();' && one.about === 'Fireflies follow typing.' && one.change === undefined, one);
const two = withSaid({ ...one, approved: ['h1'] }, { code: 'count();', about: 'Counts the words.', name: 'word-count' })!;
ok('a second one is added, the first left as it is; the one worked on comes first; the user is told which was added', scriptParts(two.code).map((p) => p.name).join() === 'word-count,fireflies' && scriptParts(two.code)[1].code === 'fire();' && /^word-count: Counts the words\. fireflies: Fireflies follow typing\.$/.test(two.about) && /Adds the script "word-count"/.test(two.change ?? '') && two.approved?.join() === 'h1', two);
const changed = withSaid(two, { code: 'fire(); glow();', about: 'Fireflies follow typing and glow.', name: 'fireflies', change: 'Makes them glow.' })!;
ok('changing one replaces only that one (and brings it to the front), with the AI\'s own words on the change', scriptParts(changed.code).map((p) => `${p.name}=${p.code}`).join('|') === 'fireflies=fire(); glow();|word-count=count();' && changed.change === 'Makes them glow.');
const gone = withSaid(changed, { code: '', about: '', name: 'word-count' })!;
ok('a name with no text takes that one away; taking the last away leaves no script', scriptParts(gone.code).map((p) => p.name).join() === 'fireflies' && /Removes the script "word-count"/.test(gone.change ?? '') && withSaid(gone, { code: '', about: '', name: 'fireflies' }) === undefined);
ok('an older script with no section line is one script, "main": a named one is added beside it', scriptParts(withSaid({ code: 'old();', about: 'An old effect.' }, { code: 'neu();', about: 'A new one.', name: 'new' })!.code).map((p) => `${p.name}:${p.about}`).join('|') === 'new:A new one.|main:An old effect.');
ok('a section line written inside a script\'s own text does not make two of it', scriptParts(joinScripts([{ name: 'a', about: '', code: 'x();\n//#ww-script: b\ny();' }])).length === 1);
ok('an answer names the script it is about; an empty text with a name removes that one, with no name all of them', scriptAnswer({ script: 'a();', script_name: 'Word Count', script_about: 'x' }, 'on', false).script?.name === 'word-count' && scriptAnswer({ script: '', script_name: 'word-count' }, 'on', false).script?.code === '' && scriptAnswer({ script: '' }, 'on', false).script === null);
// over the limit together: the change is not taken, and that can be told (a text cut at the limit would break a script)
const big = { code: `/* ${'x'.repeat(MAX_SCRIPT_CHARS - 40)} */\nbig();`, about: 'A long one.', name: 'big' };
const full = withSaid(two, big);
ok('a script that would put the design over the limit is not taken: the scripts stay as they were, whole', full === two && !scriptTaken(full, big) && scriptTaken(two, { code: 'count();\r\n', about: '', name: 'Word Count' }) && scriptTaken(undefined, { code: '', about: '', name: 'x' }));
const secs = scriptSections(two.code);
ok('for the review page: the sections with their names, what each does, and lines numbered as in the whole text', secs.length === 2 && secs[0].name === 'word-count' && secs[0].from === 2 && secs[1].name === 'fireflies' && secs[1].about === 'Fireflies follow typing.' && secs[1].from === 5 && secs.every((s) => s.lines.at(-1)!.trim() !== ''), secs);
ok('a change sent with no description keeps the one the script had (better than none)', withCode(v2, 'one(); two(); three();', '', false, 'Makes it draggable.')!.about === 'Fireflies, and a word count widget.');

// the wrapper counts what the script throws, at its start and later
const design = { id: ID, host: 'site.test', name: 'x', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: 1, scope: 'site' } as unknown as Design;
(async () => {
  const run = async (code: string) => {
    const d = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://site.test/', runScripts: 'outside-only' });
    d.window.eval(wrapped(design, code, 'h1'));
    await new Promise((r) => setTimeout(r, 60));
    const data = d.window.document.documentElement.dataset;
    return { mark: data[scriptMark(ID)], errors: data[`${scriptMark(ID)}Errors`], first: data[`${scriptMark(ID)}Error`] };
  };
  const fine = await run("document.body.setAttribute('data-ok', '1');");
  ok('a script that runs cleanly leaves its mark and no error', fine.mark === 'h1' && fine.errors === undefined, fine);
  const atStart = await run('null.x;');
  ok('an error at its start is counted, with its message', atStart.mark === 'h1' && atStart.errors === '1' && /null/.test(atStart.first ?? ''), atStart);
  // how it ended is the wrapper's value: the trial reads it (a text that cannot be read as JavaScript says nothing at all)
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://site.test/', runScripts: 'outside-only' });
  const saysOn = [dom.window.eval(wrapped(design, 'null.x;', 'h1')), dom.window.eval(wrapped(design, 'null.x;', 'h1'))];
  let unreadable = false;
  try { dom.window.eval(wrapped(design, withSaid(withSaid(undefined, { code: 'fine();', about: '', name: 'a' }), { code: 'let y = ;', about: '', name: 'b' })!.code, 'h2')); } catch { unreadable = true; }
  ok("the wrapper says 'on' when it started (also with a part that threw) and when it runs already; a text with a syntax error never starts", saysOn.join() === 'on,on' && unreadable && dom.window.document.documentElement.dataset[scriptMark(ID)] === 'h1', saysOn);
  const later = await run("setTimeout(() => { document.querySelector('#nothing').classList.add('x'); }, 5);");
  ok('an error later (in a timer) is counted too', later.errors === '1' && /null|classList/.test(later.first ?? ''), later);
  const d = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/', runScripts: 'outside-only' });
  d.window.eval(wrapped(design, "console.log('found the pill:', false); console.log({ words: 172 }); for (let i = 0; i < 20; i++) console.log('line ' + i);", 'h1'));
  await new Promise((r) => setTimeout(r, 320));
  const kept = JSON.parse(d.window.document.head.querySelector(`meta[name="${scriptLogName(ID)}"]`)?.getAttribute('content') ?? '[]') as string[];
  ok('what the script logs is kept on the page: the last eight lines, short', kept.length === 8 && kept.at(-1) === 'line 19' && kept[0] === 'line 12', kept);
  d.window.document.dispatchEvent(new d.window.Event(`ww-script-stop-${ID}`));
  ok('...and taken away when the script is stopped', !d.window.document.head.querySelector(`meta[name="${scriptLogName(ID)}"]`));

  // each of a design's scripts runs by itself: one that throws leaves the others running
  const both = await run(withSaid(withSaid(undefined, { code: "document.body.setAttribute('data-second', '1');", about: 'b', name: 'second' }), { code: 'null.x;', about: 'a', name: 'first' })!.code);
  const ranSecond = await (async () => { const d2 = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://site.test/', runScripts: 'outside-only' }); d2.window.eval(wrapped(design, withSaid(withSaid(undefined, { code: "document.body.setAttribute('data-second', '1');", about: 'b', name: 'second' }), { code: 'null.x;', about: 'a', name: 'first' })!.code, 'h1')); return d2.window.document.body.getAttribute('data-second'); })();
  ok('one of two scripts throws: it is counted, and the other still ran', both.errors === '1' && ranSecond === '1', [both, ranSecond]);

  // an observer that feeds itself (2026-12-26: a widget wrote its number into the page it was watching, and the tab froze)
  const loop = await run("const box = document.createElement('div'); box.className = 'ww-count'; document.body.appendChild(box); let n = 0; new MutationObserver(() => { box.textContent = String(++n); }).observe(document.body, { childList: true, subtree: true, characterData: true }); box.textContent = 'start';");
  ok('an observer of the script that changes what it watches is stopped (the page lives), and that is counted as its error', loop.errors === '1' && /ran over 300 times in a second and was stopped/.test(loop.first ?? ''), loop);
  const calm = await run("let seen = 0; new MutationObserver(() => { seen++; document.documentElement.setAttribute('data-seen', String(seen)); }).observe(document.body, { childList: true }); document.body.appendChild(document.createElement('p'));");
  ok('an observer that does not feed itself runs as always', calm.errors === undefined, calm);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
