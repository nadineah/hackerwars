'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PROTOCOL, type CollectionThemeResult } from '../../../theme-core/src';
import { detectExtension, lookAgain, fetchInstalled, sendToExtension, type Detection } from '@/lib/extension-client';

interface Props {
  collectionId: string;
  themes: { id: string; title: string; siteName: string; version: number | null }[];
  extensionIds: string[];
}

type Phase =
  | { t: 'detecting' }
  | { t: 'missing'; detection: Extract<Detection, { found: false }> }
  | { t: 'old' }
  | { t: 'ready'; extensionId: string; have: number }
  | { t: 'sent' }
  | { t: 'done'; results: CollectionThemeResult[] }
  | { t: 'declined' }
  | { t: 'failed'; message: string };

const FRIENDLY: Record<string, string> = {
  unavailable: 'This collection is no longer available.',
  busy: 'Another request is waiting for your confirmation. Answer it in the Web Whimsy dialog first.',
  network: 'The extension could not reach the library. Check your connection and try again.',
  timeout: 'The extension did not answer in time. Is it enabled?',
};

/** Applies every theme of a collection through the extension, which asks once, showing them all. */
export default function ApplyCollection(p: Props) {
  const [phase, setPhase] = useState<Phase>({ t: 'detecting' });
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const sending = useRef(false);
  /** The panel as it stood ready: what it goes back to when the extension's dialog is closed without applying. */
  const lastReady = useRef<Phase | null>(null);
  /** The extension is asking (its dialog is open): Apply is not pressed twice. */
  const [asking, setAsking] = useState(false);
  const stop = () => {
    if (poll.current) clearInterval(poll.current);
    poll.current = null;
    setAsking(false);
  };

  const check = useCallback(async (asked = false) => {
    setPhase({ t: 'detecting' });
    // (asked for by the person: see lookAgain)
    if (asked && !(await lookAgain())) return;
    const d = await detectExtension(p.extensionIds);
    if (!d.found) return setPhase({ t: 'missing', detection: d });
    if (!d.ping.capabilities.includes('install-collection')) return setPhase({ t: 'old' });
    const mine = new Map((await fetchInstalled(d.extensionId)).map((t) => [t.themeId, t]));
    const ready: Phase = { t: 'ready', extensionId: d.extensionId, have: p.themes.filter((t) => mine.get(t.id)?.enabled && mine.get(t.id)!.version >= (t.version ?? 0)).length };
    lastReady.current = ready;
    setPhase(ready);
    // (by what the lists hold, not by the lists themselves: the page hands over new ones each time it is drawn again)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.extensionIds.join(','), p.themes.map((t) => `${t.id}@${t.version}`).join(',')]);

  useEffect(() => {
    void check();
    return stop;
  }, [check]);

  async function apply(extensionId: string) {
    // (pressed twice in a hurry: one request, not a second that the extension turns away as "another is waiting")
    if (sending.current) return;
    sending.current = true;
    setTimeout(() => (sending.current = false), 1500);
    const r = await sendToExtension(extensionId, { type: 'whimsyweb:install-collection', protocol: PROTOCOL, collectionId: p.collectionId }, 30_000);
    if (!r.ok || !('requestId' in r)) return setPhase({ t: 'failed', message: (!r.ok && (FRIENDLY[r.code] ?? r.message)) || 'The extension did not accept the request.' });
    const requestId = r.requestId;
    setAsking(true); // (the panel stays as it is while the extension asks: its dialog is in front. Owner, 2026-12-29)
    const started = Date.now();
    stop();
    // (after stopping the old poll, which marks "not asking": Codex review 2026-12-29)
    setAsking(true);
    poll.current = setInterval(async () => {
      if (Date.now() - started > 6 * 60_000) {
        stop();
        return setPhase({ t: 'failed', message: 'No answer yet. If the Web Whimsy confirmation is still open, answer it, then try again.' });
      }
      const s = await sendToExtension(extensionId, { type: 'whimsyweb:status', protocol: PROTOCOL, requestId }, 3000);
      if (!s.ok || !('state' in s) || s.state === 'awaiting-confirmation') return; // (still deciding, or a passing hiccup)
      stop();
      // (cancelled in the extension's dialog: the panel is as it was before)
      if (s.state === 'declined') return lastReady.current ? setPhase(lastReady.current) : void check();
      if (s.themes?.length) return setPhase({ t: 'done', results: s.themes });
      setPhase({ t: 'failed', message: s.message || 'The extension could not apply the collection.' });
    }, 1000);
  }

  const n = p.themes.length;
  return (
    <div className="apply-box" aria-live="polite">
      <h2 style={{ fontSize: '1.1rem' }}>Apply the whole collection</h2>
      <p className="small muted">
        All {n} themes in one go. You choose which to apply.
      </p>

      {phase.t === 'detecting' && <p className="status-line muted">Looking for the extension<span className="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>}

      {phase.t === 'missing' && (
        <div className="stack">
          <div className="alert warn">{phase.detection.message}</div>
          <Link className="btn" href="/install">Install the extension</Link>
          <button className="btn secondary" type="button" onClick={() => void check(true)}>I installed it: check again</button>
        </div>
      )}

      {phase.t === 'old' && (
        <div className="stack">
          <div className="alert info">Your extension is from before collections. Update it to apply them all at once, or open a theme below and apply it by itself.</div>
          <Link className="btn secondary" href="/install">How to update</Link>
        </div>
      )}

      {phase.t === 'ready' && (
        <div className="stack">
          {phase.have > 0 && <div className="alert ok">{phase.have === n ? `All ${n} are installed and on.` : `${phase.have} of ${n} are already installed and on.`}</div>}
          <button className="btn shine" type="button" disabled={asking} onClick={() => void apply(phase.extensionId)}>
            {phase.have === n ? 'Apply again' : phase.have > 0 ? 'Apply the rest' : `Apply all ${n} themes`}
          </button>
        </div>
      )}

      {phase.t === 'sent' && (
        <div className="alert info status-line">
          <strong>Waiting for your confirmation.</strong> Web Whimsy is asking you on this page. Tick the themes you want and choose <em>Apply</em>. Nothing has changed yet.
        </div>
      )}

      {phase.t === 'done' && <Results results={phase.results} names={new Map(p.themes.map((t) => [t.id, t.siteName]))} again={() => void check()} />}

      {phase.t === 'declined' && (
        <div className="stack">
          <div className="alert info">You declined, so nothing changed.</div>
          <button className="btn secondary" type="button" onClick={() => void check()}>Try again</button>
        </div>
      )}

      {phase.t === 'failed' && (
        <div className="stack">
          <div className="alert error">{phase.message}</div>
          <button className="btn secondary" type="button" onClick={() => void check()}>Try again</button>
        </div>
      )}
    </div>
  );
}

const WORDS: Record<CollectionThemeResult['state'], string> = { applied: 'Applied', had: 'Already on', skipped: 'Left out', failed: 'Not applied' };

function Results({ results, names, again }: { results: CollectionThemeResult[]; names: Map<string, string>; again: () => void }) {
  const applied = results.filter((r) => r.state === 'applied').length;
  const failed = results.filter((r) => r.state === 'failed');
  // (the same reason for several themes is said once, under the list)
  const reasons = [...new Set(failed.map((r) => r.message).filter(Boolean))];
  return (
    <div className="stack">
      <div className={`alert ${applied ? 'ok' : 'info'}`}>
        <strong>{applied ? `${applied} ${applied === 1 ? 'theme' : 'themes'} applied.` : 'No theme was applied.'}</strong>
        {applied > 0 && ' Each is on for its own website.'}
      </div>
      <ul className="apply-results">
        {results.map((r) => (
          <li key={r.themeId} data-state={r.state}>
            {/* (the website first: a collection's themes often share their name, and differ by the website) */}
            <span className="what">{names.get(r.themeId) ?? r.hostname}</span>
            <span className="muted small">{r.title}</span>
            <span className={`badge ${r.state === 'applied' || r.state === 'had' ? 'ok' : r.state === 'failed' ? 'bad' : ''}`}>{WORDS[r.state]}</span>
          </li>
        ))}
      </ul>
      {reasons.map((m) => (
        <p key={m} className="small" style={{ margin: 0 }}>{m}</p>
      ))}
      <p className="small muted" style={{ margin: 0 }}>Undo any time: open the Web Whimsy panel on a website, and press “Turn off”.</p>
      <button className="btn secondary" type="button" onClick={again}>Done</button>
    </div>
  );
}
