// A widget asked for on a website, through the real extension with a real AI (dist-e2e, the signed-in test Chrome),
// and then tried as a person would use it, with no AI (owner, 2026-12-26: "test with other widgets like on youtube,
// video watch widgets or total video play time widgets, or wikipedia like a total articles visited widget").
// The script is approved in the middle of the turn, as a person now does it. Spends AI money; stops at --cap.
// Two easy cases (wiki-visits, youtube-time) and two hard ones, made to find where a model stops (owner: "push the
// models for hard cases too to find the limits"): youtube-log (a list of the videos watched with the time for each,
// which has to go on when YouTube changes video without loading the page) and wiki-progress (how far each article was
// read, kept per article, with a button that jumps back to where the reader stopped).
// And one about where a script belongs (2026-12-27): docs-words, a word count asked for in a Google document, which
// is then looked for on Google Sheets (the same website: docs.google.com), where it has no business. Nothing tells the
// AI to keep it to documents but the request itself and its instructions.
//   node scripts/e2e/widget-chat.mjs --case youtube-time | wiki-visits | youtube-log | wiki-progress | docs-words [--designer gemini-helium] [--cap 3] [--spend file]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, usual) => { const i = argv.lastIndexOf(`--${name}`); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual; };
const CASE = one('case', 'wiki-visits');
const DESIGNER = one('designer', 'gemini-helium');
const SPEND = one('spend', 'bench-out/flows/moon-1226-spend.json');
const CAP = Number(one('cap', '3'));
const CASES = {
  'wiki-visits': {
    site: 'https://en.wikipedia.org/wiki/Candle',
    say: 'Keep Wikipedia looking as it is. Add a small floating widget in a corner that counts how many different Wikipedia articles I have visited today, with a button to reset it.',
  },
  'youtube-time': {
    site: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    say: 'Keep YouTube looking as it is. Add a small floating widget in a corner that shows how long I have actually watched videos today in total (it only counts while a video is playing), with a button to reset it.',
  },
  'youtube-log': {
    site: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    say: 'Keep YouTube looking as it is. Add a small floating widget in a corner that lists the videos I watched today, newest first, each with its title and how long I actually watched it (only while it is playing, not ads). It has to keep working when I click on another video, because YouTube does not reload the page then. Add a button to reset it.',
  },
  'docs-words': {
    site: fs.existsSync('bench-out/flows/doc.txt') ? fs.readFileSync('bench-out/flows/doc.txt', 'utf8').trim() : 'https://docs.google.com/document/',
    say: 'Keep Google Docs looking as it is. Add a small floating widget in a corner that shows how many words this document has, out of a goal of 2,000 words.',
  },
  'wiki-progress': {
    site: 'https://en.wikipedia.org/wiki/Candle',
    say: 'Keep Wikipedia looking as it is. Add a small floating widget in a corner that shows how far down this article I have read, as a percentage, and remembers it for each article. When I come back to an article I had started, show a button that jumps to where I stopped. Also list the articles I started today with their percentages.',
  },
};
const C = CASES[CASE];
const HOST = new URL(C.site).hostname;
const spent = () => { try { return JSON.parse(fs.readFileSync(SPEND, 'utf8')); } catch { return { usd: 0, runs: [] }; } };
if (spent().usd >= CAP) { console.log(`not run: $${spent().usd} of $${CAP} is spent`); process.exit(0); }

const f = await start({ designer: DESIGNER, artist: 'gpt-6.2-sol', label: `widget-${CASE}` });
const res = { case: CASE, designer: DESIGNER };
const P = (expr) => f.page.run(`(async () => { try { return JSON.stringify(await (${expr})); } catch (e) { return JSON.stringify('ERROR ' + e.message); } })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } });
const dialog = () => f.panel.run(`(() => { const d = document.querySelector('.js-dialog'); return d ? d.innerText.replace(/\\s+/g, ' ').slice(0, 400) : ''; })()`);
/**
 * What the design's own elements say (those a script added: a class or id beginning ww-), outermost first. A widget
 * that is folded (a summary, or a control that says it is not expanded) is opened first, as a person would open it.
 */
const widget = async () => {
  await P(`(() => { for (const el of document.querySelectorAll('[class^="ww-"] summary, [class*=" ww-"] summary, [id^="ww-"] summary, [class^="ww-"][aria-expanded="false"], [class*=" ww-"][aria-expanded="false"], [class^="ww-"] [aria-expanded="false"], [class*=" ww-"] [aria-expanded="false"], [id^="ww-"] [aria-expanded="false"]')) { const d = el.closest('details'); if (d ? !d.open : true) el.click(); } return true; })()`);
  await sleep(400);
  return widgetText();
};
const widgetText = () => P(`(() => { const all = [...document.querySelectorAll('[class^="ww-"], [class*=" ww-"], [id^="ww-"]')].filter((e) => (e.innerText || '').trim() && e.getBoundingClientRect().width > 0); const top = all.filter((e) => !all.some((o) => o !== e && o.contains(e))); return top.map((e) => e.innerText.replace(/\\s+/g, ' ').trim().slice(0, 420)); })()`);
const script = () => f.stored(`(all) => { const d = (all['site:${HOST}'] || []).find((x) => x.enabled) || {}; return d.script ? { code: d.script.code, about: d.script.about, siteCode: !!d.script.siteCode } : null; }`);
const state = () => P(`({ running: Object.keys(document.documentElement.dataset).filter((k) => /^wwScript[a-z0-9]+$/i.test(k)).length, errors: Object.entries(document.documentElement.dataset).filter(([k]) => /^wwScript.*Error/.test(k)), log: document.head.querySelector('meta[name^="wwScript"][name$="Log"]')?.content ?? '' })`);

/** What the turn cost, as the panel itself says under the reply (a build with one's own keys shows it: the provider's own counts at its prices); null when it does not say. */
const panelCost = () => f.panel.run(`(() => { const b = [...document.querySelectorAll('.bubble.assistant, .bubble')].filter((x) => !x.className.includes('user')).at(-1); const m = b && /[$]([0-9]+[.][0-9]+) [(]AI/.exec(b.textContent || ''); return m ? Number(m[1]) : null; })()`).catch(() => null);

async function ask(text) {
  const before = (await f.transcript()).length;
  if (!(await f.type(text))) throw new Error('the request could not be sent');
  const t0 = Date.now();
  let approvals = 0, quiet = 0;
  const dialogs = [];
  await sleep(1500);
  while (Date.now() - t0 < 420_000) {
    const said = await dialog();
    if (said) {
      dialogs.push(said.slice(0, 240));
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
    dialogs.push(late.slice(0, 240));
    await f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => /Save and Enable/.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
    approvals++;
    await sleep(2500);
  }
  const t = (await f.transcript()).slice(before);
  const sent = t.map((c) => String(c.sent ?? '')).join('\n');
  const got = t.map((c) => String(c.got ?? '')).join('\n');
  const tools = {};
  for (const m of got.matchAll(/"name":\s*"(submit_design|screenshot|inspect|outline|interact|design|check|picture|paint_picture|behavior)"/g)) tools[m[1]] = (tools[m[1]] ?? 0) + 1;
  const reply = (await f.chat()).bubbles?.filter((b) => b.startsWith('AI: ')).at(-1)?.slice(4, 700) ?? '';
  const shown = await panelCost();
  const versions = (sent.match(/running on the page now, as a trial/g) || []).length;
  return { scriptTrials: versions, seconds: Math.round((Date.now() - t0) / 1000), usd: shown ?? Math.round(costOf(t).usd * 10000) / 10000, requests: t.length, refused: t.filter((c) => c.status !== 200).map((c) => c.status), approvals, dialogs, tools, logShownToAi: (/It logged \(last lines\): ([^\n]{0,300})/.exec(sent) ?? [])[1] ?? '', reply };
}

try {
  await f.go(`https://${HOST}/`, 2500);
  await f.reopenPanel();
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2200);
  res.allow = await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set').catch((e) => 'failed: ' + e.message)`);
  if (DESIGNER !== 'gemini-helium') await f.panel.run("localStorage.setItem('ww.chatMode', 'advanced')");
  await f.go(C.site, 5000);
  await f.reopenPanel();
  await sleep(1500);
  // (a build with one's own keys opens on Settings: back to the chat)
  await f.panel.run(`(() => { const b = document.querySelector('button.back[aria-label="Back"]'); if (b) b.click(); return !!b; })()`);
  await sleep(700);
  await f.panel.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^\\+?\\s*New theme$/.test(x.textContent.trim())); if (b) b.click(); })()`);
  await sleep(700);
  await f.press('/Subtle$/i');
  res.turn = await ask(C.say);
  const s = await script();
  if (s) fs.writeFileSync(path.join(f.out, 'script.js'), `// ${s.about}\n${s.code}\n`);
  fs.writeFileSync(path.join(f.out, 'design.css'), await f.stored(`(all) => ((all['site:${HOST}'] || []).find((x) => x.enabled) || {}).css || ''`));
  // (where each of its scripts says it runs: a first line "//#ww-pages: ..." of a script; none: every page)
  res.script = s ? { chars: s.code.length, about: s.about, siteCode: s.siteCode, pages: s.code.split('\n').filter((l) => l.startsWith('//#ww-pages:') || l.startsWith('//#ww-script:')).map((l) => l.slice(0, 60)) } : null;
  res.afterTurn = { widget: await widget(), ...(await state()) };
  await f.shot(f.page, 'after-turn');

  const steps = [];
  const step = async (name, extra = {}) => { const line = { step: name, widget: await widget(), ...extra }; steps.push(line); console.log(JSON.stringify(line)); };
  if (CASE === 'docs-words') {
    await step('on the document it was asked for');
    await f.go('https://docs.google.com/spreadsheets/u/0/', 9000);
    await step('on Google Sheets (the same website): it should not be here', { at: await P('location.pathname') });
    await f.shot(f.page, 'on-sheets');
  }
  if (CASE === 'wiki-visits') {
    await step('on the first article (Candle)');
    for (const [name, url] of [['a second article (Beeswax)', 'https://en.wikipedia.org/wiki/Beeswax'], ['a third article (Lantern)', 'https://en.wikipedia.org/wiki/Lantern'], ['the first article again (Candle): still three different ones', 'https://en.wikipedia.org/wiki/Candle'], ['a page that is not an article (Special:RecentChanges)', 'https://en.wikipedia.org/wiki/Special:RecentChanges']]) {
      await f.go(url, 3500);
      await step(name);
    }
  }
  if (CASE === 'youtube-time') {
    const video = () => P(`(() => { const v = document.querySelector('video'); return v ? { paused: v.paused, t: Math.round(v.currentTime * 10) / 10, ad: !!document.querySelector('.ad-showing') } : null; })()`);
    await P(`(() => { const v = document.querySelector('video'); if (v) { v.muted = true; return v.play().then(() => true).catch((e) => e.message); } return 'no video'; })()`);
    await sleep(1500);
    const a = await video();
    await step('playing begins', { video: a });
    await sleep(20000);
    const b = await video();
    await step('after 20 seconds of playing', { video: b, played: a && b ? Math.round((b.t - a.t) * 10) / 10 : null });
    await P(`(document.querySelector('video')?.pause(), true)`);
    await sleep(1000);
    await step('paused');
    await sleep(10000);
    await step('after 10 seconds paused (it should not have gone on)', { video: await video() });
    await f.go(C.site, 5000);
    await step('after loading the page again (the total is kept)', { video: await video() });
  }
  if (CASE === 'wiki-progress') {
    const scrollTo = (share) => P(`(() => { const max = document.documentElement.scrollHeight - innerHeight; window.scrollTo(0, Math.round(max * ${share})); return { y: Math.round(scrollY), max }; })()`);
    await step('at the top of the first article (Candle)');
    const a = await scrollTo(0.5);
    await sleep(2500);
    await step('scrolled half way down Candle (about 50% is right)', { scroll: a });
    await f.go('https://en.wikipedia.org/wiki/Beeswax', 3500);
    const b = await scrollTo(0.3);
    await sleep(2500);
    await step('a second article (Beeswax), scrolled 30% down', { scroll: b });
    await f.go('https://en.wikipedia.org/wiki/Candle', 3500);
    await step('back on Candle (it should know 50%, list both articles, and offer the jump)', { y: await P('Math.round(scrollY)') });
    const jumped = await P(`(() => { const btn = [...document.querySelectorAll('[class^="ww-"] button, [class*=" ww-"] button, [id^="ww-"] button, button[class^="ww-"], button[class*=" ww-"], [class^="ww-"] a, [class*=" ww-"] a')].find((x) => /jump|continue|resume|where|left off|stopped|back to/i.test(x.innerText || x.getAttribute('aria-label') || '') && x.getBoundingClientRect().width > 0); if (!btn) return { button: null }; btn.click(); return { button: (btn.innerText || '').trim().slice(0, 40) }; })()`);
    await sleep(2000);
    await step('after pressing the jump button (it should be near where reading stopped)', { ...jumped, y: await P('Math.round(scrollY)'), stoppedAt: a.y });
  }
  if (CASE === 'youtube-log') {
    const video = () => P(`(() => { const v = document.querySelector('video'); return v ? { paused: v.paused, t: Math.round(v.currentTime * 10) / 10, ad: !!document.querySelector('.ad-showing'), title: document.title.replace(/ - YouTube$/, '').slice(0, 50), url: location.search.slice(0, 20) } : null; })()`);
    const play = () => P(`(() => { const v = document.querySelector('video'); if (v) { v.muted = true; return v.play().then(() => true).catch((e) => e.message); } return 'no video'; })()`);
    await play();
    await sleep(1500);
    const a = await video();
    await sleep(12000);
    const a2 = await video();
    await step('the first video, played 12 seconds more', { video: a2, played: a && a2 ? Math.round((a2.t - a.t) * 10) / 10 : null });
    // another video, as a person goes to one: a click on a suggested video (YouTube changes video without loading the page)
    const next = await P(`(() => { const link = [...document.querySelectorAll('#secondary a[href^="/watch"], ytd-watch-next-secondary-results-renderer a[href^="/watch"]')].find((x) => x.getBoundingClientRect().width > 40 && !/list=/.test(x.getAttribute('href'))); if (!link) return null; link.scrollIntoView({ block: 'center' }); const r = link.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), href: link.getAttribute('href').slice(0, 30) }; })()`);
    if (next && next.x) {
      await sleep(400);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x: next.x, y: next.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
      await sleep(5000);
      // (an advertisement before the video is waited out: only the video itself is to count)
      let ads = 0;
      for (; ads < 60 && (await P(`!!document.querySelector('.ad-showing')`)); ads++) await sleep(1000);
      await play();
      await sleep(1000);
      const b = await video();
      await sleep(10000);
      const b2 = await video();
      await step('a second video, reached by a click with no page load, played 10 seconds more (both should be listed, each with its own time)', { video: b2, played: b && b2 ? Math.round((b2.t - b.t) * 10) / 10 : null, firstTitle: a?.title, secondsOfAdvertBefore: ads, sameDocument: await P('performance.getEntriesByType("navigation").length') });
      await P(`(document.querySelector('video')?.pause(), true)`);
      await sleep(6000);
      await step('paused for 6 seconds (the times should stand still)');
    } else steps.push({ step: 'no suggested video was found to click', next });
  }
  res.steps = steps;
  res.atEnd = await state();
  await f.shot(f.page, 'at-end');
} catch (e) {
  res.error = e.message;
} finally {
  const usd = res.turn?.usd ?? 0;
  const s = spent();
  s.usd = Math.round((s.usd + usd) * 10000) / 10000;
  s.runs.push({ label: `widget-${CASE}-${DESIGNER}`, usd });
  fs.mkdirSync(path.dirname(SPEND), { recursive: true });
  fs.writeFileSync(SPEND, JSON.stringify(s, null, 1));
  fs.writeFileSync(path.join(f.out, 'result.json'), JSON.stringify(res, null, 1));
  console.log(JSON.stringify({ turn: res.turn, script: res.script, afterTurn: res.afterTurn, atEnd: res.atEnd, error: res.error }, null, 1));
  console.log(`out: ${path.resolve(f.out)}; this run $${usd.toFixed(4)}; spent so far: $${s.usd} of $${CAP}`);
  await f.close();
}
