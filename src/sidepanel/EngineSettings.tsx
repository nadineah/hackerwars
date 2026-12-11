import { useEffect, useState } from 'react';
import { DEFAULT_CONFIG, ENGINE_KEY, getEngineConfig, saveEngineConfig } from '../engine/config';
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
const REVIEWERS: Record<Exclude<ProviderId, 'mock'>, string[]> = {
  anthropic: ['claude-haiku-5-5'],
  gemini: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'],
};
const MOCK_DESIGNERS = ['mock-designer', 'mock-layout', 'mock-chatty', 'mock-loop', 'mock-invalid', 'mock-429'];
const MOCK_REVIEWERS = ['mock-reviewer', 'mock-reviewer-issue', 'mock-reviewer-bad', 'mock-reviewer-fail'];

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
  const reviewerModels = cfg.reviewer.provider === 'off' ? [] : cfg.reviewer.provider === 'mock' ? MOCK_REVIEWERS : REVIEWERS[cfg.reviewer.provider];
  const reviewerReady = cfg.reviewer.provider !== 'off' && !!cfg.reviewer.model && cfg.reviewConsent;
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
        <input list="ww-engine-designers" value={cfg.designer.model} placeholder={cfg.designer.provider === 'anthropic' ? 'The model chosen under AI models' : 'A model id'} onChange={(e) => save({ ...cfg, designer: { ...cfg.designer, model: e.target.value.trim() } })} />
        <datalist id="ww-engine-designers">{designerModels.filter(Boolean).map((m) => <option key={m} value={m} />)}</datalist>
        {cfg.designer.provider === 'anthropic' && <span className="hint">Empty: the model chosen under AI models. The engine never switches to a dearer model by itself.</span>}
      </label>
      {(cfg.designer.provider === 'gemini' || cfg.reviewer.provider === 'gemini') && (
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
        Visual reviewer
        <select value={cfg.reviewer.provider} onChange={(e) => { const provider = e.target.value as ProviderId | 'off'; save({ ...cfg, reviewer: { provider, model: provider === 'off' ? '' : provider === 'mock' ? MOCK_REVIEWERS[0] : REVIEWERS[provider][0] } }); }}>
          <option value="off">Off (the page's own checks only)</option>
          <option value="gemini">Gemini</option>
          <option value="anthropic">Anthropic</option>
          <option value="mock">Mock (no AI, no cost)</option>
        </select>
      </label>
      {cfg.reviewer.provider !== 'off' && <>
        <label>
          Reviewer model
          <input list="ww-engine-reviewers" value={cfg.reviewer.model} placeholder="A small model that can see pictures" onChange={(e) => save({ ...cfg, reviewer: { ...cfg.reviewer, model: e.target.value.trim() } })} />
          <datalist id="ww-engine-reviewers">{reviewerModels.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={cfg.reviewConsent} onChange={(e) => save({ ...cfg, reviewConsent: e.target.checked })} />
          <span>Send screenshots of the page to the reviewer's provider</span>
        </label>
        <p className="hint">Only of the tab being designed, while it is showing; what is typed into fields is blanked; sign-in, account, mail, message and payment pages are never photographed. {reviewerReady ? 'The reviewer is on.' : 'The reviewer stays off until a model is chosen and this is ticked.'}</p>
      </>}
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
        Most reviews
        <input type="number" min="1" max="8" step="1" value={cfg.limits.maxReviews} onChange={(e) => limit('maxReviews', e.target.value)} />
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
