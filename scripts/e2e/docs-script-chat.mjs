// A chat like the one that went wrong on 2026-12-26 ("Moonlit Writer's Study", Google Docs), through the real
// extension with a real AI (dist-e2e, the signed-in test Chrome, the test Doc, the owner's window size): a night desk
// theme with fireflies that follow typing, then a word count widget, then making it draggable. After each turn it
// says what the page's own checks still find (a doubled title, a see-through colour painted twice, the site's hover
// background left, an animation held still, a script that threw), whether the script hears typing, whether the
// widget's number is the document's, and how the reply begins. Spends AI money; stops at --cap dollars over the runs
// that share the --spend file.
//   node scripts/e2e/docs-script-chat.mjs [--designer gemini-helium] [--label name] [--turns 3] [--cap 3] [--spend file]
//        [--site-code]   "Use site's own code" ticked for Docs (Advanced), as a user who allowed it
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, usual) => { const i = argv.lastIndexOf(`--${name}`); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual; };
const DESIGNER = one('designer', 'gemini-helium');
const LABEL = one('label', `docs-chat-${DESIGNER}`);
const TURNS = Number(one('turns', '3'));
const SPEND = one('spend', 'bench-out/flows/moon-1226-spend.json');
const CAP = Number(one('cap', '3'));
const SITE_CODE = argv.includes('--site-code');
const HOST = 'docs.google.com';
const W = 1046, H = 924;
const SAYS = [
  'I want a fantasy night desk as the background. Not cluttered because it is a background: just the desk, two candles, two books, a couple of potions on either side, and the window looking out. I want the candles to always have a soft flickering animation. When I start typing I want little fireflies or magic specks to move softly and softly glow. Also remove the Gemini related stuff.',
  'add a word count widget that counts my word count out of 2k goal and that i can reset when i click a button. animate it to be exciting when i reach my goal',
  'the numbers are not matching. it must show exactly the word count google docs itself shows (Tools > Word count), and it must follow pasted and deleted text too, with no lag',
];

const spent = () => { try { return JSON.parse(fs.readFileSync(SPEND, 'utf8')); } catch { return { usd: 0, runs: [] }; } };
if (spent().usd >= CAP) { console.log(`not run: $${spent().usd} of $${CAP} is spent`); process.exit(0); }

const f = await start({ designer: DESIGNER, artist: 'gpt-6.2-sol', label: LABEL });
const res = { label: LABEL, designer: DESIGNER, turns: [] };
const P = (expr) => f.page.run(`(async () => { try { return JSON.stringify(await (${expr})); } catch (e) { return JSON.stringify('ERROR ' + e.message); } })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } });
const design = () => f.stored(`(all) => { const d = (all['site:${HOST}'] || []).find((x) => x.enabled) || {}; return { id: d.id, name: d.name, css: d.css || '', script: d.script ? { code: d.script.code, about: d.script.about, siteCode: !!d.script.siteCode } : null }; }`);
const dialog = () => f.panel.run(`(() => { const d = document.querySelector('.js-dialog'); return d ? d.innerText.replace(/\\s+/g, ' ').slice(0, 500) : ''; })()`);
const lastReply = async () => (await f.chat()).bubbles?.filter((b) => b.startsWith('AI: ')).at(-1)?.slice(4, 900) ?? '';
const tab = () => f.worker.run(`chrome.tabs.query({}).then((ts) => ts.find((t) => /docs\\.google\\.com/.test(t.url || '')).id)`);
const checks = async () => String(await f.worker.run(`chrome.tabs.sendMessage(${await tab()}, { type: 'ww:checks' })`));
const truth = () => P(`fetch(location.pathname.replace(/\\/edit.*$/, '/export?format=txt')).then(async (r) => ((await r.text()).trim().match(/\\S+/g) || []).length)`);
/** A click made as a script makes it (Docs' menus and dialogs answer to it). */
const press = (find) => P(`(() => { const el = ${find}; if (!el) return null; const r = el.getBoundingClientRect(); const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 }; for (const [T, n] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown'], [PointerEvent, 'pointerup'], [MouseEvent, 'mouseup'], [MouseEvent, 'click']]) el.dispatchEvent(new T(n, at)); return true; })()`);
const DIALOG = `[...document.querySelectorAll('[role=dialog]')].find((x) => x.getBoundingClientRect().height > 0 && /Word Count/i.test(x.innerText || ''))`;
/**
 * Google Docs' own word count, read from its Word count dialog (the number the owner compares with). `pill`: also
 * sets "Display word count while typing" (true or false); left as it is when not given.
 */
async function docsOwnCount(pill) {
  await press(`document.getElementById('docs-tools-menu')`);
  await sleep(600);
  await press(`[...document.querySelectorAll('.goog-menuitem')].find((x) => /^Word count/.test((x.innerText || '').trim()) && x.getBoundingClientRect().height > 0)`);
  await sleep(1300);
  const got = await P(`(() => { const d = ${DIALOG}; if (!d) return null; const m = /Words\\s*([\\d,]+)/.exec(d.innerText.replace(/\\s+/g, ' ')); const box = d.querySelector('input[type=checkbox]'); return { words: m ? Number(m[1].replace(/,/g, '')) : null, shown: box ? box.checked : null }; })()`);
  if (got && pill !== undefined && got.shown !== pill) { await press(`(${DIALOG}).querySelector('input[type=checkbox]')`); await sleep(400); await press(`[...(${DIALOG}).querySelectorAll('button, [role=button]')].find((b) => /^OK$/i.test((b.innerText || '').trim()))`); }
  else await press(`[...(${DIALOG} || document).querySelectorAll('button, [role=button]')].find((b) => /^Cancel$/i.test((b.innerText || '').trim()))`);
  await sleep(700);
  return got;
}
const typeWords = async (text) => {
  const at = await P(`(() => { const c = document.querySelector('canvas.kix-canvas-tile-content'); const r = c.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 260) }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  await sleep(400);
  for (const ch of text) {
    const key = ch === ' ' ? { key: ' ', code: 'Space', text: ' ', windowsVirtualKeyCode: 32 } : { key: ch, code: `Key${ch.toUpperCase()}`, text: ch, windowsVirtualKeyCode: ch.toUpperCase().charCodeAt(0) };
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    await sleep(70);
  }
};
/** What the design's own elements look like right now (those a script or an op added: a class beginning ww-). */
const ours = () => P(`[...document.querySelectorAll('[class^="ww-"], [class*=" ww-"]')].slice(0, 40).map((e) => { const c = getComputedStyle(e); return [String(e.className).slice(0, 40), c.transform, c.opacity, String(e.className)].join('|'); })`);
const cap = async (name, clip) => { const r = await f.page.cmd('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) }); if (r.result?.data) fs.writeFileSync(path.join(f.out, `${name}.png`), Buffer.from(r.result.data, 'base64')); };

/** What the turn cost, as the panel itself says under the reply (a build with one's own keys shows it: the provider's own counts at its prices); null when it does not say. */
const panelCost = () => f.panel.run(`(() => { const b = [...document.querySelectorAll('.bubble.assistant, .bubble')].filter((x) => !x.className.includes('user')).at(-1); const m = b && /[$]([0-9]+[.][0-9]+) [(]AI/.exec(b.textContent || ''); return m ? Number(m[1]) : null; })()`).catch(() => null);

/** Sends a request and waits for the turn to end; the approval dialog is answered as soon as it shows (also in the middle of the turn). */
async function ask(text) {
  const before = (await f.transcript()).length;
  if (!(await f.type(text))) throw new Error('the request could not be sent');
  const t0 = Date.now();
  let approvals = 0;
  let quiet = 0;
  const dialogs = [];
  await sleep(1500);
  while (Date.now() - t0 < 480_000) {
    const said = await dialog();
    if (said) {
      dialogs.push(said.slice(0, 260));
      await f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => /Save and Enable/.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
      approvals++;
      await sleep(1200);
    }
    const busy = await f.panel.run(`!!document.querySelector('.bubble.thinking')`).catch(() => true);
    quiet = busy ? 0 : quiet + 1;
    if (quiet >= 4 && Date.now() - t0 > 4000) break;
    await sleep(700);
  }
  await sleep(1500);
  // (the approval is asked when the turn has ended)
  const late = await dialog();
  if (late) {
    dialogs.push(late.slice(0, 260));
    await f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => /Save and Enable/.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
    approvals++;
    await sleep(2500);
  }
  const t = (await f.transcript()).slice(before);
  const shown = await panelCost();
  return { seconds: Math.round((Date.now() - t0) / 1000), usd: shown ?? Math.round(costOf(t).usd * 10000) / 10000, requests: t.length, calls: t, approvals, dialogs };
}
/** The tool calls of a turn, by name, and the check lines the AI was sent (from what went to the server). */
function turnFacts(calls) {
  const sent = calls.map((c) => String(c.sent ?? '')).join('\n');
  const got = calls.map((c) => String(c.got ?? '')).join('\n');
  const tools = {};
  for (const m of got.matchAll(/"name":\s*"(submit_design|screenshot|inspect|outline|interact|design|check|picture|paint_picture|behavior)"/g)) tools[m[1]] = (tools[m[1]] ?? 0) + 1;
  const told = (re) => (sent.match(re) || []).length;
  return { tools, told: { twice: told(/The same see-through colour painted twice/g), hover: told(/Pointed at, still the site's own background/g), doubled: told(/Text shown twice/g), held: told(/An animation of yours shows nothing/g), scriptNotRunning: told(/script is not running on this page/g), scriptRunning: told(/script is running/g), typingFrame: told(/typing: goes to an inner frame/g), drawn: told(/drawn on a canvas/g), oldApart: told(/As it was before this turn/g) } };
}

try {
  await f.go(`https://${HOST}/`, 2500);
  await f.reopenPanel();
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2200);
  res.allow = await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set').catch((e) => 'failed: ' + e.message)`);
  await f.page.cmd('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const doc = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
  await f.go(doc, 6000);
  // (a designer other than the recommended one is chosen in Advanced: in Simplified the extension picks the models)
  if (DESIGNER !== 'gemini-helium' || SITE_CODE) await f.panel.run("localStorage.setItem('ww.chatMode', 'advanced')");
  await f.panel.run(`localStorage.setItem('ww.js.siteCode', ${JSON.stringify(JSON.stringify(SITE_CODE ? [HOST] : []))})`);
  await f.reopenPanel();
  await sleep(1500);
  // (a build with one's own keys opens on Settings: back to the chat)
  await f.panel.run(`(() => { const b = document.querySelector('button.back[aria-label="Back"]'); if (b) b.click(); return !!b; })()`);
  await sleep(700);
  await f.panel.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^\\+?\\s*New theme$/.test(x.textContent.trim())); if (b) b.click(); })()`);
  await sleep(700);
  await f.press('/Themed$/i');
  res.wordsAtStart = await truth();
  // (Docs' own "Display word count while typing" is switched off first, as it is for someone who never set it)
  res.docsAtStart = await docsOwnCount(false);

  for (let i = 0; i < Math.min(TURNS, SAYS.length); i++) {
    if (spent().usd + res.turns.reduce((a, t) => a + t.usd, 0) >= CAP) { res.stoppedForCap = true; break; }
    const turn = await ask(SAYS[i]);
    const facts = turnFacts(turn.calls);
    const d = await design();
    const models = [...new Set(turn.calls.map((c) => { try { return JSON.parse(c.sent).model; } catch { return '?'; } }))].join(',');
    const refused = turn.calls.filter((c) => c.status !== 200).map((c) => `${c.status} ${String(c.got).slice(0, 90)}`);
    const out = { n: i + 1, said: SAYS[i].slice(0, 60), seconds: turn.seconds, usd: turn.usd, requests: turn.requests, models, ...(refused.length ? { refused } : {}), ...facts, approvals: turn.approvals, dialogs: turn.dialogs, toldAfterApproval: turn.calls.map((c) => String(c.sent ?? '')).join('\n').split('The user approved the script').length - 1, logged: (/It logged \(last lines\): ([^\n]{0,400})/.exec(turn.calls.map((c) => String(c.sent ?? '')).join('\n')) ?? [])[1] ?? '', reply: await lastReply() };
    if (refused.length && !facts.tools.submit_design) { res.turns.push(out); console.log(JSON.stringify(out, null, 1)); throw new Error('the AI did not answer: stopped'); }
    fs.writeFileSync(path.join(f.out, `turn${i + 1}.css`), d.css);
    if (d.script) fs.writeFileSync(path.join(f.out, `turn${i + 1}.js`), `// ${d.script.about}\n${d.script.code}\n`);
    out.script = d.script ? { scripts: d.script.code.split('\n').filter((l) => l.startsWith('//#ww-script: ')).map((l) => l.slice(14).split(' | ')[0]), chars: d.script.code.length, about: d.script.about, siteCode: d.script.siteCode, hearsFrame: /contentDocument|contentWindow|texteventtarget/.test(d.script.code), fetchesText: /export\?format=txt|\/export/.test(d.script.code), readsPill: /documentmetrics/.test(d.script.code), readsText: /_docs_annotate_getAnnotatedText/.test(d.script.code), countsKeys: /wordCount\s*\+=|count\s*\+\+|inWord/.test(d.script.code), usesSignal: /whimsy\.signal/.test(d.script.code) } : null;
    // the approval dialog, if this turn wrote or changed a script
    out.dialog = !!(await dialog());
    if (out.dialog) {
      await f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => /Save and Enable/.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
      await sleep(3000);
    }
    out.running = await P(`Object.keys(document.documentElement.dataset).filter((k) => /^wwScript[a-z0-9]+$/i.test(k)).length`);
    await sleep(1500);
    // what the page's checks find now (as a new look at the page, no AI)
    const report = await checks();
    fs.writeFileSync(path.join(f.out, `turn${i + 1}-checks.txt`), report);
    out.left = { doubled: /Text shown twice/.test(report), twice: /The same see-through colour painted twice/.test(report), hover: /Pointed at, still the site's own background/.test(report), patches: (/stand out now as patches: ([^.]*)/.exec(report)?.[1] ?? '').slice(0, 300), held: /An animation of yours shows nothing/.test(report), scriptLine: (/The design's script[^\n]*/.exec(report)?.[0] ?? '').slice(0, 160), layout: /Layout moved by your rules/.test(report) };
    await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 600, button: 'none' });
    await cap(`turn${i + 1}`);
    await cap(`turn${i + 1}-top`, { x: 0, y: 0, width: W, height: 130, scale: 2 });
    if (i === 0) {
      const at = await P(`(() => { const el = document.getElementById('docs-revisions-appbarbutton'); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
      await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none' });
      await sleep(500);
      await cap('turn1-hover', { x: 0, y: 0, width: W, height: 130, scale: 2 });
      await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 600, button: 'none' });
    }
    // typing: do the design's own elements change while keys are pressed?
    if (out.running) {
      const rest = await ours();
      await typeWords('zebra yak walrus ');
      const a = await ours();
      await sleep(450);
      const b = await ours();
      out.typing = { elements: rest.length, changedByTyping: JSON.stringify(rest) !== JSON.stringify(a), movingWhileTyping: JSON.stringify(a) !== JSON.stringify(b) };
      await cap(`turn${i + 1}-typing`);
      await sleep(3500);
      const widget = await P(`(() => { const w = [...document.querySelectorAll('[class^="ww-"], [class*=" ww-"]')].find((e) => /2,?000/.test(e.innerText || '') && /\\d/.test((e.innerText || '').replace(/2,?000/g, ''))); return w ? w.innerText.replace(/\\s+/g, ' ').slice(0, 80) : null; })()`);
      const pill = await P(`(() => { const p = document.querySelector('.kix-documentmetrics-widget'); return p && getComputedStyle(p).display !== 'none' ? p.innerText.replace(/\\s+/g, ' ').trim() : 'off'; })()`);
      out.words = { widget, docsOwnCount: (await docsOwnCount())?.words ?? null, docsPill: pill, plainTextWords: await truth() };
      const errs = await P(`Object.entries(document.documentElement.dataset).filter(([k]) => /^wwScript.*Error/.test(k))`);
      out.scriptErrors = errs;
    }
    delete out.calls;
    res.turns.push(out);
    console.log(JSON.stringify(out, null, 1));
  }
  // the typed words are taken out again
  await docsOwnCount(false).catch(() => null);
  for (let i = 0; i < 80; i++) {
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
    await sleep(40);
  }
  await sleep(3000);
  res.wordsAtEnd = await truth();
} catch (e) {
  res.error = e.message;
} finally {
  const usd = res.turns.reduce((a, t) => a + t.usd, 0);
  const s = spent();
  s.usd = Math.round((s.usd + usd) * 10000) / 10000;
  s.runs.push({ label: LABEL, usd: Math.round(usd * 10000) / 10000 });
  fs.mkdirSync(path.dirname(SPEND), { recursive: true });
  fs.writeFileSync(SPEND, JSON.stringify(s, null, 1));
  fs.writeFileSync(path.join(f.out, 'result.json'), JSON.stringify(res, null, 1));
  console.log(JSON.stringify({ error: res.error, wordsAtStart: res.wordsAtStart, wordsAtEnd: res.wordsAtEnd }));
  console.log(`out: ${path.resolve(f.out)}; this run $${usd.toFixed(4)}; spent so far: $${s.usd} of $${CAP}`);
  await f.close();
}
