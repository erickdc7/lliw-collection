"use client";

import { useMemo } from "react";
import type { Measures } from "@/lib/data";
import { figureMarkup } from "@/lib/figure";
import { fullCatalog } from "@/lib/look";
import { useLliw, usePalette, type Outfit } from "@/lib/store";

type Props = {
  outfit: Outfit;
  measures: Measures;
  angle?: number;
  ease?: number;
  bare?: boolean;
  label: string;
  className?: string;
  /** Recorta el viewBox a la figura (miniaturas). */
  tight?: boolean;
};

export function Figure({ outfit, measures, angle, ease, bare, label, className = "", tight }: Props) {
  const palette = usePalette();
  const custom = useLliw((s) => s.customItems);
  const markup = useMemo(
    () =>
      figureMarkup({
        outfit,
        measures,
        palette,
        catalog: fullCatalog(custom),
        angle,
        ease,
        bare,
      }),
    [outfit, measures, palette, custom, angle, ease, bare],
  );
  return (
    <svg
      viewBox={tight ? "40 0 220 510" : "0 0 300 510"}
      role="img"
      aria-label={label}
      className={className}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
