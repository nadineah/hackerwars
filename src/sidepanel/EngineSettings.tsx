import { useEffect, useState } from 'react';
import { DEFAULT_CONFIG, ENGINE_KEY, getEngineConfig, MAX_PASSES, saveEngineConfig } from '../engine/config';
import { LEDGER_KEY, ledgerLine, ledgersCsv, readLedgers, totalsOf, type SessionLedger } from '../engine/ledger';
import type { EngineConfig, ProviderId } from '../engine/types';
import { getSettings, saveGeminiKey } from '../shared/storage';

/**
 * The design engine's development settings (docs/engine/CONFIG.md): only in builds that keep their keys on this
 * device. Which pipeline makes chat designs, which models design and review, the session's limits, and what the last
 * sessions used. Nothing here is shown to people who use the product.
 */

/** Models offered by name; any other id can be typed (checked against the provider's own list when it is used). */
const DESIGNERS: Record<Exclude<ProviderId, 'mock'>, string[]> = {
  anthropic: ['', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  gemini: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
};
const MODEL_NAMES: Record<string, string> = {
  'claude-opus-5-5': 'Claude Opus 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-haiku-5-5': 'Claude Haiku 5.5',
};
const MOCK_DESIGNERS = ['mock-designer', 'mock-layout', 'mock-chatty', 'mock-loop', 'mock-invalid', 'mock-429'];
/** Review passes of either kind: none to MAX_PASSES. */
const PASSES = Array.from({ length: MAX_PASSES + 1 }, (_, n) => n);

function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function EngineSettings({ flash }: { flash: (text: string) => void }) {
  const [cfg, setCfg] = useState<EngineConfig>(DEFAULT_CONFIG);
  const [key, setKey] = useState('');
  const [savedKey, setSavedKey] = useState('');
  const [ledgers, setLedgers] = useState<SessionLedger[]>([]);

  useEffect(() => {
    void getEngineConfig(true).then(setCfg);
    void getSettings().then((s) => {
      setKey(s.geminiKey ?? '');
      setSavedKey(s.geminiKey ?? '');
    });
    void readLedgers().then(setLedgers);
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      if (changes[LEDGER_KEY]) void readLedgers().then(setLedgers);
      if (changes[ENGINE_KEY]) void getEngineConfig(true).then(setCfg);
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  const save = (next: EngineConfig) => {
    setCfg(next);
    void saveEngineConfig(next, true).then(setCfg);
  };
  const limit = (k: keyof EngineConfig['limits'], v: string) => save({ ...cfg, limits: { ...cfg.limits, [k]: Number(v) } });
  const designerModels = cfg.designer.provider === 'mock' ? MOCK_DESIGNERS : DESIGNERS[cfg.designer.provider];
  const last = ledgers.slice(-8).reverse();
  const spent = ledgers.reduce((n, l) => n + totalsOf(l.requests).usd, 0);

  return (
    <section className="set-card" aria-labelledby="set-engine">
      <div className="set-head">
        <h2 id="set-engine">Design engine (development)</h2>
        <p className="set-sub">An experimental way of making chat designs. Off: everything works as before. Applies as soon as you change it.</p>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => (save({ ...cfg, enabled: e.target.checked }), flash(e.target.checked ? 'Design engine on' : 'Design engine off'))} />
        <span>Make chat designs with the design engine</span>
      </label>
      <label>
        Designer
        <select value={cfg.designer.provider} onChange={(e) => { const provider = e.target.value as ProviderId; save({ ...cfg, designer: { provider, model: provider === 'mock' ? MOCK_DESIGNERS[0] : DESIGNERS[provider][0] } }); }}>
          <option value="anthropic">Anthropic</option>
          <option value="gemini">Gemini</option>
          <option value="mock">Mock (no AI, no cost)</option>
        </select>
      </label>
      <label>
        Designer model
        <select value={cfg.designer.model} onChange={(e) => save({ ...cfg, designer: { ...cfg.designer, model: e.target.value } })}>
          {/* (a model typed in before, not on the list, stays choosable) */}
          {cfg.designer.model && !designerModels.includes(cfg.designer.model) && <option value={cfg.designer.model}>{cfg.designer.model}</option>}
          {designerModels.map((m) => (
            <option key={m || 'same'} value={m}>
              {m ? MODEL_NAMES[m] ?? m : 'Same as under AI models'}
            </option>
          ))}
        </select>
        <span className="hint">It also reviews: the review passes below use this model. The engine never switches to a dearer model by itself.</span>
      </label>
      {cfg.designer.provider === 'gemini' && (
        <label>
          Gemini API key
          <input type="password" value={key} placeholder="Paste it here, never into a chat" autoComplete="off" onChange={(e) => setKey(e.target.value)} />
          <span className="hint">Kept on this device with the other keys. {key.trim() !== savedKey ? '' : savedKey ? 'Saved.' : 'None saved yet.'}</span>
          {key.trim() !== savedKey && (
            <button className="primary save-btn" onClick={() => void saveGeminiKey(key).then(() => (setSavedKey(key.trim()), flash(key.trim() ? 'Gemini key saved' : 'Gemini key removed')))}>
              Save key
            </button>
          )}
        </label>
      )}
      <label>
        Visual review passes
        <select value={cfg.reviewPasses} onChange={(e) => save({ ...cfg, reviewPasses: Number(e.target.value) })}>
          {PASSES.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? 'None (the page’s own checks only)' : `${n} pass${n === 1 ? '' : 'es'}`}
            </option>
          ))}
        </select>
        <span className="hint">
          The designer model looks at a screenshot of the page and the designer may fix what it finds, this many times a request. The screenshots go to the designer’s provider, as its own already do: only of the tab being designed, while it is showing, with what is typed into fields blanked, and never of sign-in, account, mail, message or payment pages.
        </span>
      </label>
      <label>
        Image review passes
        <select value={cfg.imagePasses} onChange={(e) => save({ ...cfg, imagePasses: Number(e.target.value) })}>
          {PASSES.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? 'None (only when the designer asks for one)' : `${n} pass${n === 1 ? '' : 'es'}`}
            </option>
          ))}
        </select>
        <span className="hint">Each picture the designer draws is shown back to it this many times to draw it again better. Every pass costs about as much as the drawing did.</span>
      </label>
      <div className="set-head">
        <p className="set-sub">Limits for one request</p>
      </div>
      <label>
        Most it may cost (dollars)
        <input type="number" min="0.01" max="5" step="0.05" value={cfg.limits.maxSessionUsd} onChange={(e) => limit('maxSessionUsd', e.target.value)} />
      </label>
      <label>
        Most replies from the designer
        <input type="number" min="1" max="30" step="1" value={cfg.limits.maxTurns} onChange={(e) => limit('maxTurns', e.target.value)} />
      </label>
      <label>
        Most screenshots for the designer
        <input type="number" min="1" max="8" step="1" value={cfg.limits.maxPrimaryScreenshots} onChange={(e) => limit('maxPrimaryScreenshots', e.target.value)} />
      </label>
      <label>
        Layout changes (moving, resizing, hiding the site's parts)
        <select value={cfg.structure} onChange={(e) => save({ ...cfg, structure: e.target.value as EngineConfig['structure'] })}>
          <option value="asked">When the request calls for them</option>
          <option value="open">Whenever the designer judges them needed (for benchmarks)</option>
          <option value="off">Never</option>
        </select>
      </label>
      <label>
        Most memory for one run of design code (MB)
        <input type="number" min="8" max="256" step="8" value={cfg.limits.sandboxMemoryMb} onChange={(e) => limit('sandboxMemoryMb', e.target.value)} />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={cfg.trace} onChange={(e) => save({ ...cfg, trace: e.target.checked })} />
        <span>Also record what the classic pipeline uses (to compare)</span>
      </label>
      <div className="set-head">
        <p className="set-sub">What the last sessions used (estimates: the provider's bill is the truth){ledgers.length ? `. ${ledgers.length} kept, about $${spent.toFixed(2)} in all.` : ''}</p>
      </div>
      {last.length === 0 && <p className="hint">Nothing yet.</p>}
      {last.map((l) => (
        <p className="hint" key={l.session}>
          {new Date(l.startedAt).toLocaleTimeString()} · {ledgerLine(l)}
        </p>
      ))}
      {ledgers.length > 0 && (
        <div className="set-actions">
          <button className="ghost" onClick={() => download('web-whimsy-engine-sessions.csv', ledgersCsv(ledgers), 'text/csv')}>
            Export CSV
          </button>
          <button className="ghost" onClick={() => download('web-whimsy-engine-sessions.json', JSON.stringify(ledgers, null, 2), 'application/json')}>
            Export JSON
          </button>
          <button className="ghost" onClick={() => void chrome.storage.local.remove(LEDGER_KEY).then(() => setLedgers([]))}>
            Clear
          </button>
        </div>
      )}
    </section>
  );
}
