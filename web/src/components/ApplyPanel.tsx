'use client';

import Link from 'next/link';
import Burst from './Burst';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PROTOCOL, versionAtLeast, type ErrorCode, type InstalledTheme } from '../../../theme-core/src';
import { detectExtension, lookAgain, fetchInstalled, sendToExtension, type Detection } from '@/lib/extension-client';

interface Props {
  themeId: string;
  versionId: string;
  version: number;
  slug: string;
  siteName: string;
  hostname: string;
  minExtensionVersion?: string;
  extensionIds: string[];
}

type Phase =
  | { t: 'detecting' }
  | { t: 'missing'; detection: Extract<Detection, { found: false }> }
  | { t: 'too-old'; have: string; need: string }
  | { t: 'ready'; extensionId: string; canPreview: boolean }
  | { t: 'sent'; extensionId: string; requestId: string }
  | { t: 'applied'; message?: string; activeOnOpenTab?: boolean; version: number }
  | { t: 'declined' }
  | { t: 'failed'; code?: ErrorCode | string; message: string };

const FRIENDLY: Record<string, string> = {
  unavailable: 'This theme is no longer available (it was unpublished or removed).',
  'invalid-theme': 'The extension rejected this theme because it did not pass its safety checks.',
  integrity: 'The theme failed an integrity check, so it was not installed.',
  'too-old': 'Your extension is too old for this theme. Please update it.',
  network: 'The extension could not download the theme. Check your connection and try again.',
  'unsupported-target': 'Your extension cannot use themes on this website. Try updating it.',
  busy: 'Another theme request is waiting for your confirmation. Answer it in the Web Whimsy dialog first.',
  declined: 'You declined the request, so nothing changed.',
  timeout: 'The extension did not answer in time. Is it enabled?',
};

export default function ApplyPanel(p: Props) {
  const [phase, setPhase] = useState<Phase>({ t: 'detecting' });
  const [installed, setInstalled] = useState<InstalledTheme | null>(null);
  const [preview, setPreview] = useState<{ busy?: boolean; open?: boolean; problem?: string }>({});
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const sending = useRef(false);
  /** The panel as it stood ready: what it goes back to when the extension's dialog is closed without applying. */
  const lastReady = useRef<Phase | null>(null);

  /** The extension is asking (its dialog is open): Apply is not pressed twice. */
  const [asking, setAsking] = useState(false);
  const stopPolling = () => {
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
    const need = p.minExtensionVersion;
    if (need && !versionAtLeast(d.ping.extensionVersion, need)) return setPhase({ t: 'too-old', have: d.ping.extensionVersion, need });
    const mine = (await fetchInstalled(d.extensionId)).find((t) => t.themeId === p.themeId) ?? null;
    setInstalled(mine);
    const ready: Phase = { t: 'ready', extensionId: d.extensionId, canPreview: d.ping.capabilities.includes('preview-theme') };
    lastReady.current = ready;
    setPhase(ready);
    // (the list of ids by what it holds: the page hands over a new list each time it is drawn again, after a like for
    // one, and the panel must not look for the extension all over again. Owner, 2026-12-29)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.extensionIds.join(','), p.minExtensionVersion, p.themeId]);

  useEffect(() => {
    void check();
    return stopPolling;
  }, [check]);

  async function tryOut(extensionId: string) {
    setPreview({ busy: true });
    const r = await sendToExtension(extensionId, { type: 'whimsyweb:preview', protocol: PROTOCOL, themeId: p.themeId, versionId: p.versionId }, 60_000);
    setPreview(r.ok ? { open: true } : { problem: FRIENDLY[r.code] ?? r.message });
  }

  async function apply(extensionId: string) {
    // (pressed twice in a hurry: one request, not a second that the extension turns away as "another is waiting")
    if (sending.current) return;
    sending.current = true;
    setTimeout(() => (sending.current = false), 1500);
    const r = await sendToExtension(extensionId, { type: 'whimsyweb:install', protocol: PROTOCOL, themeId: p.themeId, versionId: p.versionId }, 20_000);
    if (!r.ok || !('requestId' in r)) {
      const code = !r.ok ? r.code : 'failed';
      return setPhase({ t: 'failed', code, message: (!r.ok && FRIENDLY[code]) || (!r.ok ? r.message : 'The extension did not accept the request.') });
    }
    const requestId = r.requestId;
    setAsking(true); // (the panel stays as it is while the extension asks: its dialog is in front. Owner, 2026-12-29)
    const started = Date.now();
    stopPolling();
    // (after stopping the old poll, which marks "not asking": Codex review 2026-12-29)
    setAsking(true);
    poll.current = setInterval(async () => {
      if (Date.now() - started > 5 * 60_000) {
        stopPolling();
        return setPhase({ t: 'failed', code: 'timeout', message: 'No answer yet. If the Web Whimsy confirmation is still open, answer it, then try again.' });
      }
      const s = await sendToExtension(extensionId, { type: 'whimsyweb:status', protocol: PROTOCOL, requestId }, 3000);
      if (!s.ok || !('state' in s)) return; // transient: keep polling until the deadline
      if (s.state === 'awaiting-confirmation') return;
      stopPolling();
      if (s.state === 'applied') {
        setInstalled({ themeId: p.themeId, versionId: p.versionId, version: s.version ?? p.version, hostname: p.hostname, enabled: true, title: p.slug });
        return setPhase({ t: 'applied', message: s.message, activeOnOpenTab: s.activeOnOpenTab, version: s.version ?? p.version });
      }
      // (cancelled in the extension's dialog: the panel is as it was before, ready to preview or apply)
      if (s.state === 'declined') return lastReady.current ? setPhase(lastReady.current) : void check();
      setPhase({ t: 'failed', code: s.code, message: (s.code && FRIENDLY[s.code]) || s.message || 'The extension could not apply the theme.' });
    }, 1000);
  }

  const updateAvailable = installed && installed.version < p.version;

  return (
    <div className="apply-box" aria-live="polite">
      <h2 style={{ fontSize: '1.1rem' }}>Apply this theme</h2>
      <p className="small muted">Applies to <strong>{p.siteName}</strong> only, through the Web Whimsy extension.</p>

      {phase.t === 'detecting' && <p className="status-line muted">Looking for the extension…</p>}

      {phase.t === 'missing' && (
        <div className="stack">
          <div className="alert warn">{phase.detection.message}</div>
          <Link className="btn" href={`/install?theme=${encodeURIComponent(p.slug)}`}>Install the extension</Link>
          <button className="btn secondary" type="button" onClick={() => void check(true)}>I installed it: check again</button>
        </div>
      )}

      {phase.t === 'too-old' && (
        <div className="stack">
          <div className="alert warn">This theme needs extension version {phase.need} or newer. You have {phase.have}.</div>
          <Link className="btn secondary" href="/install">How to update</Link>
        </div>
      )}

      {phase.t === 'ready' && (
        <div className="stack">
          {installed && !updateAvailable && (
            <div className="alert ok">Version {installed.version} is installed{installed.enabled ? ' and on.' : ' but switched off in the extension.'}</div>
          )}
          {updateAvailable && <div className="alert info">You have version {installed!.version}. Version {p.version} is available.</div>}
          {phase.canPreview && (
              <Burst>
              <button className="btn secondary shine" type="button" disabled={preview.busy} onClick={() => void tryOut(phase.extensionId)}>
                {preview.busy ? 'Opening…' : `Preview on ${p.siteName}`}
              </button>
              </Burst>
          )}
          {preview.problem && <div className="alert error" role="alert">{preview.problem}</div>}
            <Burst>
            <button className="btn shine" type="button" disabled={asking} onClick={() => void apply(phase.extensionId)}>
              {updateAvailable ? `Update to version ${p.version}` : installed ? 'Apply again' : 'Apply theme'}
            </button>
            </Burst>
        </div>
      )}

      {phase.t === 'sent' && (
        <div className="alert info status-line">
          <strong>Waiting for your confirmation.</strong> Web Whimsy is asking you on this page (older versions of the extension open a small window instead). Review it and choose <em>Apply theme</em>. Nothing has changed yet.
        </div>
      )}

      {phase.t === 'applied' && (
        <div className="stack">
          <div className="alert ok"><strong>Applied.</strong> The extension confirmed version {phase.version} is installed and on for {p.siteName}.</div>
          {phase.activeOnOpenTab ? (
            <p className="small muted">It is already active on a {p.siteName} tab you have open.</p>
          ) : (
            <a className="btn secondary" href={`https://${p.hostname}/`} target="_blank" rel="noopener noreferrer">Open {p.siteName} to see it</a>
          )}
          <p className="small muted">Undo any time: open the Web Whimsy panel on {p.siteName}, and press “Turn off”.</p>
        </div>
      )}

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
