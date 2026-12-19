/**
 * Settings → Page scripts → Built-in tools: the floating focus timer on every page, counting time per site (on this
 * device only), the timer's minutes and look, and today's time. A part of the Page scripts section, not one of its own. Everything is in this browser's storage (shared/focus.ts); nothing is
 * sent anywhere.
 */
import { useEffect, useState } from 'react';
import { cleanTimes, dayKey, DEFAULT_FOCUS, FOCUS_KEY, FOCUS_LOOKS, minutesText, normalizeFocus, siteName, TIME_KEY, topSites, type FocusSettings, type TimeStore } from '../shared/focus';

export function FocusTools({ flash }: { flash: (text: string) => void }) {
  const [s, setS] = useState<FocusSettings>(DEFAULT_FOCUS);
  const [times, setTimes] = useState<TimeStore>({});

  useEffect(() => {
    void chrome.storage.local.get([FOCUS_KEY, TIME_KEY]).then((r) => {
      setS(normalizeFocus(r[FOCUS_KEY]));
      setTimes(cleanTimes(r[TIME_KEY]));
    });
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      if (changes[FOCUS_KEY]) setS(normalizeFocus(changes[FOCUS_KEY].newValue));
      if (changes[TIME_KEY]) setTimes(cleanTimes(changes[TIME_KEY].newValue));
    };
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, []);

  const save = async (patch: Partial<FocusSettings>, note?: string) => {
    const next = normalizeFocus({ ...s, ...patch });
    setS(next);
    await chrome.storage.local.set({ [FOCUS_KEY]: next });
    if (note) flash(note);
  };
  const forget = async () => {
    if (!window.confirm('Forget all the time counted so far?')) return;
    await chrome.storage.local.remove(TIME_KEY);
    flash('Time history cleared');
  };
  const today = topSites(times, dayKey(Date.now()), 8);
  const most = today[0]?.[1] ?? 1;
  const minutes = (key: 'focus' | 'rest' | 'longRest' | 'rounds', label: string, max: number) => (
    <label className="focus-num">
      <span>{label}</span>
      <input type="number" min={1} max={max} value={s[key]} onChange={(e) => void save({ [key]: Number(e.target.value) })} />
    </label>
  );

  return (
    <details className="advanced page-tools">
      <summary>Built-in tools</summary>
      <p className="hint">Small tools that run on the page itself: a focus timer that follows you from site to site, and how long you spend on each site today.</p>
      <label className="check-row">
        <input type="checkbox" checked={s.widget} onChange={(e) => void save({ widget: e.target.checked }, e.target.checked ? 'Focus timer on' : 'Focus timer off')} />
        <span>Show the focus timer on every page</span>
      </label>
      <label className="check-row">
        <input type="checkbox" checked={s.track} onChange={(e) => void save({ track: e.target.checked }, e.target.checked ? 'Counting time per site' : 'Time counting off')} />
        <span>Count the time I spend on each site</span>
      </label>
      <p className="hint">Only the site's name and minutes are counted, only while you are looking at it, and only in this browser. Nothing is sent anywhere. Designs can show it too (ask for "time today").</p>
      <div className="focus-grid">
        {minutes('focus', 'Focus minutes', 180)}
        {minutes('rest', 'Rest minutes', 60)}
        {minutes('longRest', 'Long rest', 60)}
        {minutes('rounds', 'Rounds', 12)}
        <label className="focus-num">
          <span>Looks like</span>
          <select value={s.look} onChange={(e) => void save({ look: e.target.value as FocusSettings['look'] })}>
            {FOCUS_LOOKS.map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
        <label className="check-row focus-chime">
          <input type="checkbox" checked={s.chime} onChange={(e) => void save({ chime: e.target.checked })} />
          <span>Soft chime</span>
        </label>
      </div>
      {s.track && (
        <div className="focus-today">
          <h3>Today</h3>
          {today.length ? (
            <ol>
              {today.map(([host, secs]) => (
                <li key={host}>
                  <span className="focus-site">{siteName(host)}</span>
                  <span className="focus-bar" style={{ width: `${Math.max(4, (secs / most) * 100)}%` }} />
                  <span className="focus-mins">{minutesText(secs)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">Nothing counted yet today.</p>
          )}
          <div className="set-actions">
            <button onClick={() => void forget()}>Forget the time counted</button>
          </div>
        </div>
      )}
    </details>
  );
}
