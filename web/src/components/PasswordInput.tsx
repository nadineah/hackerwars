'use client';
import { useState } from 'react';

/** A password box with a button inside it that shows or hides what was typed. */
export default function PasswordInput({ id, value, onChange, newPassword, minLength }: { id: string; value: string; onChange: (v: string) => void; newPassword?: boolean; minLength?: number }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password-box">
      <input id={id} type={shown ? 'text' : 'password'} required minLength={minLength} autoComplete={newPassword ? 'new-password' : 'current-password'} value={value} onChange={(e) => onChange(e.target.value)} maxLength={200} />
      <button type="button" className="password-eye" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} aria-controls={id}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </div>
  );
}
