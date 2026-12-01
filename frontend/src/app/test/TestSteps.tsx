import { Check } from "lucide-react";

const STEPS = ["Foto", "Preguntas", "Colores", "Tu paleta"];

/** Pasos del test; en el celular solo se lee el nombre del paso actual. */
export function Steps({ current, labels = STEPS }: { current: number; labels?: string[] }) {
  return (
    <ol aria-label="Pasos del test" data-reveal-items className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm sm:gap-x-3">
      {labels.map((s, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <li key={s} aria-current={on ? "step" : undefined} className="flex items-center gap-2 sm:gap-3">
            {i > 0 && <span aria-hidden className={`h-px w-4 sm:w-8 ${done || on ? "bg-wine/50" : "bg-line"}`} />}
            <span
              className={`tabular flex size-7 shrink-0 items-center justify-center rounded-[2px] text-[0.8rem] ${
                done
                  ? "bg-wine text-on-wine"
                  : on
                    ? "border-2 border-wine font-medium text-wine"
                    : "border border-line text-mute"
              }`}
            >
              {done ? <Check aria-hidden size={14} /> : i + 1}
            </span>
            <span className={`${on ? "font-medium text-ink" : "sr-only text-mute sm:not-sr-only"}`}>
              {s}
              {done && <span className="sr-only"> (listo)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
