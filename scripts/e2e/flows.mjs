// The library's flows on real signed-in pages, pressed through the panel's own buttons (flows-lib.mjs, signed.mjs).
// This spends a little money on the AI (a design is a few cents at most). Build first: the online test build,
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
// Usage:
//   node scripts/e2e/flows.mjs adapt [--designer m] [--artist m]     Storybook (Google Calendar) adapted to a Google Docs document
// What a flow leaves stored is kept in bench-out/flows/state.json for the flows after it.
// A Google Docs document is needed: the first run makes one blank document in the test account ("Untitled document") and
// keeps using it (its address is remembered in bench-out/flows/doc.txt, never printed).
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const command = argv[0];
const one = (name, usual) => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const say = (...a) => console.log(...a);
/** A name as a pattern that matches exactly it. */
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, (m) => '\\' + m);
const STORYBOOK = { file: 'web/seed/themes/storybook-sunrise-themed-calendar.css', host: 'calendar.google.com', title: 'Storybook Sunrise for Google Calendar · Themed', id: 'storybook-calendar-seeded' };
const DOC_FILE = path.join('bench-out', 'flows', 'doc.txt');
/** What the extension had stored at the end of the last flow (each run starts with it newly installed: signed.mjs). */
const STATE = path.join('bench-out', 'flows', 'state.json');

/** The Storybook theme as an install from the website leaves it (src/community/external.ts designFor), unless it is there already. */
async function installStorybook(f) {
  const had = await f.stored(`(all) => (all['site:${STORYBOOK.host}'] || []).some((d) => d.id === '${STORYBOOK.id}')`);
  if (had) return false;
  const css = fs.readFileSync(STORYBOOK.file, 'utf8');
  const now = Date.now();
  const design = { id: STORYBOOK.id, host: STORYBOOK.host, scope: 'site', name: STORYBOOK.title, prompt: '', css, ops: [], enabled: true, createdAt: now, updatedAt: now, community: { themeId: '11111111-1111-4111-8111-111111111111', versionId: '22222222-2222-4222-8222-222222222222', version: 1, slug: 'storybook-sunrise-themed-calendar', hash: '', creator: 'Web Whimsy Studio', pathScope: { mode: 'all' }, displacedIds: [], origin: 'https://web-whimsy.web.app', installedAt: now } };
  await f.panel.run(`chrome.storage.local.get('site:${STORYBOOK.host}').then((s) => chrome.storage.local.set({ 'site:${STORYBOOK.host}': [...(s['site:${STORYBOOK.host}'] || []), ${JSON.stringify(design)}] })).then(() => 'ok')`);
  return true;
}

/** The test document's address: the one remembered, or a new blank document (made once). */
async function docUrl(f) {
  if (fs.existsSync(DOC_FILE)) return fs.readFileSync(DOC_FILE, 'utf8').trim();
  const at = await f.go('https://docs.google.com/document/create', 9000);
  if (!/\/document\/d\/[\w-]+\/edit/.test(at)) throw new Error('a new document could not be made (is the test profile signed in?)');
  const url = at.split('?')[0].split('#')[0];
  fs.mkdirSync(path.dirname(DOC_FILE), { recursive: true });
  fs.writeFileSync(DOC_FILE, url);
  say('made one blank document in the test account for these runs (its address is in bench-out/flows/doc.txt)');
  return url;
}

/** The pictures written into some CSS, each once, however its url() is written (quoted, or bare with escapes). */
const picturesIn = (css) => new Set([...css.matchAll(/url\(\s*(?:"(data:image\/[^"]{20,})"|'(data:image\/[^']{20,})'|(data:image\/(?:\\.|[^)\s"'\\]){20,}))/gi)].map((m) => m[1] ?? m[2] ?? m[3].replace(/\\(.)/g, '$1')));
/** What a design is, in a line, against the theme it was adapted from. */
const describe = (d, src) => {
  const mine = picturesIn(d.css);
  const reused = [...mine].filter((x) => src.has(x)).length;
  return `design "${d.name}": level ${d.level}, ${d.scope}, ${d.css.length} characters of CSS, ${mine.size} pictures in it (${reused} of the theme's ${src.size} reused, ${mine.size - reused} new), ${(d.ops || []).length} operations, ${(d.css.match(/@keyframes/g) || []).length} animations`;
};
/** The tools the AI called in each request of a run (Claude's streamed replies), with the start of what it passed. */
const callsOf = (transcript) =>
  transcript.map((c) => {
    const got = String(c.got ?? '');
    const names = [...got.matchAll(/"type":"tool_use","id":"[^"]+","name":"([^"]+)"/g)].map((m) => m[1]);
    let passed = '';
    try {
      passed = [...got.matchAll(/"partial_json":"((?:[^"\\\\]|\\\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).join('');
    } catch {
      /* not whole */
    }
    return { names, passed };
  });
/** Prints what the requests of this run cost. */
const sayCost = async (f) => {
  const cost = costOf(await f.transcript());
  for (const r of cost.rows) say(`   ${r.model} ${r.tools ? 'designer' : 'no tools'} ${r.status} ${r.seconds.toFixed(1)}s in ${r.fresh}+${r.cached} cached+${r.write} written, out ${r.output}: ${r.usd.toFixed(4)}`);
  say(`AI cost of this run: ${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} ${command} ${one('label', '')} ${cost.usd.toFixed(4)}\n`);
};

if (command === 'adapt') {
  const f = await start({ designer: one('designer', 'claude-haiku-5-5'), artist: one('artist', 'claude-sonnet-5-5'), label: `adapt-${one('label', 'docs')}` });
  try {
    say(`installed the Storybook theme: ${(await installStorybook(f)) ? 'now' : 'it was there'}`);
    const source = await f.stored(`(all) => (all['site:${STORYBOOK.host}'] || []).find((d) => d.id === '${STORYBOOK.id}')`);
    const url = await docUrl(f);
    await f.go(url, 9000);
    await f.shot(f.page, 'docs-before');
    await f.reopenPanel();
    say('page reached by the panel:', await f.panel.run(`document.querySelector('.reach-note, .blocked')?.textContent || 'yes'`).catch(() => '?'));
    say('opened:', await f.pressSoon('/^library/i'));
    await sleep(900);
    const row = `[...document.querySelectorAll('.drow')].find((r) => /storybook/i.test(r.querySelector('.drow-name')?.textContent || ''))`;
    say('quick buttons on the Storybook row:', await f.panel.run(`JSON.stringify([...(${row})?.querySelectorAll('.quick-btn') ?? []].map((b) => b.textContent.trim()))`));
    await f.shot(f.panel, 'library');
    const pressed = await f.pressSoon('/adapt to this site/i', row);
    say('pressed:', pressed);
    if (!pressed) {
      await f.shot(f.panel, 'panel-stuck');
      say('the panel shows:', (await f.panel.run('document.body.innerText').catch(() => '')).split(/\s+/).join(' ').slice(0, 500));
      throw new Error('"Adapt to this site" was not there to press');
    }
    const waited = await f.waitDone();
    say(`finished after ${waited.seconds.toFixed(0)} s; stages: ${waited.stages.join(' > ').slice(0, 600)}`);
    await sleep(2500);
    await f.shot(f.page, 'docs-after');
    await f.shot(f.panel, 'panel-after');
    const talk = await f.chat();
    for (const b of talk.bubbles) say('  ', b.slice(0, 400));
    if (talk.error) say('  ERROR SHOWN:', talk.error);
    const made = await f.stored(`(all) => (all['site:docs.google.com'] || []).map((d) => ({ id: d.id, name: d.name, level: d.level, scope: d.scope, enabled: d.enabled, css: d.css, ops: d.ops }))`);
    const after = await f.stored(`(all) => (all['site:${STORYBOOK.host}'] || []).find((d) => d.id === '${STORYBOOK.id}')`);
    const src = picturesIn(source.css);
    for (const d of made) {
      say(describe(d, src));
      fs.writeFileSync(path.join(f.out, `adapted-${d.id}.css`), d.css);
    }
    say('the original theme is unchanged:', JSON.stringify(after) === JSON.stringify(source));
    await sayCost(f);
    await f.saveState(STATE);
    say('written:', f.out);
  } finally {
    await f.close();
  }
} else if (command === 'copy' || command === 'clear') {
  // copy:  Make a copy of the document's design (the Library, its row's menu), then ask the copy for a change.
  // clear: Clear chat of the design that is on, then ask for a change that needs the design as it is now.
  const f = await start({ designer: one('designer', 'claude-haiku-5-5'), artist: one('artist', 'claude-sonnet-5-5'), label: command });
  try {
    if (!(await f.loadState(STATE))) throw new Error('no state from an earlier flow (run adapt first)');
    const designs = () => f.stored(`(all) => (all['site:docs.google.com'] || []).map((d) => ({ id: d.id, name: d.name, level: d.level, scope: d.scope, path: d.path, enabled: d.enabled, css: d.css, ops: d.ops, edits: d.edits || [], copiedFrom: d.copiedFrom || null }))`);
    const chats = () => f.stored(`(all) => Object.keys(all).filter((k) => k.startsWith('convo:') && all[k] && all[k].host === 'docs.google.com').map((k) => ({ id: all[k].id, designId: all[k].designId, messages: all[k].messages.map((m) => ({ role: m.role, text: String(m.text).slice(0, 160) })) }))`);
    const before = await designs();
    await f.go(await docUrl(f), 9000);
    await f.reopenPanel();
    await sleep(1500);
    if (command === 'copy') {
      const original = before.find((d) => !/ copy| \d+$/.test(d.name)) ?? before[0];
      say('pressed:', await f.rowMenu(`/^${esc(original.name)}$/`, '/^make a copy/i'));
      await sleep(2500);
      const after = await designs();
      const copy = after.find((d) => !before.some((b) => b.id === d.id));
      if (!copy) throw new Error('no copy was made');
      const same = (k) => JSON.stringify(copy[k]) === JSON.stringify(original[k]);
      say(`copy "${copy.name}" (of "${original.name}"): styling the same ${same('css')}, operations the same ${same('ops')}, hand edits the same ${same('edits')}, pictures the same ${[...picturesIn(copy.css)].join() === [...picturesIn(original.css)].join()} (${picturesIn(copy.css).size}), intensity the same ${same('level')}, where it applies the same ${same('scope') && same('path')}; on: copy ${copy.enabled}, original ${after.find((d) => d.id === original.id).enabled}`);
      say('chats now:', JSON.stringify((await chats()).map((c) => [c.designId === copy.id ? 'copy' : 'original', c.messages.length])));
      await f.shot(f.panel, 'panel-after-copy');
      // a change asked of the copy, in its own chat
      await f.press('/^chat\\b/i');
      await sleep(800);
      say('the chat showing is the copy\'s:', (await f.panel.run(`document.body.innerText`)).includes(copy.name.slice(0, 20)));
      const sent = await f.type(one('say', 'Make the Share button forest green with cream text.'));
      say('sent a change to the copy:', sent);
      const waited = await f.waitDone();
      say(`   finished after ${waited.seconds.toFixed(0)} s`);
      await sleep(2500);
      await f.shot(f.page, 'docs-copy-changed');
      const talk = await f.chat();
      say('   AI:', (talk.bubbles.filter((x) => x.startsWith('AI: ')).at(-1) ?? '').slice(4, 400));
      const end = await designs();
      const c2 = end.find((d) => d.id === copy.id);
      const o2 = end.find((d) => d.id === original.id);
      say(`after the change: the copy changed ${c2.css !== copy.css} (${copy.css.length} -> ${c2.css.length} characters), the original untouched ${JSON.stringify(o2.css) === JSON.stringify(original.css) && JSON.stringify(o2.ops) === JSON.stringify(original.ops)}; on: copy ${c2.enabled}, original ${o2.enabled}`);
      say('each has its own chat:', JSON.stringify((await chats()).map((c) => [c.designId === copy.id ? 'copy' : c.designId === original.id ? 'original' : 'other', c.messages.length])));
    } else {
      const target = before.find((d) => d.enabled) ?? before[0];
      const chatBefore = (await chats()).find((c) => c.designId === target.id);
      say(`design "${target.name}": its chat has ${chatBefore?.messages.length ?? 0} messages before`);
      say('pressed:', await f.rowMenu(`/^${esc(target.name)}$/`, '/^clear chat/i'));
      await sleep(2000);
      say('asked first:', JSON.stringify(f.asked));
      const chatAfter = (await chats()).find((c) => c.designId === target.id);
      const mid = (await designs()).find((d) => d.id === target.id);
      say(`after Clear chat: ${chatAfter?.messages.length} message(s) left ("${chatAfter?.messages[0]?.text.slice(0, 90)}"); the design is unchanged ${JSON.stringify(mid) === JSON.stringify(target)}; its pictures ${picturesIn(mid.css).size}`);
      await f.press('/^chat\\b/i');
      await sleep(800);
      const shown = await f.chat();
      say('the chat shows:', JSON.stringify(shown.bubbles.map((x) => x.slice(0, 80))));
      await f.shot(f.panel, 'panel-after-clear');
      const sent = await f.type(one('say', 'What colour is the Share button now? Make it one shade darker, and change nothing else.'));
      say('sent a request after clearing:', sent);
      const waited = await f.waitDone();
      say(`   finished after ${waited.seconds.toFixed(0)} s`);
      await sleep(2000);
      const talk = await f.chat();
      say('   AI:', (talk.bubbles.filter((x) => x.startsWith('AI: ')).at(-1) ?? '').slice(4, 400));
      const t = await f.transcript();
      const first = t.find((c) => /ai\/(messages|gemini|openai)/.test(c.url));
      let body = {};
      try { body = JSON.parse(first?.sent ?? '{}'); } catch { /* not JSON */ }
      const msgs = body.messages ?? [];
      const all = JSON.stringify(msgs);
      say(`the request after clearing: ${msgs.length} message(s); carries the design as it is now ${all.includes('<current_design')}; carries any of the cleared conversation ${(chatBefore?.messages ?? []).filter((m) => m.role === 'user').some((m) => all.includes(m.text.slice(0, 50)))}`);
      const end = (await designs()).find((d) => d.id === target.id);
      say(`after the request: design changed ${end.css !== target.css}, pictures still ${picturesIn(end.css).size}`);
      await f.shot(f.page, 'docs-after-clear');
    }
    await sayCost(f);
    await f.saveState(STATE);
    say('written:', f.out);
  } finally {
    await f.close();
  }
} else if (command === 'chat') {
  // node scripts/e2e/flows.mjs chat [--polish] [--say "message"]... : on the test document, in the chat of its design
  const f = await start({ designer: one('designer', 'claude-haiku-5-5'), artist: one('artist', 'claude-sonnet-5-5'), label: `chat-${one('label', 'docs')}` });
  try {
    if (!(await f.loadState(STATE))) throw new Error('no state from an earlier flow (run adapt first)');
    // (the models asked for now, not the ones the state was saved with)
    await f.panel.run(`chrome.storage.local.get('settings').then((s) => chrome.storage.local.set({ settings: { ...(s.settings || {}), model: ${JSON.stringify(one('designer', 'claude-haiku-5-5'))}, artModel: ${JSON.stringify(one('artist', 'claude-sonnet-5-5'))} } })).then(() => 'ok')`);
    const source = await f.stored(`(all) => (all['site:${STORYBOOK.host}'] || []).find((d) => d.id === '${STORYBOOK.id}')`);
    await f.go(await docUrl(f), 9000);
    await f.reopenPanel();
    await sleep(1500);
    if (argv.includes('--images')) say('"Allow non-vector images" ticked:', await f.panel.run(`(() => { const box = [...document.querySelectorAll('label')].find((l) => /non-vector/i.test(l.textContent || ''))?.querySelector('input[type=checkbox]'); if (!box) return 'no such box'; if (box.disabled) return 'the box is disabled'; if (!box.checked) box.click(); return true; })()`));
    await sleep(400);
    const messages = argv.flatMap((x, i) => (x === '--say' && argv[i + 1] ? [argv[i + 1]] : []));
    let seen = 0;
    const steps = [...(argv.includes('--polish') ? [null] : []), ...messages];
    let n = 0;
    for (const text of steps) {
      n++;
      const sent = text === null ? await f.pressSoon('/polish this page/i') : await f.type(text);
      say(`${n}. ${text === null ? 'pressed "Polish this page"' : `sent: ${text}`}: ${sent ? 'yes' : 'NOT SENT'}`);
      if (!sent) {
        say('the panel shows:', (await f.panel.run('document.body.innerText').catch(() => '')).split(/\s+/).join(' ').slice(0, 400));
        break;
      }
      const waited = await f.waitDone();
      say(`   finished after ${waited.seconds.toFixed(0)} s`);
      await sleep(2500);
      await f.shot(f.page, `docs-after-${n}`);
      const talk = await f.chat();
      say('   AI:', (talk.bubbles.filter((x) => x.startsWith('AI: ')).at(-1) ?? '').slice(4, 500));
      if (talk.error) say('   ERROR SHOWN:', talk.error);
      const all = callsOf(await f.transcript());
      for (const c of all.slice(seen)) say(`   request: ${c.names.join(', ') || '(no tool: words only, or the image model)'}${c.passed ? `  ${c.passed.slice(0, 220)}` : ''}`);
      seen = all.length;
      const pics = await f.stored(`(all) => { const d = (all['site:docs.google.com'] || []).find((x) => x.enabled) || {}; const tokens = [...new Set(String(d.css || '').concat(JSON.stringify(d.ops || [])).match(/ww-asset-art:[0-9a-f]{12}/g) || [])]; return tokens.map((t) => { const r = all['art:' + t.split(':')[1]]; return r ? (String(r.data).startsWith('data:image/svg') ? 'drawn' : 'painted') : 'missing'; }); }`);
      say(`   stored pictures in the design now: ${JSON.stringify(pics)}`);
    }
    await f.shot(f.panel, 'panel-after');
    const made = await f.stored(`(all) => (all['site:docs.google.com'] || []).map((d) => ({ id: d.id, name: d.name, level: d.level, scope: d.scope, enabled: d.enabled, css: d.css, ops: d.ops }))`);
    for (const d of made) {
      say(describe(d, picturesIn(source?.css ?? '')));
      fs.writeFileSync(path.join(f.out, `design-${d.id}.css`), d.css);
    }
    await sayCost(f);
    await f.saveState(STATE);
    say('written:', f.out);
  } finally {
    await f.close();
  }
} else {
  say('usage: node scripts/e2e/flows.mjs adapt [--designer model] [--artist model] [--keep]');
}
