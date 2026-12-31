'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { saveCollectionAction } from '@/app/collections/actions';

export interface Choice {
  id: string;
  title: string;
  siteName: string;
  previewMediaId: string | null;
  /** Other people can see it now. */
  isPublic: boolean;
}

interface Props {
  id?: string;
  title?: string;
  description?: string;
  /** The themes in it, in order. */
  chosen?: string[];
  /** Every theme of theirs that can be in a collection. */
  choices: Choice[];
  limits: { themes: number; titleChars: number; descriptionChars: number };
  cancelHref: string;
}

/** A collection's name, a few words about it, and which of the maker's themes are in it, in the order they are shown. */
export default function CollectionForm(p: Props) {
  const [state, action, pending] = useActionState(saveCollectionAction, null);
  const [chosen, setChosen] = useState<string[]>(p.chosen ?? []);
  const byId = new Map(p.choices.map((c) => [c.id, c]));
  const inIt = chosen.flatMap((id) => byId.get(id) ?? []);
  const rest = p.choices.filter((c) => !chosen.includes(c.id));
  const full = chosen.length >= p.limits.themes;

  const move = (id: string, by: number) =>
    setChosen((now) => {
      const i = now.indexOf(id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= now.length) return now;
      const next = [...now];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const row = (c: Choice, index: number | null) => (
    <li key={c.id} className="pick-row" data-in={index !== null ? '' : undefined}>
      <span className="pick-thumb">
        {c.previewMediaId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/media/${c.previewMediaId}`} alt="" loading="lazy" />
        )}
      </span>
      <span className="pick-words">
        <strong>{c.title}</strong>
        <span className="muted small">
          {c.siteName}
          {!c.isPublic && ' · not public now, so not shown in the collection'}
        </span>
      </span>
      {index !== null ? (
        <span className="row" style={{ gap: 6 }}>
          <button type="button" className="btn secondary small icon" disabled={index === 0} onClick={() => move(c.id, -1)} aria-label={`Move ${c.title} up`}>↑</button>
          <button type="button" className="btn secondary small icon" disabled={index === inIt.length - 1} onClick={() => move(c.id, 1)} aria-label={`Move ${c.title} down`}>↓</button>
          <button type="button" className="btn secondary small" onClick={() => setChosen((now) => now.filter((x) => x !== c.id))}>Remove</button>
        </span>
      ) : (
        <button type="button" className="btn secondary small" disabled={full} onClick={() => setChosen((now) => [...now, c.id])}>Add</button>
      )}
    </li>
  );

  return (
    <form action={action} className="stack" style={{ maxWidth: 720 }}>
      {p.id && <input type="hidden" name="id" value={p.id} />}
      {chosen.map((id) => (
        <input key={id} type="hidden" name="themeIds" value={id} />
      ))}
      <div className="field">
        <label htmlFor="title">Name</label>
        <input id="title" name="title" required minLength={3} maxLength={p.limits.titleChars} defaultValue={p.title ?? ''} placeholder="Moonlit Nights" />
      </div>
      <div className="field">
        <label htmlFor="description">A few words about it <span className="muted">(optional)</span></label>
        <textarea id="description" name="description" rows={2} maxLength={p.limits.descriptionChars} defaultValue={p.description ?? ''} placeholder="One look for the websites you use most." />
        <p className="hint">The name and description are public. Use plain text without links.</p>
      </div>

      <section aria-labelledby="in-it">
        <h2 id="in-it" style={{ fontSize: '1.1rem' }}>In this collection <span className="muted small">· {inIt.length}</span></h2>
        {inIt.length === 0 ? (
          <p className="muted">Nothing yet. Add themes from the list below.</p>
        ) : (
          <ul className="pick-list">{inIt.map((c, i) => row(c, i))}</ul>
        )}
        <p className="hint">The first theme’s picture is the collection’s cover.</p>
      </section>

      <section aria-labelledby="to-add">
        <h2 id="to-add" style={{ fontSize: '1.1rem' }}>Your published themes</h2>
        {p.choices.length === 0 ? (
          <div className="empty">
            <p>You have no published themes yet. A collection bundles themes you have already shared.</p>
            <Link className="btn secondary" href="/publish">Share a theme</Link>
          </div>
        ) : rest.length === 0 ? (
          <p className="muted">You’ve added all your published themes.</p>
        ) : (
          <ul className="pick-list">{rest.map((c) => row(c, null))}</ul>
        )}
        {full && <p className="hint">A collection holds up to {p.limits.themes} themes.</p>}
      </section>

      {state?.error && (
        <div className="alert error" role="alert">
          {state.error}
        </div>
      )}
      <div className="row">
        {/* (a new one: greyed out until two themes are in it, with why; a button that is off shows no tooltip of its own everywhere, so the words are on what holds it. One that exists can always be saved: Codex review 2026-12-28) */}
        <span title={!p.id && chosen.length < 2 ? 'A collection needs at least two themes. Add another theme first.' : undefined}>
          <button className="btn" disabled={pending || (!p.id && chosen.length < 2)}>
            {pending ? 'Checking and saving…' : p.id ? 'Save collection' : 'Create collection'}
          </button>
        </span>
        <Link className="btn secondary" href={p.cancelHref}>Cancel</Link>
      </div>
    </form>
  );
}
