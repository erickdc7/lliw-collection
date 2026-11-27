"use client";

import { MessageCircle } from "lucide-react";
import { Figure } from "@/components/Figure";
import { MannequinView } from "@/components/three/MannequinView";
import { LookSummary } from "@/components/LookSummary";
import { ButtonLink, Label, Panel, btn } from "@/components/ui";
import { EASE_OPTIONS, SIZES, type Measures } from "@/lib/data";
import { fullCatalog, lookLines, whatsappLink } from "@/lib/look";
import { useLliw } from "@/lib/store";
import { useState } from "react";

const VIEWS = [
  { a: 0, label: "Frente" },
  { a: 90, label: "Perfil" },
  { a: 180, label: "Espalda" },
  { a: 270, label: "Perfil" },
];

const FIELDS: { key: keyof Measures; label: string; min: number; max: number }[] = [
  { key: "H", label: "Estatura", min: 140, max: 195 },
  { key: "B", label: "Busto", min: 70, max: 130 },
  { key: "W", label: "Cintura", min: 55, max: 120 },
  { key: "C", label: "Cadera", min: 75, max: 140 },
];

const viewName = (a: number) =>
  a < 45 || a > 315 ? "Frente" : a < 135 ? "Perfil derecho" : a < 225 ? "Espalda" : "Perfil izquierdo";

export function Fitting() {
  const { measures: raw, setMeasures, ease, setEase, outfit, code, customItems } = useLliw();
  const [angle, setAngle] = useState(0);
  const [view, setView] = useState<"3d" | "fotos">("3d");
  // Lo que se escribe se guarda tal cual; la figura y la talla usan valores dentro de rango.
  const measures = Object.fromEntries(
    FIELDS.map((f) => [f.key, Math.min(f.max, Math.max(f.min, raw[f.key] || f.min))]),
  ) as Measures;

  const sizeIdx = Math.max(
    ...[measures.B, measures.W, measures.C].map((v, i) => {
      const j = SIZES.findIndex((z) => (z[i + 1] as number) >= v);
      return j < 0 ? SIZES.length - 1 : j;
    }),
  );
  const extra = [8, 6, 8].map((v) => Math.round(v * ease));
  const names = lookLines(outfit, fullCatalog(customItems)).map((l) => l.name).join(", ");
  const message = `Hola Lliw Collection, quiero cotizar: ${names}${code ? `. Código: ${code}` : ""}. Medidas: estatura ${measures.H}, busto ${measures.B}, cintura ${measures.W}, cadera ${measures.C} cm. Talla de referencia ${SIZES[sizeIdx][0]}.`;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <div className="relative">
          {view === "3d" ? (
            <MannequinView
              outfit={outfit}
              measures={measures}
              angle={angle}
              onAngle={setAngle}
              ease={ease}
              label={`Maniquí 3D con el look, vista ${viewName(angle).toLowerCase()}. Arrastra para girarlo.`}
              className="h-[min(68vh,560px)]"
            />
          ) : (
            <div className="rounded-3xl bg-blush/60">
              <Figure
                outfit={outfit}
                measures={measures}
                angle={angle}
                ease={ease}
                label={`Figura con el look, vista ${viewName(angle).toLowerCase()}`}
                className="mx-auto block h-[min(68vh,560px)] w-auto py-5"
              />
            </div>
          )}
          <p className="pointer-events-none absolute top-4 left-5 text-sm font-medium text-wine-deep" aria-live="polite">
            {viewName(angle)}
          </p>
          <div className="absolute top-3 right-3 flex rounded-full bg-card/90 p-1 text-sm shadow-sm backdrop-blur" role="group" aria-label="Vista">
            {(
              [
                ["3d", "3D"],
                ["fotos", "Con fotos"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded-full px-3 py-1 transition-colors ${view === v ? "bg-wine text-on-wine" : "hover:bg-blush"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        {view === "3d" && (
          <p className="mt-2 text-xs text-mute">
            Arrastra el maniquí para girarlo. Las prendas del taller se muestran con su corte y color aproximados; en
            «Con fotos» ves la prenda real.
          </p>
        )}
        <label htmlFor="ang" className="mt-5 mb-2 block text-sm font-medium">
          Girar la figura
        </label>
        <input
          id="ang"
          type="range"
          min={0}
          max={360}
          value={angle}
          onChange={(e) => setAngle(+e.target.value)}
          className="tape tape-range"
          aria-valuetext={viewName(angle)}
        />
        <div className="mt-3 grid grid-cols-4 gap-2">
          {VIEWS.map((v) => (
            <button
              key={v.a}
              type="button"
              onClick={() => setAngle(v.a)}
              aria-pressed={angle === v.a}
              className={`rounded-full border px-2 py-2 text-sm transition-colors ${
                angle === v.a ? "border-wine bg-wine text-on-wine" : "border-line hover:border-wine/50"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-5">
        <Panel>
          <h2 className="text-xl">Tus medidas</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <Label htmlFor={`m${f.key}`}>{f.label} (cm)</Label>
                <input
                  id={`m${f.key}`}
                  type="number"
                  inputMode="numeric"
                  min={f.min}
                  max={f.max}
                  value={raw[f.key] || ""}
                  onChange={(e) => setMeasures({ [f.key]: +e.target.value || 0 })}
                  onBlur={() => setMeasures({ [f.key]: measures[f.key] })}
                  className="field tabular"
                />
              </div>
            ))}
          </div>
          <fieldset className="mt-5">
            <legend className="mb-2 text-sm font-medium">Ajuste de la prenda</legend>
            <div className="inline-flex rounded-full border border-line p-1">
              {EASE_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={ease === o.value}
                  onClick={() => setEase(o.value)}
                  className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                    ease === o.value ? "bg-wine text-on-wine" : "hover:bg-blush"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </fieldset>
        </Panel>

        <Panel>
          <p className="text-mute">Talla de referencia</p>
          <p className="font-display text-5xl text-wine">{SIZES[sizeIdx][0]}</p>
          <table className="tabular mt-4 w-full text-[0.95rem]">
            <thead>
              <tr className="border-b border-line text-left text-sm text-mute">
                <th className="py-2 font-normal">Medida</th>
                <th className="py-2 font-normal">Cuerpo</th>
                <th className="py-2 font-normal">Prenda (holgura)</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Busto", measures.B, extra[0]],
                  ["Cintura", measures.W, extra[1]],
                  ["Cadera", measures.C, extra[2]],
                ] as const
              ).map(([n, v, e]) => (
                <tr key={n} className="border-b border-line last:border-0">
                  <td className="py-2">{n}</td>
                  <td className="py-2">{v} cm</td>
                  <td className="py-2">
                    {v + e} cm <span className="text-mute">(+{e})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel>
          <LookSummary />
        </Panel>

        <div className="flex flex-wrap gap-3">
          <a className={btn("wine")} href={whatsappLink(message)} target="_blank" rel="noopener">
            <MessageCircle aria-hidden size={18} /> Cotizar por WhatsApp
          </a>
          <ButtonLink href="/closet" variant="line">
            Cambiar prendas
          </ButtonLink>
        </div>
        <p className="text-sm text-mute">
          Visualización referencial. La talla definitiva se confirma en la prueba de calce; un segundo ajuste no tiene
          costo.
        </p>
      </div>
    </div>
  );
}
