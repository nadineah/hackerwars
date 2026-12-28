import { choiceLabel, type ModelChoice } from '../shared/types';

/**
 * Choosing a model from one of the lists (shared/types.ts): the same control in Settings (the chat's designer and
 * illustrator) and in Edit Mode's AI box (its own two). A saved model that is no longer in the list stays choosable.
 */
export function ModelSelect({ label, value, options, onChange, hint, disabled, title }: { label: string; value: string; options: ModelChoice[]; onChange: (id: string) => void; hint?: string; disabled?: boolean; /** What this model does, shown when the menu is pointed at. */ title?: string }) {
  return (
    <label className="model-select" title={title}>
      {label}
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {!options.some((m) => m.id === value) && <option value={value}>{value}</option>}
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {choiceLabel(m)}
          </option>
        ))}
      </select>
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/** The two model menus beside a message box (the chat's in Advanced, Edit Mode's): their names and what each one does. */
export const DESIGNER_MENU = { label: 'Designer', title: 'The AI that designs. It reads the page and writes the look (colours, type, layout, motion) and the changes you ask for. A stronger model gives richer results and may use more credits.' };
export const ILLUSTRATOR_MENU = { label: 'Image Illustrator', title: 'The AI that draws. Every drawn picture (backgrounds, decorations, icons) is made and changed by it. Painted artwork is separate: that is Allow Artwork.' };

/**
 * A choice of a few steps in order (how hard the AI thinks: Low, Medium, High): the step it is at, with a button
 * down and a button up (the owner, 2026-12-28: "like a stepper with three options instead of 3 buttons"). Arrow keys
 * step too; it stops at each end.
 */
export function Stepper<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void; disabled?: boolean }) {
  const at = Math.max(0, options.indexOf(value));
  const name = (o: T) => o[0].toUpperCase() + o.slice(1);
  const step = (by: 1 | -1) => {
    const to = options[at + by];
    if (to !== undefined && !disabled) onChange(to);
  };
  return (
    <div
      className="stepper"
      role="spinbutton"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={options.length}
      aria-valuenow={at + 1}
      aria-valuetext={name(options[at])}
      aria-disabled={disabled || undefined}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        step(by);
      }}
    >
      <button type="button" tabIndex={-1} aria-label={`${label}: lower`} title="Lower" disabled={disabled || at === 0} onClick={() => step(-1)}>
        −
      </button>
      <span className="stepper-value">{name(options[at])}</span>
      <button type="button" tabIndex={-1} aria-label={`${label}: higher`} title="Higher" disabled={disabled || at === options.length - 1} onClick={() => step(1)}>
        +
      </button>
    </div>
  );
}

/** A model's own name, for a line that says which ones are in use. */
export const modelName = (id: string, options: ModelChoice[]): string => options.find((m) => m.id === id)?.name ?? id;
