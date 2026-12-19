import { choiceLabel, type ModelChoice } from '../shared/types';

/**
 * Choosing a model from one of the lists (shared/types.ts): the same control in Settings (the chat's designer and
 * illustrator) and in Edit Mode's AI box (its own two). A saved model that is no longer in the list stays choosable.
 */
export function ModelSelect({ label, value, options, onChange, hint, disabled }: { label: string; value: string; options: ModelChoice[]; onChange: (id: string) => void; hint?: string; disabled?: boolean }) {
  return (
    <label className="model-select">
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

/** A model's own name, for a line that says which ones are in use. */
export const modelName = (id: string, options: ModelChoice[]): string => options.find((m) => m.id === id)?.name ?? id;
