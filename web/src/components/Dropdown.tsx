'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

interface Props {
  /** Sent with the form, like a <select>'s name. */
  name: string;
  label: string;
  value: string;
  options: [value: string, text: string][];
  /** Shown highlighted (a filter that is on). */
  on?: boolean;
  /** Open the list towards the left (for the last control in a row). */
  alignEnd?: boolean;
  onPick?: (value: string) => void;
}

/**
 * A select whose open list matches the site (rounded, scrolling after nine options), which a native <select> cannot do.
 * Keyboard: arrows, Home/End, Enter/Space, Escape, and typing a letter jumps to the next option starting with it.
 */
export default function Dropdown({ name, label, value, options, on, alignEnd, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(value);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const id = useId();
  const selected = Math.max(0, options.findIndex(([v]) => v === current));

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => { setActive(selected); setOpen(true); };
  const close = () => { setOpen(false); button.current?.focus(); };
  const pick = (i: number) => {
    const v = options[i][0];
    setCurrent(v);
    close();
    if (v === current) return;
    if (hidden.current) hidden.current.value = v; // set before the form reads it
    onPick?.(v);
  };

  const onButtonKey = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
  };
  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const go = (i: number) => { e.preventDefault(); setActive(Math.min(last, Math.max(0, i))); };
    if (e.key === 'ArrowDown') go(active + 1);
    else if (e.key === 'ArrowUp') go(active - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(last);
    else if (e.key === 'PageDown') go(active + 8);
    else if (e.key === 'PageUp') go(active - 8);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      const k = e.key.toLowerCase();
      const order = [...options.keys()].map((n) => (active + 1 + n) % options.length);
      const hit = order.find((i) => options[i][1].toLowerCase().startsWith(k));
      if (hit !== undefined) go(hit);
    }
  };

  return (
    <div className={`dd${alignEnd ? ' end' : ''}`} ref={root}>
      <input type="hidden" name={name} defaultValue={value} ref={hidden} />
      <button ref={button} type="button" className="dd-button" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} aria-label={`${label}: ${options[selected]?.[1] ?? ''}`} data-on={on ? '' : undefined} onClick={() => (open ? setOpen(false) : show())} onKeyDown={onButtonKey}>
        <span className="dd-text">{options[selected]?.[1]}</span>
        <svg className="dd-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="dd-menu">
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} tabIndex={-1} aria-activedescendant={`${id}-${active}`} onKeyDown={onListKey}>
            {options.map(([v, text], i) => (
              <li key={v} id={`${id}-${i}`} data-i={i} role="option" aria-selected={i === selected} className={i === active ? 'active' : undefined} onPointerMove={() => i !== active && setActive(i)} onClick={() => pick(i)}>
                <span>{text}</span>
                {i === selected && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
