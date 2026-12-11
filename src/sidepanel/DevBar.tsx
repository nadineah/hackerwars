/**
 * Development builds only: a small bar over the chat box to try the two ways a chat design is made (the legacy
 * pipeline, the design engine) with different models, and to see what the design has cost so far. It only writes
 * the settings that already choose these (the model under AI models, and the engine's switch and designer), so
 * both pipelines run exactly as they do when set from Settings.
 */
import { useEffect, useState } from 'react';
import { ENGINE_KEY, getEngineConfig, saveEngineConfig } from '../engine/config';
import type { EngineConfig } from '../engine/types';
import type { ChatMessage } from '../shared/types';

export const DEV_MODELS = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku', provider: 'anthropic' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet', provider: 'anthropic' },
  { id: 'claude-opus-5-5', label: 'Claude Opus', provider: 'anthropic' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8', provider: 'gemini' },
] as const;

const usd = (n: number): string => `$${n.toFixed(n >= 1 ? 2 : 4)}`;

/** What one reply cost, as the line under it. */
export function costLine(c: NonNullable<ChatMessage['cost']>): string {
  const model = DEV_MODELS.find((m) => m.id === c.model)?.label ?? c.model ?? '';
  return `${usd(c.llm + c.image)} (AI ${usd(c.llm)} + images ${usd(c.image)})${model ? ` · ${model}` : ''}${c.arch ? ` · ${c.arch}` : ''}`;
}

/** What a design's replies have cost in all (whichever model and pipeline made each). */
export const costOf = (messages: ChatMessage[]): { llm: number; image: number; turns: number } =>
  messages.reduce((t, m) => (m.cost ? { llm: t.llm + m.cost.llm, image: t.image + m.cost.image, turns: t.turns + 1 } : t), { llm: 0, image: 0, turns: 0 });

export function DevBar({ messages }: { messages: ChatMessage[] }) {
  const [cfg, setCfg] = useState<EngineConfig | null>(null);
  const [model, setModel] = useState('');
  useEffect(() => {
    const load = () => {
      void getEngineConfig(true).then(setCfg);
      void chrome.storage.local.get('settings').then((s) => setModel(String((s.settings as { model?: string } | undefined)?.model ?? '')));
    };
    load();
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && (ENGINE_KEY in changes || 'settings' in changes)) load();
    };
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, []);
  if (!cfg) return null;

  // one choice of model for both pipelines: the legacy one reads the model under AI models, the engine its designer
  const shown = DEV_MODELS.find((m) => m.id === (cfg.enabled ? cfg.designer.model : model)) ?? DEV_MODELS.find((m) => m.id === model);
  const choose = async (id: string, enabled: boolean) => {
    const m = DEV_MODELS.find((x) => x.id === id);
    const next = await saveEngineConfig({ ...cfg, enabled, ...(m ? { designer: { provider: m.provider, model: m.id } } : {}) }, true);
    setCfg(next);
    if (m) {
      const cur = ((await chrome.storage.local.get('settings')).settings ?? {}) as Record<string, unknown>;
      await chrome.storage.local.set({ settings: { ...cur, model: m.id } });
      setModel(m.id);
    }
  };
  // how much a Gemini model thinks before it answers (billed as output): the engine's own setting, which the legacy
  // workflow on Gemini reads too. Claude models do not use it.
  const LEVELS = ['low', 'medium', 'high'] as const;
  const onGemini = shown?.provider === 'gemini';
  const level = Math.max(0, LEVELS.indexOf(cfg.thinking as (typeof LEVELS)[number]));
  const think = async (i: number) => setCfg(await saveEngineConfig({ ...cfg, thinking: LEVELS[i] ?? 'low' }, true));
  const total = costOf(messages);
  return (
    <div className="dev-bar" title="Development build: which pipeline and model make the next reply, and what this design has cost">
      <select aria-label="Architecture" value={cfg.enabled ? 'engine' : 'legacy'} onChange={(e) => void choose(shown?.id ?? '', e.target.value === 'engine')}>
        <option value="legacy">Legacy</option>
        <option value="engine">Engine</option>
      </select>
      <select aria-label="Model" value={shown?.id ?? ''} onChange={(e) => void choose(e.target.value, cfg.enabled)}>
        {!shown && <option value="">{model || 'model'}</option>}
        {DEV_MODELS.map((m) => (
          <option key={m.id} value={m.id}>{m.label}</option>
        ))}
      </select>
      <label className="dev-think" title={onGemini ? 'How much the Gemini model thinks before it answers. Thinking is billed as output, so more costs more.' : 'Only Gemini models use this setting.'}>
        Thinking
        <input type="range" min={0} max={LEVELS.length - 1} step={1} value={level} disabled={!onGemini} aria-valuetext={LEVELS[level]} onChange={(e) => void think(Number(e.target.value))} />
        <span>{onGemini ? (cfg.thinking ? LEVELS[level] : 'model default') : 'n/a'}</span>
      </label>
      <span className="dev-total" title={`AI ${usd(total.llm)} + images ${usd(total.image)} over ${total.turns} replies with a recorded cost`}>
        Design total {usd(total.llm + total.image)}
      </span>
    </div>
  );
}
