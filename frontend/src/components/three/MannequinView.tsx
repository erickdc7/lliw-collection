"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { Measures, SilhouetteKey } from "@/lib/data";
import { fullCatalog } from "@/lib/look";
import { useLliw, usePalette, type Outfit } from "@/lib/store";
import { FINISH_COLOR, type Finish } from "./Mannequin3D";

const Mannequin3D = dynamic(() => import("./Mannequin3D"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-mute" aria-busy>
      Preparando el maniquí…
    </div>
  ),
});

/** Maniquí 3D con selector de acabado. */
export function MannequinView({
  outfit,
  measures,
  angle,
  onAngle,
  ease,
  shape,
  fitMeasures,
  idle,
  background,
  controls = true,
  className = "",
  label,
}: {
  outfit: Outfit;
  measures: Measures;
  angle: number;
  onAngle?: (a: number) => void;
  ease?: number;
  /** Silueta a representar; por defecto la que eligió la clienta en Estilo. */
  shape?: SilhouetteKey | null;
  /** false: la silueta con su forma tal cual, sin ajustar a medidas. */
  fitMeasures?: boolean;
  idle?: boolean;
  background?: string;
  /** Mostrar el selector de acabado del maniquí. */
  controls?: boolean;
  className?: string;
  label: string;
}) {
  const palette = usePalette();
  const custom = useLliw((s) => s.customItems);
  // Mismo arreglo mientras no cambien las prendas del taller (si no, el 3D rearma la ropa en cada redibujado).
  const catalog = useMemo(() => fullCatalog(custom), [custom]);
  const skin = useLliw((s) => s.skin);
  const savedShape = useLliw((s) => s.silhouette);
  const [finish, setFinish] = useState<Finish>("blanco");
  const color = finish === "piel" ? (skin?.hex ?? "#D9A98A") : FINISH_COLOR[finish];
  const options: [Finish, string, string][] = [
    ["blanco", "Blanco", FINISH_COLOR.blanco],
    ["piel", skin ? "Tu tono de piel" : "Tono piel", skin?.hex ?? "#D9A98A"],
    ["negro", "Negro", FINISH_COLOR.negro],
  ];
  return (
    <div className={`relative overflow-hidden rounded-3xl bg-blush ${className}`}>
      <Mannequin3D
        outfit={outfit}
        measures={measures}
        palette={palette}
        catalog={catalog}
        angle={angle}
        onAngle={onAngle}
        ease={ease}
        finishColor={color}
        shape={shape === undefined ? savedShape : shape}
        fitMeasures={fitMeasures}
        idle={idle}
        background={background}
        label={label}
        className="h-full w-full"
      />
      {controls && (
      <div className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-[3px] bg-card/90 p-1.5 shadow-sm backdrop-blur" role="group" aria-label="Color del maniquí">
        <span aria-hidden className="pr-0.5 pl-1.5 text-xs text-mute">
          Maniquí
        </span>
        {options.map(([f, name, hex]) => (
          <button
            key={f}
            type="button"
            title={name}
            aria-label={`Maniquí ${name.toLowerCase()}`}
            aria-pressed={finish === f}
            onClick={() => setFinish(f)}
            className={`size-7 rounded-[2px] border border-black/15 transition-transform hover:-translate-y-0.5 ${
              finish === f ? "ring-2 ring-wine ring-offset-1 ring-offset-card" : ""
            }`}
            style={{ background: hex }}
          />
        ))}
      </div>
      )}
    </div>
  );
}
