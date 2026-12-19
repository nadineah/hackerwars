// A look at Settings in the real panel: the AI models card (the chat's models, Edit Mode's own, and the Editor AI
// effort under Advanced). No AI is used.   node scripts/e2e/settings-shot.mjs
import path from 'node:path';
import { start, sleep } from './flows-lib.mjs';

const f = await start({ label: 'settings' });
try {
  await sleep(800);
  if (!(await f.panel.run(`!!document.querySelector('.settings-page')`))) await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); if (b) b.click(); })()`);
  await sleep(900);
  await f.panel.run(`(() => { const d = document.querySelector('details.advanced'); if (d) d.open = true; document.getElementById('set-models')?.scrollIntoView({ block: 'start' }); })()`);
  await sleep(400);
  console.log(await f.panel.run(`JSON.stringify({ selects: [...document.querySelectorAll('#set-models, .set-card')].length, models: [...document.querySelectorAll('.model-select')].map((l) => l.childNodes[0].textContent.trim() + ': ' + l.querySelector('select').selectedOptions[0].textContent), effort: document.querySelector('.editor-effort select')?.value, effortDisabled: document.querySelector('.editor-effort select')?.disabled })`));
  await f.shot(f.panel, '1-models');
  await f.panel.run(`document.querySelector('.editor-effort')?.scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await f.shot(f.panel, '2-editor-effort');
  console.log('written:', path.resolve(f.out));
} finally {
  await f.close();
}
