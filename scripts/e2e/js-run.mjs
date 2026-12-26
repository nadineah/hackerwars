// One real request that should end in a design with JavaScript, through the real extension (dist-e2e, the signed-in
// test Chrome, the default models), and everything looked at afterwards: what the AI wrote, the approval dialog, the
// script running, what it costs the page, and what it can reach. Spends AI money through the test admin account and
// stops at --cap dollars (counted over every run that shares the --spend file).
//
//   node scripts/e2e/js-run.mjs --site URL --say "request" [--state file.json] [--label name] [--level 2]
//        [--scripts off]      Chrome's "Allow User Scripts" is left off: the setup card is expected, then it is turned on
//        [--approve no]       the approval dialog is answered with Cancel
//        [--act typing|pointer|scroll|click|none]   what a person does on the page while it is measured (default typing)
//        [--follow "second request"] [--cap 5] [--spend bench-out/flows/js-1226-spend.json]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, usual) => { const i = argv.lastIndexOf(`--${name}`); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual; };
const SITE = one('site', 'https://en.wikipedia.org/wiki/Candle');
const HOST = new URL(SITE).hostname;
const SAY = one('say', '');
const FOLLOW = one('follow', '');
const STATE = one('state', '');
const LABEL = one('label', 'js');
const LEVEL = Number(one('level', '2'));
const ACT = one('act', 'typing');
const SPEND = one('spend', 'bench-out/flows/js-1226-spend.json');
const CAP = Number(one('cap', '5'));
const NAMES = ['Subtle', 'Themed', 'Bold', 'Ultra'];

const spent = () => { try { return JSON.parse(fs.readFileSync(SPEND, 'utf8')); } catch { return { usd: 0, runs: [] }; } };
if (spent().usd >= CAP) { console.log(`not run: $${spent().usd} of $${CAP} is spent`); process.exit(0); }

const f = await start({ designer: 'gemini-helium', artist: 'gpt-6.2-sol', label: LABEL });
const res = { label: LABEL, site: SITE, say: SAY };
const allowScripts = async () => {
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2200);
  const set = await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set').catch((e) => 'failed: ' + e.message)`);
  await sleep(600);
  return set;
};
const design = () => f.stored(`(all) => { const d = (all['site:${HOST}'] || []).find((x) => x.enabled) || {}; return { id: d.id, name: d.name, cssChars: (d.css || '').length, script: d.script ? { code: d.script.code, about: d.script.about, siteCode: !!d.script.siteCode, approved: (d.script.approved || []).length, off: !!d.script.off } : null }; }`);
const dialog = () => f.panel.run(`(() => { const d = document.querySelector('.js-dialog'); return d ? d.innerText.replace(/\\s+/g, ' ').slice(0, 700) : ''; })()`);
const setupCard = () => f.panel.run(`(() => { const d = document.querySelector('.js-card'); return d ? d.innerText.replace(/\\s+/g, ' ').slice(0, 300) : ''; })()`);
const lastReply = async () => (await f.chat()).bubbles?.filter((b) => b.startsWith('AI: ')).at(-1)?.slice(4, 600) ?? '';
/** What a person does for `ms`: keys typed at about `rate` a second, the pointer moved, the page scrolled, or clicks. */
async function act(kind, ms, rate = 8) {
  const t0 = Date.now();
  let n = 0;
  while (Date.now() - t0 < ms) {
    if (kind === 'typing') { await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'e', code: 'KeyE', text: 'e', windowsVirtualKeyCode: 69 }); await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 }); await sleep(1000 / rate); }
    else if (kind === 'pointer') { await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 200 + ((n * 37) % 700), y: 200 + ((n * 23) % 400) }); await sleep(16); }
    else if (kind === 'scroll') { await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 400, deltaX: 0, deltaY: n % 40 < 20 ? 120 : -120 }); await sleep(50); }
    else if (kind === 'click') { const x = 1395 + ((n * 7) % 30), y = 260 + ((n * 61) % 300); for (const type of ['mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(400); }
    else await sleep(200);
    n++;
  }
  return n;
}
/** The page's work over `ms` while `kind` goes on: script time and frames, by the browser's own counters. */
async function measure(kind, ms = 6000) {
  await f.page.cmd('Performance.enable');
  const read = async () => Object.fromEntries((await f.page.cmd('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value]));
  await f.page.run(`(() => { window.__wwFrames = 0; window.__wwLong = 0; const tick = () => { window.__wwFrames++; window.__wwRaf = requestAnimationFrame(tick); }; cancelAnimationFrame(window.__wwRaf); tick(); try { window.__wwObs?.disconnect(); window.__wwObs = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__wwLong += e.duration; }); window.__wwObs.observe({ type: 'longtask' }); } catch (e) {} })()`);
  const a = await read();
  const t0 = Date.now();
  await act(kind, ms);
  const b = await read();
  const secs = (Date.now() - t0) / 1000;
  const page = JSON.parse(await f.page.run(`JSON.stringify({ frames: window.__wwFrames, long: Math.round(window.__wwLong) })`));
  return { scriptMsPerSec: Math.round(((b.ScriptDuration - a.ScriptDuration) * 1000) / secs), taskMsPerSec: Math.round(((b.TaskDuration - a.TaskDuration) * 1000) / secs), fps: Math.round(page.frames / secs), longTaskMs: page.long, nodes: b.Nodes, listeners: b.JSEventListeners, heapMB: Math.round(b.JSHeapUsedSize / 1e6) };
}
/** Sends one request and waits; returns what it cost. */
async function ask(text) {
  const before = (await f.transcript()).length;
  const sent = await f.type(text);
  if (!sent) throw new Error('the request could not be sent');
  const w = await f.waitDone(420_000);
  await sleep(1200);
  const t = (await f.transcript()).slice(before);
  return { seconds: Math.round(w.seconds), usd: Math.round(costOf(t).usd * 10000) / 10000, requests: t.length };
}

try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  if (one('scripts', 'on') !== 'off') res.allow = await allowScripts();
  if (STATE) { await f.loadState(STATE); }
  await f.go(SITE, STATE ? 6000 : 3500);
  await f.reopenPanel();
  await sleep(1200);
  if (!STATE) { await f.panel.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^\\+?\\s*New theme$/.test(x.textContent.trim())); if (b) b.click(); })()`); await sleep(700); await f.press(`/${NAMES[LEVEL - 1]}$/i`); }
  // (--sitecode on: Advanced mode, with "Use site's own code" ticked for this website)
  if (one('sitecode', '') === 'on' || one('sitecode', '') === 'off') {
    await f.panel.run(`(() => { localStorage.setItem('ww.js.siteCode', JSON.stringify(${one('sitecode', '') === 'on' ? JSON.stringify([HOST]) : '[]'})); const sw = document.querySelector('.mode-switch'); if (sw && !sw.classList.contains('on')) sw.click(); return true; })()`);
    await sleep(700);
    res.permissions = await f.panel.run(`document.querySelector('.perms-btn')?.innerText ?? null`);
  }
  res.usableBefore = await f.panel.run(`chrome.userScripts ? chrome.userScripts.getScripts().then(() => true).catch(() => false) : Promise.resolve(false)`);
  await f.shot(f.page, 'page-before');
  if (ACT !== 'none' && STATE) res.baseline = await measure(ACT);

  res.turn = await ask(SAY);
  res.reply = await lastReply();
  res.design = await design();
  // Chrome's switch was off: the card, then the switch, then the request carries on by itself
  if (!res.usableBefore) {
    res.setupCard = await setupCard();
    res.scriptBeforeSetup = !!res.design.script;
    await f.shot(f.panel, 'panel-setup');
    const before = (await f.transcript()).length;
    res.allow = await allowScripts();
    await f.go(SITE, 4000);
    await f.reopenPanel();
    await sleep(3000);
    // (the panel was opened anew with the switch already on: the card offers Continue, it does not send by itself)
    res.sentByItself = !!(await f.panel.run(`!!document.querySelector('.bubble.thinking')`));
    res.continueOffered = await f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-card button')].find((x) => /^Continue$/.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
    await sleep(800);
    const w = await f.waitDone(420_000).catch(() => null);
    await sleep(1500);
    const t = (await f.transcript()).slice(before);
    res.carriedOn = { requests: t.length, usd: Math.round(costOf(t).usd * 10000) / 10000, seconds: w ? Math.round(w.seconds) : null };
    res.reply = await lastReply();
    res.design = await design();
  }
  if (FOLLOW) { const was = res.design.script?.code ?? ''; res.follow = await ask(FOLLOW); res.followReply = await lastReply(); res.design = await design(); res.scriptSameAfterFollow = (res.design.script?.code ?? '') === was; }
  if (res.design.script) fs.writeFileSync(path.join(f.out, 'script.js'), `// ${res.design.script.about}\n${res.design.script.code}\n`);

  // the approval dialog
  res.dialog = await dialog();
  await f.shot(f.panel, 'panel-dialog');
  const marks = () => f.page.run(`Object.keys(document.documentElement.dataset).filter((k) => k.startsWith('wwScript')).length`);
  res.runningBeforeApproval = await marks();
  if (res.dialog) {
    const yes = one('approve', 'yes') !== 'no';
    res.pressed = await f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => ${yes ? '/Save and Enable/' : '/^Cancel$/'}.test(x.textContent.trim())); if (b) b.click(); return b ? b.textContent.trim() : null; })()`);
    await sleep(2500);
    res.dialogAfter = !!(await dialog());
    res.runningAfter = await marks();
  }
  await f.shot(f.page, 'page-after');
  // (--probe: something asked of the page once the design is in place, for what a request was to change)
  if (one('probe', '')) res.probe = await f.page.run(one('probe', '')).catch((e) => 'failed: ' + e.message);
  if (one('probe2', '')) { await sleep(3500); res.probe2 = await f.page.run(one('probe2', '')).catch((e) => 'failed: ' + e.message); }
  res.edits = await f.stored(`(all) => ((all['site:${HOST}'] || []).find((x) => x.enabled)?.edits || []).map((e) => ({ behavior: e.behavior ? e.behavior.type : null, target: JSON.stringify(e.target || '').slice(0, 80) }))`);
  if (res.runningAfter) {
    if (ACT !== 'none') {
      res.idle = await measure('none', 4000);
      res.active = await measure(ACT);
      await f.shot(f.page, 'page-active');
      await sleep(2500);
      res.settled = await measure('none', 3000);
    }
    if (one('after', '')) {
      const first = res.design.script.code;
      res.after = await ask(one('after', ''));
      res.afterReply = await lastReply();
      const d2 = await design();
      const pressIn = (re) => f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => ${re}.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
      const undo = (label) => f.panel.run(`(() => { const b = document.querySelector('button[aria-label="${label}"]'); if (b && !b.disabled) b.click(); return !!b && !b.disabled; })()`);
      res.changed = { scriptChanged: (d2.script?.code ?? '') !== first, dialog: !!(await dialog()), runningWhileWaiting: await marks() };
      if (res.changed.dialog) { await pressIn('/Save and Enable/'); await sleep(2500); }
      res.changed.runningAfterApproval = await marks();
      res.undo = { pressed: await undo('Undo') };
      await sleep(3000);
      const d3 = await design();
      res.undo = { ...res.undo, firstScriptBack: (d3.script?.code ?? '') === first, dialog: !!(await dialog()), running: await marks() };
      res.redo = { pressed: await undo('Redo') };
      await sleep(3000);
      const d4 = await design();
      res.redo = { ...res.redo, secondScriptBack: (d4.script?.code ?? '') === (d2.script?.code ?? ''), dialog: !!(await dialog()), running: await marks() };
      res.design = d4;
    }
    // what the script can reach: asked in the script's own world
    const contexts = [];
    f.page.on((d) => { if (d.method === 'Runtime.executionContextCreated') contexts.push(d.params.context); });
    await f.page.cmd('Runtime.disable').catch(() => undefined);
    await f.page.cmd('Runtime.enable');
    await sleep(700);
    const world = contexts.filter((c) => c.auxData?.type === 'isolated' && !/^chrome-extension:/.test(c.origin || '')).at(-1) ?? contexts.filter((c) => c.auxData?.type === 'isolated').at(-1);
    res.worlds = contexts.map((c) => `${c.auxData?.type}:${(c.name || '').slice(0, 24)}`).join(' | ').slice(0, 300);
    if (world) {
      const got = await f.page.cmd('Runtime.evaluate', { contextId: world.id, returnByValue: true, expression: `JSON.stringify({ runtimeId: typeof chrome !== 'undefined' && chrome.runtime ? typeof chrome.runtime.id : 'none', sendMessage: typeof chrome !== 'undefined' && chrome.runtime ? typeof chrome.runtime.sendMessage : 'none', storage: typeof chrome !== 'undefined' ? typeof chrome.storage : 'none', tabs: typeof chrome !== 'undefined' ? typeof chrome.tabs : 'none' })` });
      res.reach = { world: world.name, ...JSON.parse(got.result?.result?.value ?? '{}') };
    }
    const code = res.design.script.code;
    res.scan = { chars: code.length, usesSignal: /whimsy\.signal/.test(code), onStop: /whimsy\.onStop/.test(code), eval: /\beval\s*\(|new\s+Function\b|document\.write/.test(code), network: (code.match(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|\.src\s*=/g) || []).join(','), readsTyped: /\.key\b(?!s)|\.code\b|\.value\b|keyCode|\.data\b/.test(code) ? (code.match(/[^\n]*(?:\.key\b(?!s)|\.code\b|\.value\b|keyCode)[^\n]*/g) || []).slice(0, 3).map((l) => l.trim().slice(0, 120)) : [], everyFrame: /requestAnimationFrame/.test(code), interval: (code.match(/setInterval\([^)]*?,\s*(\d+)/g) || []).join(',') };
    // switched off: does it take everything away?
    const before = JSON.parse(await f.page.run(`JSON.stringify({ nodes: document.querySelectorAll('*').length, vars: [...document.documentElement.style].filter((p) => p.startsWith('--')).length })`));
    await f.panel.run(`chrome.storage.local.get('site:${HOST}').then((r) => { const list = r['site:${HOST}'].map((d) => d.enabled && d.script ? { ...d, script: { ...d.script, off: true } } : d); return chrome.storage.local.set({ 'site:${HOST}': list }); }).then(() => true)`);
    await sleep(2000);
    const after = JSON.parse(await f.page.run(`JSON.stringify({ nodes: document.querySelectorAll('*').length, vars: [...document.documentElement.style].filter((p) => p.startsWith('--')).length })`));
    res.stopped = { running: await marks(), nodesBefore: before.nodes, nodesAfter: after.nodes, varsBefore: before.vars, varsAfter: after.vars };
    if (ACT !== 'none') res.afterStop = await measure(ACT, 4000);
  }
} catch (e) {
  res.error = e.message;
} finally {
  const usd = (res.turn?.usd ?? 0) + (res.carriedOn?.usd ?? 0) + (res.follow?.usd ?? 0);
  const s = spent();
  s.usd = Math.round((s.usd + usd) * 10000) / 10000;
  s.runs.push({ label: LABEL, usd: Math.round(usd * 10000) / 10000 });
  fs.mkdirSync(path.dirname(SPEND), { recursive: true });
  fs.writeFileSync(SPEND, JSON.stringify(s, null, 1));
  fs.writeFileSync(path.join(f.out, 'result.json'), JSON.stringify(res, null, 1));
  const { design: d, ...rest } = res;
  console.log(JSON.stringify({ ...rest, script: d?.script ? { about: d.script.about, chars: d.script.code.length, siteCode: d.script.siteCode } : null }, null, 1));
  console.log(`out: ${f.out}; spent so far: $${s.usd} of $${CAP}`);
  await f.close();
}
