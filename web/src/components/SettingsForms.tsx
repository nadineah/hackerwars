'use client';

import { useActionState, useState } from 'react';
import { tooBig } from '@/lib/upload-limits';
import { confirmEmailChangeAction, removeAvatarAction, requestEmailChangeAction, updateProfileAction, uploadAvatarAction } from '@/app/actions';

function Msg({ state }: { state: { error?: string; ok?: string } | null }) {
  return (
    <>
      {state?.error && (
        <div className="alert error" role="alert">
          {state.error}
        </div>
      )}
      {state?.ok && (
        <div className="alert ok" role="status">
          {state.ok}
        </div>
      )}
    </>
  );
}

export function ProfileForm({ username, displayName, bio }: { username: string; displayName: string; bio: string }) {
  const [state, action, pending] = useActionState(updateProfileAction, null);
  return (
    <form action={action} className="stack">
      <div className="field">
        <label htmlFor="displayName">Name (not shown publicly)</label>
        <input id="displayName" name="displayName" defaultValue={displayName} required maxLength={40} aria-invalid={state?.field === 'displayName'} />
      </div>
      <div className="field">
        <label htmlFor="username">Public username</label>
        <input id="username" name="username" defaultValue={username} required maxLength={24} pattern="[A-Za-z0-9_\-]{3,24}" aria-describedby="username-hint" aria-invalid={state?.field === 'username'} />
        <p className="hint" id="username-hint">
          Shown on your themes and your profile. 3 to 24 letters, numbers, dashes or underscores.
        </p>
      </div>
      <div className="field">
        <label htmlFor="bio">Short bio</label>
        <textarea id="bio" name="bio" defaultValue={bio} maxLength={280} style={{ minHeight: 90 }} />
      </div>
      <Msg state={state} />
      <div>
        <button className="btn" disabled={pending}>
          {pending ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </form>
  );
}

export function AvatarForm({ hasAvatar }: { hasAvatar: boolean }) {
  const [state, action, pending] = useActionState(uploadAvatarAction, null);
  const [big, setBig] = useState('');
  return (
    <div className="stack">
      <form action={action} className="stack">
        <div className="field">
          <label htmlFor="avatar">Avatar image</label>
          <input id="avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp" required onChange={(e) => { const f = e.target.files?.[0]; setBig(f ? tooBig(f) : ''); if (f && tooBig(f)) e.target.value = ''; }} />
          <p className="hint">PNG, JPEG or WebP, up to 4 MB. We check every picture automatically before anyone can see it.</p>
        </div>
        {big ? <Msg state={{ error: big }} /> : <Msg state={state} />}
        <div className="row">
          <button className="btn secondary" disabled={pending}>
            {pending ? 'Uploading…' : 'Upload avatar'}
          </button>
        </div>
      </form>
      {hasAvatar && (
        <form action={removeAvatarAction}>
          <button className="btn secondary small" type="submit">
            Remove avatar
          </button>
        </form>
      )}
    </div>
  );
}

/** A new email address: a link goes to it, and only opening that link makes the change. */
export function EmailForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState(requestEmailChangeAction, null);
  // (kept after an answer: a typo can be corrected rather than typed again)
  const [typed, setTyped] = useState('');
  return (
    <form action={action} className="stack">
      <p className="small muted" style={{ margin: 0 }}>
        You sign in with <strong>{current}</strong>. It is never shown publicly.
      </p>
      <div className="field">
        <label htmlFor="new-email">New email address</label>
        <input id="new-email" name="email" type="email" required autoComplete="email" value={typed} onChange={(e) => setTyped(e.target.value)} aria-invalid={state?.field === 'email'} />
      </div>
      <Msg state={state} />
      <div>
        <button className="btn secondary" disabled={pending}>
          {pending ? 'Sending…' : 'Send a confirmation link'}
        </button>
      </div>
    </form>
  );
}

/** On the page the link opens: the change is only made by pressing this. */
export function ConfirmEmailForm({ secret, email }: { secret: string; email: string }) {
  const [state, action, pending] = useActionState(confirmEmailChangeAction, null);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="k" value={secret} />
      <p style={{ margin: 0 }}>
        Use <strong>{email}</strong> for your Web Whimsy account? You then sign in again, with that address.
      </p>
      <Msg state={state} />
      <div>
        <button className="btn" disabled={pending}>
          {pending ? 'Changing…' : 'Change my email address'}
        </button>
      </div>
    </form>
  );
}
