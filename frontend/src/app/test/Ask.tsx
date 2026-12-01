"use client";

import { Select } from "@/components/Select";
import { Label } from "@/components/ui";

/** Una pregunta de opción única con su etiqueta visible. */
export function Ask<T extends string>({
  id,
  label,
  hint,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  /** Una ayuda corta bajo el campo. */
  hint?: string;
  value: T | "";
  options: readonly { id: T; name: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Select
        id={id}
        value={value}
        options={options.map((o) => ({ value: o.id, label: o.name }))}
        onChange={(v) => onChange(v as T)}
        describedBy={hint ? `${id}-hint` : undefined}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-mute">
          {hint}
        </p>
      )}
    </div>
  );
}
