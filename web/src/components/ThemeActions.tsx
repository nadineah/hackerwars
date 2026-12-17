'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ConfirmButton from './ConfirmButton';
import { tooBig } from '@/lib/upload-limits';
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

/** A screenshot is uploaded, and checked automatically, as soon as it is chosen: describe it first, then choose the file. */
export function PreviewUpload({ themeId, siteName, has = [] }: { themeId: string; siteName: string; has?: string[] }) {
  // the next one it is likely to be: After first, then Before, then more (a second After would replace the first)
  const next = !has.includes('after') ? 'after' : !has.includes('before') ? 'before' : 'extra';
  const [state, action, pending] = useActionState(uploadPreviewAction, null);
  const [chosen, setChosen] = useState('');
  const [big, setBig] = useState('');
  return (
    <form action={action} className="stack">
      <input type="hidden" name="themeId" value={themeId} />
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field">
          <label htmlFor="role">Which screenshot</label>
          <select id="role" name="role" defaultValue={next} key={next}>
            <option value="before">Before (without the theme)</option>
            <option value="after">After (with the theme)</option>
            <option value="extra">More (shown behind the After picture)</option>
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="alt">Describe it (alt text)</label>
          <input id="alt" name="alt" maxLength={160} placeholder={`${siteName} with this theme`} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="image">Add a screenshot</label>
        <input
          id="image"
          name="image"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={pending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBig(tooBig(file));
            if (tooBig(file)) return void (e.target.value = '');
            setChosen(file.name);
            e.target.form?.requestSubmit();
          }}
        />
        <p className="hint">PNG, JPEG or WebP, up to 4 MB. It is added and checked as soon as you choose it. Everyone will see it once the theme is published.</p>
      </div>
      {pending ? (
        <div className="alert info" role="status">
          Adding {chosen || 'your screenshot'} and checking it…
        </div>
      ) : big ? (
        <div className="alert error" role="alert">
          {big}
        </div>
      ) : (
        <Msg s={state} />
      )}
    </form>
  );
}

/** Under the screenshots, but sent with Submit for review (form="publish-form"): said when the theme goes to people, not per picture. */
export function NothingPrivateCheck() {
  return (
    <label className="check">
      <input type="checkbox" name="private" form="publish-form" />
      <span>I checked: there is no personal information in these screenshots or the theme.</span>
    </label>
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
  // what is missing is said when Submit is pressed (a greyed-out button says nothing about why), and kept up to date after
  const [missing, setMissing] = useState<string[] | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  const whatsMissing = (f: HTMLFormElement): string[] => {
    const d = new FormData(f); // (with the box under the screenshots, which belongs to this form)
    return [
      ...problems,
      ...(d.get('private') === 'on' ? [] : ['Tick “I checked: there is no personal information…” under the screenshots.']),
      ...(d.get('permission') === 'on' ? [] : ['Tick “I made this theme and its screenshots, or have the right to share them.”']),
      ...(d.get('terms') === 'on' ? [] : ['Tick “I accept the terms and Community Guidelines.”']),
    ];
  };
  useEffect(() => {
    if (missing === null) return;
    const again = () => ref.current && setMissing(whatsMissing(ref.current));
    document.addEventListener('change', again);
    return () => document.removeEventListener('change', again);
  });
  return (
    <form
      id="publish-form"
      ref={ref}
      action={action}
      className="stack"
      noValidate
      onSubmit={(e) => {
        const m = whatsMissing(e.currentTarget);
        setMissing(m);
        if (m.length) e.preventDefault();
      }}
    >
      <input type="hidden" name="themeId" value={themeId} />
      <label className="check">
        <input type="checkbox" name="permission" />
        <span>I made this theme and its screenshots, or have the right to share them.</span>
      </label>
      {/* (asked on every submission, also when accepted before) */}
      <label className="check">
        <input type="checkbox" name="terms" />
        <span>
          I accept the <Link href="/terms#publishing">terms</Link> and <Link href="/community-guidelines">Community Guidelines</Link>.
        </span>
      </label>
      <p className="hint">
        {isUpdate
          ? 'We review every update before it goes live. Until then, the current version stays as it is.'
          : 'We review every theme before it goes live. It stays private until it’s approved.'}
      </p>
      <Msg s={state} />
      {missing && missing.length > 0 && (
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
  return <WithdrawButton submissionId={submissionId} small={false} />;
}

export const WithdrawButton = ({ submissionId, small = true }: { submissionId: string; small?: boolean }) => (
  <ConfirmButton
    label="Withdraw submission"
    title="Withdraw this submission?"
    body="It will not be reviewed, and nothing is published. To send it again, save it once more (with any changes) and submit the new version."
    confirmLabel="Withdraw"
    action={withdrawAction}
    fields={{ submissionId }}
    small={small}
  />
);

/** "Delete draft" or "Delete theme": everything about it goes, after an are-you-sure. */
export const DeleteThemeButton = ({ themeId, draft }: { themeId: string; draft: boolean }) => (
  <ConfirmButton
    label={draft ? 'Delete draft' : 'Delete theme'}
    title={draft ? 'Delete this draft?' : 'Delete this theme?'}
    body={draft ? 'The draft and its screenshots are removed for good. The design in your extension is not touched.' : 'The theme, all its versions and screenshots are removed for good. People who already applied it keep their copy in their own browsers.'}
    confirmLabel={draft ? 'Delete draft' : 'Delete theme'}
    action={deleteThemeAction.bind(null, null)}
    fields={{ themeId, confirm: 'delete' }}
    danger
  />
);

/** Unpublish (hidden, kept: it can come back) or Republish, each after an are-you-sure that says how it differs from deleting. */
export function VisibilityButtons({ themeId, status, byModerator }: { themeId: string; status: string; byModerator: boolean }) {
  if (status === 'published')
    return (
      <ConfirmButton
        key="unpublish"
        label="Unpublish"
        title="Take it out of the public library?"
        body="Nobody new can find or apply it, and people who already applied it keep their copy. Unlike deleting, the theme stays here: you can republish this same version later without another review."
        confirmLabel="Unpublish"
        action={unpublishAction.bind(null, themeId)}
        fields={{ themeId }}
      />
    );
  if (status === 'unpublished' && !byModerator)
    return (
      <ConfirmButton
        key="publish"
        label="Publish"
        title="Put it back in the public library?"
        body="The version that was approved before becomes public again, as it was. No new review is needed."
        confirmLabel="Publish"
        action={republishAction.bind(null, themeId)}
        fields={{ themeId }}
      />
    );
  return null;
}

