// The model choices in a real side panel (development build): the bar over the chat box and Settings choose the same
// stored values, so a change in either shows in the other and is what the next request uses. No AI is called.
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs && node scripts/e2e/models.mjs
import { launch, sleep } from './harness.mjs';

const { panel, ok, done } = await launch({ pages: { '/': '<!doctype html><title>Models</title><h1>A page</h1>' } });

const stored = async () => JSON.parse(await panel.run(`chrome.storage.local.get(['settings', 'engine']).then((r) => JSON.stringify({ model: r.settings?.model ?? null, engine: r.engine ?? null }))`));
/** Picks an option in a select the way a person does (React hears the change). */
const pick = (selector, value) => panel.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return 'no ' + ${JSON.stringify(selector)}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const valueOf = (selector) => panel.run(`document.querySelector(${JSON.stringify(selector)})?.value ?? null`);
const click = (selector) => panel.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
/** The select in Settings that comes right after a label's words. */
const settingsSelect = (words) => panel.run(`(() => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(words)})); const s = l?.querySelector('select'); if (!s) return null; s.dataset.e2e = ${JSON.stringify(words)}; return s.value; })()`);
const BAR = '.dev-bar select[aria-label^="Model"]';

try {
  await panel.run(`chrome.storage.local.get('settings').then(async (r) => chrome.storage.local.set({ settings: { ...(r.settings ?? {}), model: 'auto' }, engine: { enabled: false, designer: { provider: 'anthropic', model: '' } } }))`);
  // (with no key saved yet, the panel opens on Settings: back to the chat)
  await sleep(1500);
  await panel.run(`[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent.trim()) === 'Back')?.click()`);
  for (let i = 0; i < 40 && (await valueOf(BAR)) !== 'auto'; i++) await sleep(250);
  ok('the bar shows on the chat, with Default chosen for the traditional pipeline', (await valueOf(BAR)) === 'auto', await valueOf(BAR));

  // ---- traditional: the bar, then Settings
  await pick(BAR, 'claude-opus-5-5');
  await sleep(500);
  ok('traditional, bar: choosing Opus stores it as the model', (await stored()).model === 'claude-opus-5-5', await stored());
  await click('button[aria-label="Settings"]');
  await sleep(900);
  ok('…and Settings, AI models shows Opus', (await settingsSelect('Model')) === 'claude-opus-5-5');
  await pick('select[data-e2e="Model"]', 'claude-sonnet-5-5');
  await sleep(200);
  await panel.run(`[...document.querySelectorAll('button.save-btn')].find((b) => !b.disabled && b.textContent.trim() === 'Save')?.click()`);
  await sleep(600);
  ok('traditional, Settings: choosing Sonnet and Save stores it', (await stored()).model === 'claude-sonnet-5-5', await stored());

  // ---- the pipeline: the bar's switch and Settings' checkbox
  const engineBox = `[...document.querySelectorAll('label.check-row')].find((l) => /Make chat designs with the design engine/.test(l.textContent))?.querySelector('input')`;
  await panel.run(`${engineBox}?.click()`);
  await sleep(600);
  ok('pipeline, Settings: ticking the engine switches it on', (await stored()).engine?.enabled === true, (await stored()).engine);

  // ---- the engine's designer model: Settings, then the bar
  ok('…Settings shows the designer following AI models', (await settingsSelect('Designer model')) === '');
  await pick('select[data-e2e="Designer model"]', 'claude-haiku-5-5');
  await sleep(600);
  ok('engine, Settings: choosing Haiku stores it as the designer', (await stored()).engine?.designer?.model === 'claude-haiku-5-5', (await stored()).engine);
  ok('review passes, Settings: two passes are stored', (await settingsSelect('Visual review passes')) !== null && (await pick('select[data-e2e="Visual review passes"]', '2')) === true);
  await sleep(600);
  ok('…stored as two', (await stored()).engine?.reviewPasses === 2, (await stored()).engine);
  await settingsSelect('Image review passes');
  await pick('select[data-e2e="Image review passes"]', '1');
  await sleep(600);
  ok('image passes, Settings: one pass is stored', (await stored()).engine?.imagePasses === 1, (await stored()).engine);

  // back to the chat: the bar shows what Settings chose, and changes from it keep the passes
  await panel.run(`[...document.querySelectorAll('button')].find((b) => /^(Back|Done|Close)/i.test(b.getAttribute('aria-label') ?? b.textContent.trim()))?.click()`);
  await sleep(800);
  ok('engine: the bar shows the engine and the designer Settings chose', (await valueOf(BAR)) === 'claude-haiku-5-5' && (await panel.run(`document.querySelector('.dev-bar [role=radio][aria-checked=true]')?.textContent.trim()`)) === 'Engine', await valueOf(BAR));
  await pick(BAR, 'claude-opus-5-5');
  await sleep(600);
  const e1 = (await stored()).engine;
  ok('engine, bar: choosing Opus stores it as the designer and keeps both passes', e1?.designer?.model === 'claude-opus-5-5' && e1?.designer?.provider === 'anthropic' && e1?.reviewPasses === 2 && e1?.imagePasses === 1, e1);
  await pick(BAR, 'same-as-ai-models');
  await sleep(600);
  ok('engine, bar: "Same as AI models" stores no designer model of its own', (await stored()).engine?.designer?.model === '' && (await valueOf(BAR)) === 'same-as-ai-models', (await stored()).engine);
  ok('…and the traditional model was never touched by the engine choices', (await stored()).model === 'claude-sonnet-5-5', await stored());
  await click('.dev-bar [role=radio]:not([aria-checked=true])');
  await sleep(600);
  ok('pipeline, bar: Traditional switches the engine off and shows the traditional model again', (await stored()).engine?.enabled === false && (await valueOf(BAR)) === 'claude-sonnet-5-5', [(await stored()).engine?.enabled, await valueOf(BAR)]);
  await pick(BAR, 'auto');
  await sleep(500);
  ok('traditional, bar: Default can be chosen again', (await stored()).model === 'auto' && (await valueOf(BAR)) === 'auto', await stored());
} finally {
  await done();
}
