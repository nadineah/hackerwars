import { useEffect, useState } from 'react';
import { getSettings, saveGeminiKey } from '../shared/storage';

/** The Gemini key of a build that uses its owner's own keys. It is kept as soon as it is saved, apart from the Save of the other keys. */
export function GeminiKey({ flash }: { flash: (text: string) => void }) {
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => {
    void getSettings().then((s) => {
      setKey(s.geminiKey ?? '');
      setSaved(s.geminiKey ?? '');
    });
  }, []);
  return (
    <label>
      Gemini API key
      <input type="password" value={key} placeholder="Paste it here, never into a chat" autoComplete="off" onChange={(e) => setKey(e.target.value)} />
      <span className="hint">Kept on this device with the other keys. {key.trim() !== saved ? '' : saved ? 'Saved.' : 'None saved yet.'}</span>
      {key.trim() !== saved && (
        <button className="primary save-btn" onClick={() => void saveGeminiKey(key).then(() => (setSaved(key.trim()), flash(key.trim() ? 'Gemini key saved' : 'Gemini key removed')))}>
          Save key
        </button>
      )}
    </label>
  );
}
