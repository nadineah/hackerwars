// API keys never stay in chrome.storage.local (every site's content script can read it): kept apart, and moved out
// of it when found there.
const mem: Record<string, any> = {};
(globalThis as any).chrome = {
  storage: {
    local: {
      get: async (k: string) => ({ [k]: mem[k] }),
      set: async (o: Record<string, unknown>) => void Object.assign(mem, JSON.parse(JSON.stringify(o))),
    },
  },
};
import { getSettings, saveModelSettings, saveTheme } from '../src/shared/storage';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

(async () => {
  mem.settings = { apiKey: 'sk-ant-old', openaiKey: 'sk-oai-old', model: 'claude-opus-5-5', theme: 'dark' };
  const s = await getSettings();
  ok('keys saved before still work', s.apiKey === 'sk-ant-old' && s.openaiKey === 'sk-oai-old' && s.model === 'claude-opus-5-5', s);
  ok('…and are no longer in chrome.storage.local', !('apiKey' in mem.settings) && !('openaiKey' in mem.settings) && mem.settings.theme === 'dark', mem.settings);

  await saveModelSettings({ apiKey: 'sk-ant-new', openaiKey: '', model: 'claude-sonnet-5-5' });
  await saveTheme('light');
  const after = await getSettings();
  ok('saving keys never writes them to chrome.storage.local', !JSON.stringify(mem).includes('sk-'), mem);
  ok('…yet they are read back, with the other settings', after.apiKey === 'sk-ant-new' && after.openaiKey === '' && after.model === 'claude-sonnet-5-5' && after.theme === 'light', after);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
