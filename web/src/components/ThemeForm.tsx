'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import { createDraftAction, saveThemeAction } from '@/app/actions';
import { detectExtension, sendToExtension, isExtError } from '@/lib/extension-client';
import { EMPTY_VALUES, scopeToForm, type ThemeFormValues } from '@/lib/theme-form';
import { KINDS, SUGGESTED_TAGS, tagsIn, toggleTag } from '@/lib/tags';
import { LIMITS, PROTOCOL, siteName, themeTarget, type Appearance } from '../../../theme-core/src';

interface Props {
  /** Present when editing an existing theme. */
  themeId?: string;
  initial?: Partial<ThemeFormValues>;
  /** A draft the extension prepared; fetched from the extension, never from the URL. */
  importDraftId?: string;
  /** Whose import it is: what is kept in the tab across a reload is kept for that account only. */
  importFor?: string;
  extensionIds?: string[];
  lockHostname?: boolean;
  /** The next step, offered once everything is saved. */
  next?: { href: string; label: string };
}

export default function ThemeForm({ themeId, initial, importDraftId, importFor = '', extensionIds = [], lockHostname, next }: Props) {
  const [v, setV] = useState<ThemeFormValues>({ ...EMPTY_VALUES, ...initial });
  const [state, action, pending] = useActionState(themeId ? saveThemeAction : createDraftAction, null);
  // what was last saved, so the next step waits until nothing would be lost
  const [savedV, setSavedV] = useState(v);
  const lastSent = useRef(v);
  useEffect(() => {
    if (state?.ok || state?.error?.startsWith('Saved')) setSavedV(lastSent.current);
  }, [state]);
  const unsaved = JSON.stringify(v) !== JSON.stringify(savedV);
  const [importMsg, setImportMsg] = useState<{ kind: 'info' | 'warn' | 'error'; text: string; items?: string[]; again?: boolean } | null>(importDraftId ? { kind: 'info', text: 'Fetching your theme from the extension…' } : null);
  const imported = useRef(false);
  // an import kept in this tab (for this account), so a reload neither loses it nor the changes made since
  const keepKey = `ww-import:${importFor}:${importDraftId}`;
  const keeping = useRef<NonNullable<typeof importMsg> | null>(null);
  // (the render that restores a kept import still has the empty form: it is not written over the kept copy)
  const restored = useRef(false);
  const set = <K extends keyof ThemeFormValues>(k: K, val: ThemeFormValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const bad = (f: string) => state?.field === f;
  const picked = tagsIn(v.tags);
  const full = picked.length >= LIMITS.tags;

  // Extension -> website draft transfer: the website asks the extension for the draft by its one-time id.
  useEffect(() => {
    if (!importDraftId || imported.current) return;
    imported.current = true;
    // a draft link works once: what it brought is kept in this tab, so a reload does not lose it
    const KEEP = keepKey;
    try {
      const kept = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null') as { v: Partial<ThemeFormValues>; msg: NonNullable<typeof importMsg> } | null;
      if (kept?.v) {
        setV((x) => ({ ...x, ...kept.v }));
        setImportMsg(kept.msg);
        keeping.current = kept.msg;
        restored.current = true;
        return;
      }
    } catch {
      /* nothing kept */
    }
    (async () => {
      const found = await detectExtension(extensionIds);
      if (!found.found) {
        setImportMsg({ kind: 'error', text: `${found.message} Make sure the extension is loaded from the latest build (reload it at chrome://extensions), and that you opened this site at ${location.origin}, then press Share again.` });
        return;
      }
      const r = await sendToExtension(found.extensionId, { type: 'whimsyweb:get-draft', protocol: PROTOCOL, draftId: importDraftId });
      if (r.ok && 'draft' in r) {
        const d = r.draft;
        const target = themeTarget(d.hostname);
        // its pictures are checked and kept by the website, and named in the CSS by what it answers
        let css = d.css;
        for (const [i, p] of (d.pictures ?? []).entries()) {
          setImportMsg({ kind: 'info', text: `Checking picture ${i + 1} of ${d.pictures!.length}…` });
          const up = await fetch('/api/pictures', { method: 'POST', body: await (await fetch(p.data)).blob() }).catch(() => null);
          const answer = (await up?.json().catch(() => null)) as { hash?: string; error?: string } | null | undefined;
          if (!answer?.hash) {
            setImportMsg({ kind: 'error', text: answer?.error ?? 'A picture in this theme could not be uploaded. Press Share in the extension again.' });
            return;
          }
          css = css.split(p.token).join(`ww-pic:${answer.hash}`);
        }
        const got: Partial<ThemeFormValues> = { title: d.title.slice(0, LIMITS.titleChars), hostname: 'hostname' in target ? target.hostname : '', css, script: d.script && typeof d.script.code === 'string' && d.script.code.trim() ? JSON.stringify({ code: d.script.code, about: String(d.script.about ?? ''), ...(d.script.siteCode === true ? { siteCode: true } : {}) }) : '', ...(d.appearance ? { appearance: d.appearance } : {}), ...scopeToForm(d.pathScope) };
        setV((x) => ({ ...x, ...got }));
        const left = (Array.isArray(d.left) ? d.left : []).filter((x): x is string => typeof x === 'string').slice(0, 10).map((x) => x.slice(0, 200));
        const msg: NonNullable<typeof importMsg> =
          'problem' in target
            ? { kind: 'error', text: `Imported your design, but it was made on “${d.hostname}”. ${target.problem}` }
            : left.length
              ? { kind: 'warn', text: `Imported your design, but ${left.length === 1 ? 'one picture' : `${left.length} pictures`} could not be included and will be blank:`, items: left }
              : { kind: 'info', text: 'Imported from your extension. Review the details before saving: nothing has been published.' };
        setImportMsg(msg);
        keeping.current = msg;
        try {
          sessionStorage.setItem(KEEP, JSON.stringify({ v: got, msg }));
        } catch {
          /* (a reload then asks for it again) */
        }
        return;
      }
      setImportMsg({ kind: 'error', again: true, text: isExtError(r) && r.code === 'not-found' ? 'That share link has expired or was already used.' : `The extension answered but could not hand over your design (${'message' in r ? r.message : 'unknown problem'}). Press Share again.` });
    })();
  }, [importDraftId, extensionIds]);

  // (once saved, the new theme's page clears what was kept: ClearImports; a save that failed keeps it here)
  // what was typed since is kept too
  useEffect(() => {
    if (!importDraftId || !keeping.current) return;
    if (restored.current) return void (restored.current = false);
    try {
      sessionStorage.setItem(keepKey, JSON.stringify({ v, msg: keeping.current }));
    } catch {
      /* nothing kept */
    }
  }, [v, importDraftId, keepKey]);

  async function readFile(f: File | undefined) {
    if (!f) return;
    if (f.size > LIMITS.cssBytes * 2) return setImportMsg({ kind: 'error', text: `That file is larger than ${Math.round((LIMITS.cssBytes * 2) / 1000)} KB.` });
    set('css', await f.text());
    setImportMsg({ kind: 'info', text: `Loaded ${f.name}. It is validated when you save.` });
  }

  return (
    <form action={action} onSubmit={() => (lastSent.current = v)} data-unsaved={unsaved || pending ? 'true' : undefined} className="stack" style={{ gap: 22 }}>
      {themeId && <input type="hidden" name="themeId" value={themeId} />}
      {importDraftId && <input type="hidden" name="importedFrom" value={importDraftId} />}
      {importMsg && (
        <div className={`alert ${importMsg.kind}`} role="status">
          {importMsg.text}
          {importMsg.items && (
            <ul>
              {importMsg.items.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          )}
          {importMsg.again && (
            <>
              {' '}
              <a href="/publish">Pick your design again</a>.
            </>
          )}
        </div>
      )}

      <fieldset className="card-surface stack">
        <legend>1 · Name and website</legend>
        <div className="field">
          <label htmlFor="title">Theme name</label>
          <input id="title" name="title" required maxLength={LIMITS.titleChars} value={v.title} onChange={(e) => set('title', e.target.value)} aria-invalid={bad('title')} />
        </div>
        <div className="field">
          <label htmlFor="hostname">Target website</label>
          {lockHostname ? (
            <>
              <input type="hidden" name="hostname" value={v.hostname} />
              <input id="hostname" value={siteName(v.hostname)} disabled />
              <p className="hint">The website of a theme cannot be changed. Create a new theme for another site.</p>
            </>
          ) : (
            <input id="hostname" name="hostname" required value={v.hostname} onChange={(e) => set('hostname', e.target.value)} placeholder="www.example.com" autoCapitalize="none" spellCheck={false} aria-invalid={bad('hostname')} />
          )}
          <p className="hint">Any public website. Themes leave sign-in, payment and account-security pages alone.</p>
        </div>
      </fieldset>

      <fieldset className="card-surface stack">
        <legend>2 · Which pages</legend>
        <div className="field">
          <label htmlFor="scopeMode">Applies to</label>
          <select id="scopeMode" name="scopeMode" value={v.scopeMode} onChange={(e) => set('scopeMode', e.target.value as ThemeFormValues['scopeMode'])}>
            <option value="all">The whole website</option>
            <option value="prefix">These paths and everything below them</option>
            <option value="exact">Only these exact pages</option>
          </select>
        </div>
        {v.scopeMode !== 'all' && (
          <div className="field">
            <label htmlFor="scopePaths">Paths (one per line)</label>
            <textarea id="scopePaths" name="scopePaths" value={v.scopePaths} onChange={(e) => set('scopePaths', e.target.value)} placeholder={'/wiki\n/w/index.php'} style={{ minHeight: 90 }} aria-invalid={bad('scope')} />
            <p className="hint">Start each with “/”. Up to {LIMITS.pathScopePaths}. “/wiki” also covers “/wiki/Cat” but not “/wikipedia”.</p>
          </div>
        )}
      </fieldset>

      <fieldset className="card-surface stack">
        <legend>3 · Details</legend>
        <div className="field">
          <label htmlFor="description">Description</label>
          <textarea id="description" name="description" value={v.description} onChange={(e) => set('description', e.target.value)} maxLength={LIMITS.descriptionChars} style={{ minHeight: 90 }} />
        </div>
        <fieldset className="field kinds">
          <legend>What is it for? <span className="muted">(optional)</span></legend>
          {KINDS.map((k) => (
            <label key={k.tag} className="check">
              <input type="checkbox" checked={picked.includes(k.tag)} onChange={() => set('tags', toggleTag(v.tags, k.tag))} disabled={full && !picked.includes(k.tag)} />
              <span><strong>{k.label}</strong> <span className="muted">· {k.hint}</span></span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor="tags">Tags</label>
          <input id="tags" name="tags" value={v.tags} onChange={(e) => set('tags', e.target.value)} placeholder="cozy, serif, minimal" aria-describedby="tags-hint" />
          <p className="hint" id="tags-hint">
            Comma separated, or pick below. Up to {LIMITS.tags} tags ({Math.min(picked.length, LIMITS.tags)} used).
            {picked.length > LIMITS.tags && <strong> Only the first {LIMITS.tags} are kept: {picked.slice(LIMITS.tags).join(', ')} will be left out.</strong>}
            {picked.some((t) => t.length > LIMITS.tagChars) && <strong> A tag can be up to {LIMITS.tagChars} characters.</strong>}
          </p>
          <div className="tag-picks">
            {SUGGESTED_TAGS.map((g) => (
              <div key={g.group} className="tag-group" role="group" aria-label={`${g.group} tags`}>
                <span className="tag-group-name">{g.group}</span>
                {g.tags.map((t) => (
                  <button key={t} type="button" className="badge tag-pick" aria-pressed={picked.includes(t)} disabled={full && !picked.includes(t)} onClick={() => set('tags', toggleTag(v.tags, t))}>{t}</button>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="appearance">Appearance</label>
          <select id="appearance" name="appearance" value={v.appearance} onChange={(e) => set('appearance', e.target.value as Appearance)}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="mixed">Light and dark</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="compatNotes">Notes for the moderator <span className="muted small">(optional, not shown on the theme page)</span></label>
          <textarea id="compatNotes" name="compatNotes" value={v.compatNotes} onChange={(e) => set('compatNotes', e.target.value)} maxLength={400} style={{ minHeight: 70 }} placeholder="Which pages you tried it on, and anything that does not look right yet." />
        </div>
      </fieldset>

      <fieldset className="card-surface stack">
        <legend>4 · Your design</legend>
        {v.css ? (
          <div className="alert ok" role="status">
            Your design is attached. It gets a safety check when you save.
          </div>
        ) : (
          <div className="alert warn" role="alert">
            No design attached yet. Open the Web Whimsy extension on the website you restyled and press <strong>Share</strong> next to your design.
          </div>
        )}
        <input type="hidden" name="css" value={v.css} />
        <input type="hidden" name="script" value={v.script} />
        {v.script && <ScriptNotice script={v.script} onRemove={() => set('script', '')} />}
        {themeId && (
          <details>
            <summary>Advanced: edit the design code</summary>
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="css-adv">Design code (CSS)</label>
              <textarea id="css-adv" value={v.css} onChange={(e) => set('css', e.target.value)} spellCheck={false} style={{ minHeight: 220, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.85rem' }} aria-invalid={bad('css')} />
              <p className="hint">For people who know CSS. Up to {LIMITS.cssBytes / 1000} KB; no imports, remote images, fonts or scripts.</p>
            </div>
          </details>
        )}
        <div className="field">
          <label htmlFor="changeNotes">{themeId ? 'What changed in this version' : 'Notes for the first version (optional)'}</label>
          <input id="changeNotes" name="changeNotes" value={v.changeNotes} onChange={(e) => set('changeNotes', e.target.value)} maxLength={LIMITS.changeNotesChars} />
        </div>
      </fieldset>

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
      <div className="row">
        <button className="btn" disabled={pending || !v.css}>
          {pending ? 'Saving…' : themeId ? 'Save changes' : 'Save draft and continue'}
        </button>
        {!themeId && <span className="hint">Next you add screenshots and submit it for review. Nothing is public until it is approved.</span>}
        {next &&
          (unsaved || pending ? (
            <>
              <button type="button" className="btn secondary" disabled>
                {next.label} →
              </button>
              <span className="hint">Save your changes first.</span>
            </>
          ) : (
            <Link className="btn secondary" href={next.href}>
              {next.label} →
            </Link>
          ))}
      </div>
    </form>
  );
}

/**
 * Said on a theme that has JavaScript: what will happen to it, the script itself to read, and a way to share the theme
 * without it. Nothing of the script is published before the checks and an administrator's approval of this exact text.
 */
function ScriptNotice({ script, onRemove }: { script: string; onRemove: () => void }) {
  let s: { code?: string; about?: string; siteCode?: boolean } = {};
  try {
    s = JSON.parse(script);
  } catch {
    /* shown as having no text */
  }
  return (
    <div className="alert info" role="note">
      <p>
        <strong>This theme has JavaScript (Interactive Effects).</strong> Themes with a script get an extra security review, and are published only after an administrator has approved this exact script. People who
        install it are shown the script and decide for themselves whether it runs; the look installs either way.
      </p>
      {s.about && <p>What it says it does: {s.about}</p>}
      {s.siteCode && <p>It asks to run inside the website&rsquo;s own code.</p>}
      <details>
        <summary>Read the script</summary>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 320, overflow: 'auto', fontSize: 12 }}>{s.code ?? ''}</pre>
      </details>
      <p>
        <button type="button" className="btn" onClick={onRemove}>
          Share without the script
        </button>
      </p>
    </div>
  );
}
