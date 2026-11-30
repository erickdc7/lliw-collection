"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption = { value: string; label: string; disabled?: boolean };

/**
 * Selector con la lista dibujada por la web (la del <select> nativo la pinta cada navegador a su modo y
 * no se puede estilizar). Sigue el patrón de lista de WAI-ARIA: flechas, Inicio/Fin, Enter o Espacio
 * para elegir, Escape para cerrar y teclear una letra para saltar a la opción que empieza con ella.
 */
export function Select({
  id,
  value,
  options,
  onChange,
  placeholder = "Elige una opción",
  describedBy,
}: {
  /** El id va en el botón: el <Label htmlFor> de la página lo nombra. */
  id: string;
  value: string;
  options: SelectOption[];
  onChange: (v: string) => void;
  placeholder?: string;
  describedBy?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const selected = options.findIndex((o) => o.value === value);
  const current = selected >= 0 ? options[selected] : null;
  const enabled = (i: number) => i >= 0 && i < options.length && !options[i].disabled;

  const show = () => {
    const start = enabled(selected) ? selected : options.findIndex((o) => !o.disabled);
    setActive(Math.max(0, start));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  const choose = (i: number) => {
    if (!enabled(i)) return;
    onChange(options[i].value);
    close();
  };
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (enabled(i)) return i;
    return from;
  };

  // Al abrir, el foco pasa a la lista; la opción activa queda a la vista.
  useEffect(() => {
    if (open) list.current?.focus();
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  // Tocar fuera la cierra.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const onListKey = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((a) => step(a, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((a) => step(a, -1));
        break;
      case "Home":
        e.preventDefault();
        setActive(step(-1, 1));
        break;
      case "End":
        e.preventDefault();
        setActive(step(options.length, -1));
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(active);
        break;
      case "Escape":
        e.preventDefault();
        close();
        break;
      case "Tab":
        close(false);
        break;
      default:
        // Teclear letras salta a la opción que empieza así.
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const now = e.timeStamp;
          typed.current.text = now - typed.current.at < 700 ? typed.current.text + e.key.toLowerCase() : e.key.toLowerCase();
          typed.current.at = now;
          const hit = options.findIndex((o, i) => !o.disabled && i !== active && o.label.toLowerCase().startsWith(typed.current.text));
          const again = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typed.current.text));
          if (hit >= 0 || again >= 0) setActive(hit >= 0 ? hit : again);
        }
    }
  };

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={button}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-describedby={describedBy}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
            e.preventDefault();
            show();
          }
        }}
        className={`flex min-h-[46px] w-full items-center justify-between gap-3 rounded-[3px] border bg-card px-3.5 py-2.5 text-left transition-colors duration-150 ${
          open ? "border-wine" : "border-line-strong hover:border-ink"
        }`}
      >
        <span className={`min-w-0 [overflow-wrap:anywhere] ${current && !current.disabled ? "text-ink" : "text-mute"}`}>
          {current ? current.label : placeholder}
        </span>
        <ChevronDown
          aria-hidden
          size={18}
          className={`shrink-0 text-wine transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={id}
          aria-activedescendant={`${listId}-${active}`}
          onKeyDown={onListKey}
          className="absolute inset-x-0 top-[calc(100%+4px)] z-30 max-h-72 origin-top overflow-y-auto [scrollbar-width:thin] rounded-[3px] border border-line-strong bg-card py-1 shadow-[0_18px_40px_-18px_rgb(28_26_24/0.5)] transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none starting:-translate-y-1 starting:scale-y-[0.97] starting:opacity-0"
        >
          {options.map((o, i) => {
            const isSel = i === selected;
            return (
              <li
                key={`${o.value}-${i}`}
                id={`${listId}-${i}`}
                data-i={i}
                role="option"
                aria-selected={isSel}
                aria-disabled={o.disabled || undefined}
                onPointerMove={() => enabled(i) && active !== i && setActive(i)}
                onClick={() => choose(i)}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-[0.95rem] leading-snug ${
                  o.disabled
                    ? "cursor-not-allowed text-mute"
                    : `cursor-pointer ${i === active ? "bg-blush" : ""} ${isSel ? "font-medium text-wine" : "text-ink"}`
                }`}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{o.label}</span>
                {isSel && <Check aria-hidden size={16} className="shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
