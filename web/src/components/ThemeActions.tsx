'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { deleteThemeAction, publishAction, removePreviewAction, republishAction, unpublishAction, uploadPreviewAction, withdrawAction } from '@/app/actions';

const Msg = ({ s }: { s: { error?: string; ok?: string } | null }) => (
  <>
    {s?.error && (
      <div className="alert error" role="alert">
        {s.error}
      </div>
    )}
    {s?.ok && (
      <div className="alert ok" role="status">
        {s.ok}
      </div>
    )}
  </>
);

export function PreviewUpload({ themeId, siteName }: { themeId: string; siteName: string }) {
  const [state, action, pending] = useActionState(uploadPreviewAction, null);
  // a chosen file is not uploaded until Add screenshot is pressed: said plainly, or Submit seems stuck
  const [chosen, setChosen] = useState('');
  useEffect(() => {
    if (state?.ok) setChosen('');
  }, [state]);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="themeId" value={themeId} />
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field">
          <label htmlFor="role">Which screenshot</label>
          <select id="role" name="role" defaultValue="after">
            <option value="before">Before (without the theme)</option>
            <option value="after">After (with the theme)</option>
            <option value="extra">Extra</option>
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="image">Image</label>
          <input id="image" name="image" type="file" accept="image/png,image/jpeg,image/webp" required onChange={(e) => setChosen(e.target.files?.[0]?.name ?? '')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="alt">Describe the image (alt text)</label>
        <input id="alt" name="alt" maxLength={160} placeholder={`${siteName} with this theme`} />
      </div>
      <div className="alert warn">
        <strong>Everyone will see this picture.</strong>
      </div>
      <label className="check">
        <input type="checkbox" name="checked" required />
        <span>I checked: there is no personal information in this screenshot or the theme.</span>
      </label>
      <p className="hint">PNG, JPEG or WebP, up to 4 MB.</p>
      <Msg s={state} />
      {chosen && !pending && (
        <div className="alert info" role="status">
          {chosen} is not added yet: press <strong>Add screenshot</strong> to upload it.
        </div>
      )}
      <div>
        <button className={chosen ? 'btn' : 'btn secondary'} disabled={pending}>
          {pending ? 'Uploading…' : 'Add screenshot'}
        </button>
      </div>
    </form>
  );
}

export function RemovePreview({ themeId, previewId, label }: { themeId: string; previewId: string; label: string }) {
  return (
    <form action={removePreviewAction.bind(null, themeId, previewId)}>
      <button className="btn secondary small" type="submit" aria-label={`Remove ${label} screenshot`}>
        Remove
      </button>
    </form>
  );
}

/** "Submit for review": every public theme, and every change to one, is looked at by a person before it is published. */
export function PublishForm({ themeId, problems, isUpdate, termsAccepted }: { themeId: string; problems: string[]; isUpdate: boolean; termsAccepted: boolean }) {
  const [state, action, pending] = useActionState(publishAction, null);
  const [permission, setPermission] = useState(false);
  const [terms, setTerms] = useState(termsAccepted);
  // what is missing is said when Submit is pressed (a greyed-out button says nothing about why)
  const [tried, setTried] = useState(false);
  if (state?.ok) return <Msg s={state} />;
  const missing = [...problems, ...(permission ? [] : ['Tick “I made this theme and its screenshots, or have the right to share them.”']), ...(terms ? [] : ['Tick “I accept the terms and Community Guidelines.”'])];
  return (
    <form
      action={action}
      className="stack"
      noValidate
      onSubmit={(e) => {
        setTried(true);
        if (missing.length) e.preventDefault();
      }}
    >
      <input type="hidden" name="themeId" value={themeId} />
      <label className="check">
        <input type="checkbox" name="permission" required checked={permission} onChange={(e) => setPermission(e.target.checked)} />
        <span>I made this theme and its screenshots, or have the right to share them.</span>
      </label>
      {!termsAccepted && (
        <label className="check">
          <input type="checkbox" name="terms" required checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>
            I accept the <Link href="/terms#publishing">terms</Link> and <Link href="/community-guidelines">Community Guidelines</Link>.
          </span>
        </label>
      )}
      <p className="hint">
        {isUpdate
          ? 'We review every update before it goes live. Until then, the current version stays as it is.'
          : 'We review every theme before it goes live. It stays private until it’s approved.'}
      </p>
      <Msg s={state} />
      {tried && missing.length > 0 && (
        <div className="alert error problems" role="alert">
          <strong>It could not be submitted yet:</strong>
          <ul>
            {missing.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <button className="btn" disabled={pending}>
          {pending ? 'Submitting…' : isUpdate ? 'Submit update for review' : 'Submit for review'}
        </button>
      </div>
    </form>
  );
}

/** Takes back a submission that is still waiting (its content is not changed: a new one can be sent after editing). */
export function WithdrawForm({ submissionId }: { submissionId: string }) {
  return (
    <form action={withdrawAction}>
      <input type="hidden" name="submissionId" value={submissionId} />
      <button className="btn secondary small" type="submit">Withdraw submission</button>
    </form>
  );
}

export function VisibilityButtons({ themeId, status, byModerator }: { themeId: string; status: string; byModerator: boolean }) {
  if (status === 'published')
    return (
      <form action={unpublishAction.bind(null, themeId)}>
        <button className="btn secondary small" type="submit">
          Unpublish
        </button>
      </form>
    );
  if (status === 'unpublished' && !byModerator)
    return (
      <form action={republishAction.bind(null, themeId)}>
        <button className="btn secondary small" type="submit">
          Republish
        </button>
      </form>
    );
  return null;
}

export function DeleteThemeForm({ themeId }: { themeId: string }) {
  const [state, action, pending] = useActionState(deleteThemeAction, null);
  return (
    <details>
      <summary>Delete this theme</summary>
      <form action={action} className="stack" style={{ marginTop: 12 }}>
        <input type="hidden" name="themeId" value={themeId} />
        <p>This permanently removes the theme, all versions and screenshots. People who already installed it keep their copy in their own browsers.</p>
        <div className="field">
          <label htmlFor="del">Type “delete” to confirm</label>
          <input id="del" name="confirm" autoComplete="off" required />
        </div>
        <Msg s={state} />
        <div>
          <button className="btn danger" disabled={pending}>
            Delete theme permanently
          </button>
        </div>
      </form>
    </details>
  );
}
