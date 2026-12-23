// Simplified / Advanced chat mode: what is remembered, and the models Simplified uses (src/sidepanel/chatMode.ts,
// simplified() in src/shared/storage.ts). The real panel is checked by scripts/e2e/chat-mode.mjs.
import { CHAT_MODE_KEY, DEFAULT_CHAT_MODE, readChatMode, saveChatMode } from '../src/sidepanel/chatMode';
import { simplified } from '../src/shared/storage';
import { DEFAULT_ART_MODEL, DEFAULT_MODEL, DEFAULT_THINKING, DEFAULT_EDITOR_AI, type Settings } from '../src/shared/types';

let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); };

/** The panel's storage, kept as a page reload or a browser restart keeps it (the same store read again). */
const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

const s = store();
ok('a new user starts in Simplified mode', DEFAULT_CHAT_MODE === 'simple' && readChatMode(s) === 'simple');
saveChatMode('advanced', s);
ok('Advanced is kept when the panel opens again', readChatMode(s) === 'advanced' && s.m.get(CHAT_MODE_KEY) === 'advanced');
saveChatMode('simple', s);
ok('Simplified is kept when the panel opens again', readChatMode(s) === 'simple');
s.m.set(CHAT_MODE_KEY, 'expert');
ok('something else stored reads as the default', readChatMode(s) === 'simple');
const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
ok('storage that cannot be used: Simplified, and saving does not throw', readChatMode(broken) === 'simple' && (saveChatMode('advanced', broken), true));
ok('no storage at all: Simplified', readChatMode(null) === 'simple');

const chosen: Settings = {
  apiKey: 'a', openaiKey: 'o', geminiKey: 'g', model: 'claude-sonnet-5-5', artModel: 'claude-sonnet-5-5',
  thinking: { designer: ['high', 'high', 'high', 'high'], art: ['medium', 'medium', 'medium', 'medium'] },
  editor: { ...DEFAULT_EDITOR_AI, model: 'gpt-6.2-sol' }, theme: 'dark', previews: false,
};
const copy = JSON.stringify(chosen);
const simple = simplified(chosen);
ok('Simplified uses the default designer, illustrator and thinking', simple.model === DEFAULT_MODEL && simple.artModel === DEFAULT_ART_MODEL && JSON.stringify(simple.thinking) === JSON.stringify(DEFAULT_THINKING), simple);
ok('the keys, Edit Mode and the panel settings are left as they are', simple.apiKey === 'a' && simple.geminiKey === 'g' && simple.editor.model === 'gpt-6.2-sol' && simple.theme === 'dark' && simple.previews === false);
ok("Advanced mode's choices are not changed", JSON.stringify(chosen) === copy);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
