import Link from "next/link";
import type { ComponentProps, HTMLAttributes, ReactNode } from "react";

type Variant = "wine" | "line" | "ghost" | "light" | "onWine";

/* Botones como etiquetas cortadas: casi rectos, 48 px de alto, presión al tocar. */
const base =
  "press inline-flex min-h-12 items-center justify-center gap-2 rounded-[3px] px-5 py-2.5 text-[0.95rem] font-medium select-none disabled:pointer-events-none disabled:opacity-45";
const variants: Record<Variant, string> = {
  wine: "bg-wine text-on-wine hover:bg-wine-deep shadow-[0_8px_18px_-10px_rgb(87_9_26/0.7)]",
  line: "border border-ink text-ink hover:bg-ink hover:text-card",
  ghost: "text-wine hover:bg-blush",
  light: "bg-card text-ink hover:bg-white shadow-[0_8px_20px_-12px_rgb(0_0_0/0.5)]",
  onWine: "border border-on-wine/55 text-on-wine hover:bg-white/10",
};

export const btn = (v: Variant = "wine", extra = "") => `${base} ${variants[v]} ${extra}`;

export function Button({
  variant = "wine",
  className = "",
  ...p
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={btn(variant, className)} {...p} />;
}

export function ButtonLink({
  variant = "wine",
  className = "",
  ...p
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={btn(variant, className)} {...p} />;
}

/** Hoja blanca pegada sobre la cartulina del muestrario. */
export function Panel({ className = "", children, ...rest }: HTMLAttributes<HTMLDivElement> & { "data-reveal"?: boolean | string }) {
  return (
    <div
      className={`rounded-[4px] border border-line bg-card p-5 shadow-[0_1px_2px_rgb(28_26_24/0.08)] sm:p-6 ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Label({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
      {children}
    </label>
  );
}

/** Encabezado de cada hoja: título grande y una línea que dice qué se hace aquí. */
export function PageIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-6 border-b border-line pb-5 sm:mb-10 sm:pb-8">
      <h1 data-reveal="title" className="max-w-[18ch] text-[clamp(2.1rem,6vw,4.25rem)] text-ink">
        {title}
      </h1>
      {children && (
        <div data-reveal className="mt-3 max-w-[60ch] text-mute sm:mt-4 sm:text-[1.05rem]">
          {children}
        </div>
      )}
    </header>
  );
}
