/**
 * Development builds only: a small bar over the chat box to try the two ways a chat design is made (the traditional
 * pipeline, the design engine) with different models, and to see what the design has cost so far. Choose the pipeline
 * first, then the model it uses, then (for Gemini) how much it thinks. It only writes the settings that already choose
 * these (the model under AI models for the traditional pipeline; the engine's switch and designer for the engine), so
 * both pipelines run exactly as they do when set from Settings, and each keeps its own model.
 */
import { useEffect, useState } from 'react';
import { ENGINE_KEY, getEngineConfig, updateEngineConfig } from '../engine/config';
import type { EngineConfig } from '../engine/types';
import { saveModel } from '../shared/storage';
import { AUTO_MODEL, type ChatMessage } from '../shared/types';

/** The engine's designer following the model under AI models (stored as no model of its own). */
const SAME = 'same-as-ai-models';

export const DEV_MODELS = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku', provider: 'anthropic' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet', provider: 'anthropic' },
  { id: 'claude-opus-5-5', label: 'Claude Opus', provider: 'anthropic' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8', provider: 'gemini' },
] as const;

/** How much a Gemini model thinks before it answers (billed as output). Claude models do not use it. */
const LEVELS = ['low', 'medium', 'high'] as const;

const usd = (n: number): string => `$${n.toFixed(n >= 1 ? 2 : 4)}`;

/** What one reply cost, as the line under it. */
export function costLine(c: NonNullable<ChatMessage['cost']>): string {
  const model = DEV_MODELS.find((m) => m.id === c.model)?.label ?? c.model ?? '';
  const arch = c.arch === 'legacy' ? 'traditional' : c.arch;
  return `${usd(c.llm + c.image)} (AI ${usd(c.llm)} + images ${usd(c.image)})${model ? ` · ${model}` : ''}${arch ? ` · ${arch}` : ''}`;
}

/** What a design's replies have cost in all (whichever model and pipeline made each). */
export const costOf = (messages: ChatMessage[]): { llm: number; image: number; turns: number } =>
  messages.reduce((t, m) => (m.cost ? { llm: t.llm + m.cost.llm, image: t.image + m.cost.image, turns: t.turns + 1 } : t), { llm: 0, image: 0, turns: 0 });

/**
 * The model a pipeline will use: the traditional one reads the model under AI models; the engine its designer (an
 * Anthropic designer with no model named uses the model under AI models when that is a Claude model).
 */
export function pipelineModel(cfg: EngineConfig, settingsModel: string): string {
  if (!cfg.enabled) return settingsModel;
  if (cfg.designer.model) return cfg.designer.model;
  return cfg.designer.provider === 'anthropic' && /^claude-/i.test(settingsModel) ? settingsModel : '';
}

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

  const current = pipelineModel(cfg, model);
  const shown = DEV_MODELS.find((m) => m.id === current);
  // the choice that follows another: the engine's designer following AI models, or AI models left to Web Whimsy
  const follow = cfg.enabled ? { value: SAME, label: `Same as AI models${model === AUTO_MODEL ? ' (Default)' : ''}`, on: cfg.designer.provider === 'anthropic' && !cfg.designer.model } : { value: AUTO_MODEL, label: 'Default (Web Whimsy chooses)', on: model === AUTO_MODEL || !model };
  const selected = follow.on ? follow.value : (shown?.id ?? '');
  // (each changes only its own field of the stored config, one write at a time, so quick changes keep each other)
  const pipeline = async (engine: boolean) => setCfg(await updateEngineConfig({ enabled: engine }, true));
  const choose = async (id: string) => {
    if (cfg.enabled && id === SAME) return setCfg(await updateEngineConfig({ designer: { provider: 'anthropic', model: '' } }, true));
    if (!cfg.enabled && id === AUTO_MODEL) {
      await saveModel(AUTO_MODEL);
      return setModel(AUTO_MODEL);
    }
    const m = DEV_MODELS.find((x) => x.id === id);
    if (!m) return;
    if (cfg.enabled) {
      setCfg(await updateEngineConfig({ designer: { provider: m.provider, model: m.id } }, true));
    } else {
      // (only the model: the keys stay exactly as stored)
      await saveModel(m.id);
      setModel(m.id);
    }
  };
  const think = async (level: string) =>
    setCfg(await updateEngineConfig({ thinking: (LEVELS as readonly string[]).includes(level) ? (level as EngineConfig['thinking']) : 'low' }, true));
  const total = costOf(messages);
  return (
    <div className="dev-bar" title="Development build: which pipeline and model make the next reply, and what this design has cost">
      <div className="dev-seg" role="radiogroup" aria-label="Pipeline">
        <button type="button" role="radio" aria-checked={!cfg.enabled} className={!cfg.enabled ? 'on' : ''} onClick={() => void pipeline(false)} title="The traditional pipeline: the multi-step design agent">
          Traditional
        </button>
        <button type="button" role="radio" aria-checked={cfg.enabled} className={cfg.enabled ? 'on' : ''} onClick={() => void pipeline(true)} title="The design engine (in development)">
          Engine
        </button>
      </div>
      <select aria-label={`Model for the ${cfg.enabled ? 'engine' : 'traditional pipeline'}`} value={selected} onChange={(e) => void choose(e.target.value)}>
        {!follow.on && !shown && <option value="">{current ? `${current} (choose)` : 'Choose a model'}</option>}
        <option value={follow.value}>{follow.label}</option>
        {DEV_MODELS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      {shown?.provider === 'gemini' && (
        <select aria-label="Gemini thinking level" title="How much Gemini thinks before it answers. Thinking is billed as output, so more costs more." value={cfg.thinking} onChange={(e) => void think(e.target.value)}>
          {!cfg.thinking && <option value="">Thinking: model default</option>}
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              Thinking: {l}
            </option>
          ))}
        </select>
      )}
      <span className="dev-total" title={`AI ${usd(total.llm)} + images ${usd(total.image)} over ${total.turns} replies with a recorded cost`}>
        Design total {usd(total.llm + total.image)}
      </span>
    </div>
  );
}
