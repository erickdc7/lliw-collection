"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Camera, MessageCircle, PersonStanding } from "lucide-react";
import { LookSummary } from "@/components/LookSummary";
import { MannequinView } from "@/components/three/MannequinView";
import { Panel, btn } from "@/components/ui";
import { EASE_OPTIONS, SILHOUETTES, SIZES, type SilhouetteKey } from "@/lib/data";
import { fullCatalog, lookLines, whatsappLink } from "@/lib/look";
import { useLliw, type Outfit } from "@/lib/store";
import { DEFAULT_SHAPE } from "@/lib/three/mannequin";
import { GarmentPicker } from "./GarmentPicker";
import { PhotoView } from "./PhotoView";

type View = "foto" | "3d";

/** Estatura del maniquí de referencia (cm): la de los modelos 3D de las siluetas. */
const MANNEQUIN_CM = 165;

const VIEWS = [
  { a: 0, label: "Frente" },
  { a: 90, label: "Perfil" },
  { a: 180, label: "Espalda" },
];

const viewName = (a: number) =>
  a < 45 || a > 315 ? "de frente" : a < 135 ? "de perfil" : a < 225 ? "de espalda" : "de perfil";

/**
 * Probador virtual: el look en tu foto (IA) o en el maniquí 3D de tu silueta, elegir prendas del
 * taller o diseñarlas a medida, y cotizar por WhatsApp.
 */
export function Probador() {
  const { outfit, silhouette, season, code, customItems } = useLliw();
  // /probador?vista=3d abre el maniquí y &prendas=medida la pestaña de diseños a medida (p. ej. desde Estilo
  // y cortes o el test de color, cuyo look es un diseño a medida).
  const params = useSearchParams();
  const [view, setView] = useState<View>(params.get("vista") === "3d" ? "3d" : "foto");
  const viewer = useRef<HTMLDivElement>(null);

  // En el celular el visor queda arriba de las prendas: mientras no se ve, un botón flotante lleva a él
  // (en vez de saltar solo a cada prenda elegida).
  // Al llegar al pie de página se esconde: si no, tapaba sus últimas líneas (© y la ley de datos).
  const [viewerHidden, setViewerHidden] = useState(false);
  const [footerShown, setFooterShown] = useState(false);
  useEffect(() => {
    const el = viewer.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setViewerHidden(!e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    const foot = document.querySelector("footer");
    const fo = new IntersectionObserver(([e]) => setFooterShown(e.isIntersecting));
    if (foot) fo.observe(foot);
    return () => {
      io.disconnect();
      fo.disconnect();
    };
  }, []);
  const showViewer = () => viewer.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  // En escritorio el visor queda fijo al bajar (mientras se eligen prendas) solo si cabe entero en la
  // pantalla, debajo del menú. Se mide de verdad: sin foto, la explicación es más alta que el visor con foto
  // y el botón «Subir mi foto» quedaba fuera de la pantalla hasta llegar al final de la página.
  const [fits, setFits] = useState(false);
  useEffect(() => {
    const el = viewer.current;
    if (!el) return;
    const check = () => setFits(el.offsetHeight <= window.innerHeight - 112);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    window.addEventListener("resize", check);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", check);
    };
  }, []);

  const names = lookLines(outfit, fullCatalog(customItems)).map((l) => l.name);
  const extras = [
    silhouette && `silueta ${SILHOUETTES[silhouette].name.toLowerCase()}`,
    season && `paleta ${season}`,
    code && `código ${code}`,
  ].filter(Boolean);
  const message = `Hola Lliw Collection, quiero cotizar este look: ${names.join(", ")}${extras.length ? ` (${extras.join(", ")})` : ""}.`;

  const tabs: [View, string, typeof Camera][] = [
    ["foto", "En tu foto", Camera],
    ["3d", "En maniquí 3D", PersonStanding],
  ];

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <div ref={viewer} data-reveal className={`scroll-mt-20 lg:self-start ${fits ? "lg:sticky lg:top-24" : ""}`}>
        <div role="tablist" aria-label="Cómo ver tu look" className="mb-3 grid grid-cols-2 rounded-[4px] border border-line bg-card p-1">
          {tabs.map(([v, label, Icon]) => (
            <button
              key={v}
              role="tab"
              type="button"
              id={`tab-${v}`}
              aria-selected={view === v}
              aria-controls="visor"
              onClick={() => setView(v)}
              className={`press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[3px] px-2 py-2 text-[0.95rem] sm:gap-2 sm:px-3 ${
                view === v ? "bg-wine text-on-wine" : "text-ink hover:bg-blush"
              }`}
            >
              <Icon aria-hidden size={18} strokeWidth={1.75} />
              {label}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="visor" aria-labelledby={`tab-${view}`}>
          {view === "foto" ? (
            // En escritorio, el alto que deja la pantalla menos las pestañas y los botones de abajo.
            <PhotoView
              outfit={outfit}
              onShow3D={() => setView("3d")}
              className="h-[min(64vh,560px)] lg:h-[clamp(320px,calc(100dvh-20rem),560px)]"
            />
          ) : (
            <MannequinPane outfit={outfit} />
          )}
        </div>
      </div>

      {viewerHidden && !footerShown && names.length > 0 && (
        <button
          type="button"
          onClick={showViewer}
          className="press fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-20 mx-auto flex min-h-12 max-w-sm items-center justify-center gap-2 rounded-[3px] bg-wine px-5 py-3 text-[0.95rem] font-medium text-on-wine shadow-[0_12px_28px_-10px_rgb(87_9_26/0.75)] lg:hidden"
        >
          {view === "foto" ? <Camera aria-hidden size={18} /> : <PersonStanding aria-hidden size={18} />}
          Ver mi look ({names.length} {names.length === 1 ? "prenda" : "prendas"})
        </button>
      )}

      <div data-reveal className="space-y-5">
        <GarmentPicker initialTab={params.get("prendas") === "medida" ? "medida" : "taller"} />

        <Panel>
          <LookSummary />
          <div className="mt-5 flex flex-wrap gap-3">
            {names.length > 0 ? (
              <a className={btn("wine")} href={whatsappLink(message)} target="_blank" rel="noopener">
                <MessageCircle aria-hidden size={18} /> Cotizar por WhatsApp
              </a>
            ) : (
              <p className="text-sm text-mute">Elige al menos una prenda para cotizar tu look.</p>
            )}
          </div>
          <p className="mt-3 text-sm text-mute">
            Te respondemos con el precio según tela. La talla y los largos se toman en el taller, y un segundo ajuste no
            tiene costo.
          </p>
        </Panel>

        <SizeGuide />
      </div>
    </div>
  );
}

/** Maniquí 3D de la silueta de la clienta, con vistas, silueta y holgura. */
function MannequinPane({ outfit }: { outfit: Outfit }) {
  const { silhouette, setSilhouette, ease, setEase } = useLliw();
  const [angle, setAngle] = useState(0);
  const shape: SilhouetteKey = silhouette ?? DEFAULT_SHAPE;
  const m = SILHOUETTES[shape].measures;

  return (
    <div>
      <MannequinView
        outfit={outfit}
        measures={{ H: MANNEQUIN_CM, ...m }}
        shape={shape}
        fitMeasures={false}
        angle={angle}
        onAngle={setAngle}
        ease={ease}
        label={`Maniquí 3D de silueta ${SILHOUETTES[shape].name.toLowerCase()} con tu look, visto ${viewName(angle)}. Arrastra para girarlo.`}
        // En escritorio, el alto que deja la pantalla menos las vistas, la silueta y el ajuste (todo visible).
        className="h-[min(60vh,520px)] lg:h-[clamp(260px,calc(100dvh-31rem),500px)]"
      />
      <p className="mt-2 text-xs text-mute">
        Arrastra para girarlo. Maniquí de referencia: 1,65 m de estatura, busto {m.B}, cintura {m.W} y cadera {m.C} cm.
      </p>

      <div className="mt-2 grid grid-cols-3 gap-2">
        {VIEWS.map((v) => (
          <button
            key={v.a}
            type="button"
            onClick={() => setAngle(v.a)}
            aria-pressed={angle === v.a}
            className={`press min-h-10 rounded-[3px] border px-2 py-1.5 text-sm ${
              angle === v.a ? "border-wine bg-wine text-on-wine" : "border-line hover:border-wine/50"
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      <fieldset className="mt-3">
        <legend className="mb-2 text-sm font-medium">Silueta del maniquí</legend>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(SILHOUETTES) as SilhouetteKey[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={shape === k}
              onClick={() => setSilhouette(k)}
              className={`press min-h-10 rounded-[3px] border px-3 py-1.5 text-sm ${
                shape === k ? "border-wine bg-blush text-wine-deep" : "border-line hover:border-wine/50"
              }`}
            >
              {SILHOUETTES[k].name}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-3">
        <legend className="mb-2 text-sm font-medium">Ajuste de la prenda</legend>
        <div className="inline-flex rounded-[4px] border border-line bg-card p-1">
          {EASE_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={ease === o.value}
              onClick={() => setEase(o.value)}
              className={`press min-h-10 rounded-[3px] px-4 py-1.5 text-sm ${ease === o.value ? "bg-wine text-on-wine" : "hover:bg-blush"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** Tabla de tallas de referencia (medidas del cuerpo). La prenda se hace a medida en el taller. */
function SizeGuide() {
  return (
    <details className="group rounded-2xl border border-line bg-card p-5 sm:p-6">
      <summary className="cursor-pointer list-none font-medium marker:hidden">
        Guía de tallas
        <span className="ml-2 text-sm font-normal text-mute group-open:hidden">Ver</span>
      </summary>
      <p className="mt-3 text-sm text-mute">
        Medidas del cuerpo en centímetros, hasta las que llega cada talla. Es solo una referencia: en el taller tomamos
        tus medidas y la prenda se confecciona a tu medida.
      </p>
      <table className="tabular mt-4 w-full text-[0.95rem]">
        <thead>
          <tr className="border-b border-line text-left text-sm text-mute">
            <th className="py-2 font-normal">Talla</th>
            <th className="py-2 font-normal">Busto</th>
            <th className="py-2 font-normal">Cintura</th>
            <th className="py-2 font-normal">Cadera</th>
          </tr>
        </thead>
        <tbody>
          {SIZES.map(([t, b, w, c]) => (
            <tr key={t} className="border-b border-line last:border-0">
              <td className="py-2 font-medium">{t}</td>
              <td className="py-2">{b}</td>
              <td className="py-2">{w}</td>
              <td className="py-2">{c}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
