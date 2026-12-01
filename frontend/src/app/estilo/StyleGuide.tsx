"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { MannequinView } from "@/components/three/MannequinView";
import { Button } from "@/components/ui";
import { HEIGHTS, SILHOUETTES, type HeightKey, type SilhouetteKey } from "@/lib/data";
import { designLook, fullCatalog, nameParts, PROBADOR_3D_MEDIDA, wear } from "@/lib/look";
import { rankCatalog } from "@/lib/recommend";
import { useLliw } from "@/lib/store";
import { MeasureFigure } from "./MeasureFigure";

const KEYS = Object.keys(SILHOUETTES) as SilhouetteKey[];

/** Estatura del maniquí de referencia (cm): la de los modelos 3D de las siluetas. */
const MANNEQUIN_CM = 165;

export function StyleGuide() {
  const router = useRouter();
  const { silhouette, season, customItems, setSilhouette, setOutfit } = useLliw();
  const sil = silhouette ? SILHOUETTES[silhouette] : null;
  const [angle, setAngle] = useState(0);
  /** La silueta salió de las preguntas (no la eligió ella): se le dice que puede cambiarla. */
  const [fromQuiz, setFromQuiz] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  const catalog = useMemo(() => fullCatalog(customItems), [customItems]);

  const look = designLook(silhouette);

  // Prendas del taller cuyo corte favorece a la silueta; primero las que van con su paleta.
  const fits = useMemo(() => {
    if (!silhouette) return [];
    return rankCatalog(catalog, season, silhouette)
      .filter((r) => r.item.fits?.includes(silhouette) && (!r.item.cj || r.item.type === "bz"))
      .slice(0, 4)
      .map((r) => ({ item: r.item, palette: r.reasons.some((x) => x.startsWith("color de tu paleta")) }));
  }, [catalog, season, silhouette]);

  const choose = (k: SilhouetteKey, quiz = false) => {
    setSilhouette(k);
    setFromQuiz(quiz);
    // En el celular el resultado queda debajo de las tarjetas: llevarla hasta él.
    requestAnimationFrame(() => {
      const el = resultRef.current;
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6)
        el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const toProbador = () => {
    setOutfit(() => look);
    router.push(PROBADOR_3D_MEDIDA);
  };

  const tryOn = (id: string) => {
    const it = catalog.find((c) => c.id === id);
    if (!it) return;
    setOutfit((o) => wear(o, it, catalog));
    router.push("/probador");
  };

  return (
    <div>
      {/* Jerarquía: la tarea (elegir la silueta) manda; las preguntas son la ayuda que va justo debajo. */}
      <h2 data-reveal="title" className="text-[clamp(1.9rem,3.6vw,2.6rem)]">
        Elige tu silueta
      </h2>
      <SilhouetteQuiz onResult={(k) => choose(k, true)} />

      <fieldset>
        <legend className="sr-only">Tu silueta</legend>
        <div data-reveal-items className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {KEYS.map((k) => {
            const on = silhouette === k;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => choose(k)}
                className={`flex flex-col items-center rounded-2xl border px-2 pt-3 pb-3 text-sm transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] ${
                  on ? "border-wine bg-blush text-wine-deep" : "border-line bg-card hover:border-line-strong"
                }`}
              >
                <span className="relative flex h-40 w-full items-center justify-center overflow-hidden sm:h-52">
                  {/* Maniquí de cada silueta (modelo 3D renderizado en Blender, todos a la misma escala) */}
                  <Image
                    src={`/siluetas/${k}.webp`}
                    alt=""
                    width={330}
                    height={800}
                    priority
                    className="h-40 w-auto max-w-full object-contain sm:h-52"
                  />
                </span>
                <span className="mt-2 text-center leading-tight">{SILHOUETTES[k].name}</span>
                <span className={`mt-0.5 text-center text-xs leading-tight ${on ? "text-wine-deep/80" : "text-mute"}`}>
                  {SILHOUETTES[k].hint}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {sil && silhouette && (
        <section
          ref={resultRef}
          data-reveal
          className="mt-10 grid grid-cols-1 scroll-mt-24 gap-8 rounded-3xl border border-line bg-card p-6 sm:p-10 md:grid-cols-[minmax(0,340px)_1fr]"
        >
          {/* El maniquí acompaña la lectura de la columna de al lado (más larga) si cabe en la pantalla; si no,
              quedaba un hueco vacío debajo de él. */}
          <div className="md:self-start md:[@media(min-height:640px)]:sticky md:[@media(min-height:640px)]:top-24">
            <MannequinView
              outfit={look}
              measures={{ H: MANNEQUIN_CM, ...sil.measures }}
              angle={angle}
              onAngle={setAngle}
              shape={silhouette}
              fitMeasures={false}
              label={`Maniquí 3D con el look recomendado para silueta ${sil.name}. Arrastra para girarlo.`}
              className="h-[460px]"
            />
            <p className="mt-2 text-center text-xs text-mute">Arrastra para girarlo</p>
          </div>
          <div className="@container">
            <h2 className="text-3xl">Silueta {sil.name.toLowerCase()}</h2>
            <p className="mt-2 text-mute">{sil.desc}</p>
            {fromQuiz && (
              <p className="mt-2 text-sm text-mute">Según tus respuestas. Si no te identificas, elige otra silueta.</p>
            )}
            <MeasureFigure silhouette={silhouette} className="mt-6" />
            <dl className="mt-6 space-y-4">
              <div>
                <dt className="font-medium">Blazer</dt>
                <dd className="text-mute">{sil.blazer}</dd>
              </div>
              <div>
                <dt className="font-medium">Pantalón</dt>
                <dd className="text-mute">{sil.pants}</dd>
              </div>
              <div>
                <dt className="font-medium">Evita</dt>
                <dd className="text-mute">{sil.avoid}</dd>
              </div>
            </dl>
            <p className="mt-5 text-sm text-mute">
              {season ? (
                <>El look del maniquí usa colores de tu paleta {season}.</>
              ) : (
                <>
                  Haz el{" "}
                  <Link href="/test" className="text-wine underline">
                    test de colorimetría
                  </Link>{" "}
                  para ver el look con tus colores.
                </>
              )}
            </p>
            <Button className="mt-4" onClick={toProbador}>
              Ver este look en el probador
            </Button>

            {fits.length > 0 && (
              <div className="mt-8 border-t border-line pt-6">
                <h3 className="text-xl">Del taller, te quedan bien</h3>
                <p className="mt-1 text-sm text-mute">Prendas que ya confeccionamos. Toca una para probártela.</p>
                {/* Columnas según el ancho de esta columna, no de la pantalla: en una tablet eran 4 tarjetas de
                    ~65 px y los nombres se partían en cuatro líneas. */}
                <ul data-reveal-items className="mt-4 grid grid-cols-2 gap-3 @lg:grid-cols-4">
                  {fits.map(({ item, palette }) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => tryOn(item.id)}
                        aria-label={`Probarme ${item.cj ? nameParts(item.name)[0] : item.name}`}
                        className="group relative flex h-full w-full flex-col rounded-2xl border border-line p-2.5 text-left transition-colors hover:border-line-strong"
                      >
                        {palette && (
                          <span className="absolute top-1.5 left-1.5 rounded-[1px] bg-card px-1.5 py-0.5 text-[0.68rem] text-ink shadow-sm">
                            Va con tu paleta
                          </span>
                        )}
                        <Image
                          src={item.image}
                          alt=""
                          width={140}
                          height={140}
                          unoptimized={item.image.startsWith("data:")}
                          className="mt-3 h-24 w-full object-contain"
                        />
                        <span className="mt-2 text-[0.8rem] leading-snug">
                          {item.cj ? nameParts(item.name)[0] : item.name}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-8 border-t border-line pt-6">
              <h3 className="text-xl">Largos según tu estatura</h3>
              <dl className="mt-3 space-y-3">
                {(Object.keys(HEIGHTS) as HeightKey[]).map((h) => (
                  <div key={h}>
                    <dt className="font-medium">{HEIGHTS[h].label}</dt>
                    <dd className="text-mute">{HEIGHTS[h].advice}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-mute">
                En el taller ajustamos los largos de blazer y pantalón a tus medidas exactas.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

type Width = "hombros" | "caderas" | "parejo";
type Waist = "si" | "poco";
type Volume = "centro" | "parejo";

/** Silueta a partir de tres respuestas sencillas frente al espejo. */
function guess(width: Width, waist: Waist, volume: Volume | null): SilhouetteKey {
  if (waist === "poco" && volume === "centro") return "manz";
  if (width === "hombros") return "inv";
  if (width === "caderas") return "pera";
  return waist === "si" ? "reloj" : "rect";
}

/** «¿No sabes cuál es la tuya?»: dos o tres preguntas que eligen la silueta. */
function SilhouetteQuiz({ onResult }: { onResult: (k: SilhouetteKey) => void }) {
  const [width, setWidth] = useState<Width | null>(null);
  const [waist, setWaist] = useState<Waist | null>(null);
  const [volume, setVolume] = useState<Volume | null>(null);

  const answer = (w: Width | null, ws: Waist | null, v: Volume | null) => {
    setWidth(w);
    setWaist(ws);
    setVolume(v);
    if (w && ws && (ws === "si" || v)) onResult(guess(w, ws, v));
  };

  return (
    <details data-reveal className="group mt-3 mb-6 rounded-[4px] border border-line bg-card px-5 py-4 open:pb-5">
      <summary className="cursor-pointer list-none text-[0.95rem] font-medium text-wine marker:hidden">
        ¿No sabes cuál es tu silueta? Responde 2 o 3 preguntas
        <span aria-hidden className="ml-1.5 inline-block transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <p className="mt-3 text-sm text-mute">Mírate de frente en un espejo, con ropa ajustada.</p>
      <div className="mt-4 space-y-4">
        <Question
          label="¿Qué es más ancho?"
          value={width}
          options={[
            ["hombros", "Los hombros"],
            ["caderas", "Las caderas"],
            ["parejo", "Son parecidos"],
          ]}
          onChange={(w) => answer(w, waist, volume)}
        />
        <Question
          label="¿Tu cintura se marca?"
          value={waist}
          options={[
            ["si", "Sí, bastante"],
            ["poco", "Poco o nada"],
          ]}
          onChange={(ws) => answer(width, ws, ws === "si" ? null : volume)}
        />
        {waist === "poco" && (
          <Question
            label="¿Dónde tienes más volumen?"
            value={volume}
            options={[
              ["centro", "En el busto y el abdomen"],
              ["parejo", "Repartido parejo"],
            ]}
            onChange={(v) => answer(width, waist, v)}
          />
        )}
      </div>
    </details>
  );
}

function Question<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`press min-h-11 rounded-[3px] border px-4 py-2 text-sm ${
              value === v ? "border-wine bg-wine text-on-wine" : "border-line hover:border-wine/50"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
