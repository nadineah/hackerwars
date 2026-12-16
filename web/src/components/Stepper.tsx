import Link from 'next/link';

/** Numbered steps across the top of a page; a step with an address can be gone back (or on) to. */
export function Stepper({ steps, current }: { steps: { label: string; href?: string; done?: boolean }[]; current: number }) {
  return (
    <nav aria-label="Steps">
      <ol className="stepper">
        {steps.map((s, i) => {
          const state = i === current ? 'current' : s.done ? 'done' : '';
          const inner = (
            <>
              <span className="stepper-num" aria-hidden="true">{s.done && i !== current ? '✓' : i + 1}</span>
              <span>{s.label}</span>
            </>
          );
          return (
            <li key={s.label} className={state} aria-current={i === current ? 'step' : undefined}>
              {s.href && i !== current ? <Link href={s.href}>{inner}</Link> : <span className="stepper-here">{inner}</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
