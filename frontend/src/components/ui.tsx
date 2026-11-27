import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "wine" | "line" | "ghost" | "light" | "onWine";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[0.95rem] font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 select-none";
const variants: Record<Variant, string> = {
  wine: "bg-wine text-on-wine hover:bg-wine-deep shadow-[0_6px_16px_-8px_#52081999]",
  line: "border border-wine/35 text-wine hover:border-wine hover:bg-blush",
  ghost: "text-wine hover:bg-blush",
  light: "bg-on-wine text-wine-deep hover:bg-white shadow-[0_8px_20px_-10px_#00000080]",
  onWine: "border border-on-wine/40 text-on-wine hover:border-on-wine hover:bg-white/10",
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

export function Panel({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-2xl border border-line bg-card p-5 sm:p-6 ${className}`}>{children}</div>
  );
}

export function Label({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
      {children}
    </label>
  );
}

export function PageIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-8 max-w-[62ch] sm:mb-10">
      <h1 className="text-[clamp(2.1rem,5vw,3.4rem)] text-ink">{title}</h1>
      {children && <div className="mt-3 text-[1.05rem] text-mute">{children}</div>}
    </header>
  );
}
