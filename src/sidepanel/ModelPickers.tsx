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
 * A choice of a few steps (how hard the AI thinks: Low, Medium, High), in the look of the chat's Intensity choice.
 * A radio group: arrow keys move between the steps.
 */
export function Stepper<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="level-seg stepper" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          className={o === value ? 'on' : ''}
          disabled={disabled}
          onClick={() => o !== value && onChange(o)}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const next = options[(options.indexOf(value) + step + options.length) % options.length];
            onChange(next);
            ((e.currentTarget.parentElement?.children[options.indexOf(next)] as HTMLElement | undefined) ?? null)?.focus();
          }}
          tabIndex={o === value ? 0 : -1}
        >
          {o[0].toUpperCase() + o.slice(1)}
        </button>
      ))}
    </div>
  );
}

/** A model's own name, for a line that says which ones are in use. */
export const modelName = (id: string, options: ModelChoice[]): string => options.find((m) => m.id === id)?.name ?? id;
