'use client';
import { useState } from 'react';
import { PROTOCOL } from '../../../theme-core/src';
import { detectExtension, sendToExtension } from '@/lib/extension-client';

export default function ConnectExtension({ email, state, extensionIds }: { email: string; state: string; extensionIds: string[] }) {
  const [now, setNow] = useState<'ask' | 'busy' | 'done'>('ask');
  const [error, setError] = useState('');
  const connect = async () => {
    setNow('busy');
    setError('');
    const found = await detectExtension(extensionIds);
    const r = found.found ? await fetch('/api/extension-token', { method: 'POST' }).catch(() => null) : null;
    const token: unknown = r?.ok ? (await r.json()).token : null;
    const answer = found.found && typeof token === 'string' ? await sendToExtension(found.extensionId, { type: 'whimsyweb:sign-in', protocol: PROTOCOL, state, token }, 15_000) : null;
    if (answer?.ok) return setNow('done');
    setError(!found.found ? found.message : answer && 'message' in answer ? answer.message : 'We could not connect the extension. Please try again.');
    setNow('ask');
  };
  return (
    <div className="sign-in-page">
      <h1>{now === 'done' ? 'You’re all set' : 'Connect the extension'}</h1>
      <p className="muted">{now === 'done' ? 'The Web Whimsy extension is signed in. You can close this tab.' : 'Use this account in the Web Whimsy extension:'}</p>
      {now !== 'done' && (
        <div className="sign-in card-surface">
          {error && <div className="alert error" role="alert">{error}</div>}
          <p className="sign-in-who">{email}</p>
          <button className="btn block" type="button" onClick={() => void connect()} disabled={now === 'busy'}>{now === 'busy' ? 'Connecting…' : 'Continue'}</button>
        </div>
      )}
    </div>
  );
}
