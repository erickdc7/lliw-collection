"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { SilhouetteIcon } from "@/components/SilhouetteIcon";
import { MannequinView } from "@/components/three/MannequinView";
import { Button, Label } from "@/components/ui";
import { HEIGHTS, SILHOUETTES, type HeightKey, type SilhouetteKey } from "@/lib/data";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { useLliw, type Outfit } from "@/lib/store";

const MannequinSnapshots = dynamic(() => import("@/components/three/Mannequin3D").then((m) => m.MannequinSnapshots), {
  ssr: false,
});
const KEYS = Object.keys(SILHOUETTES) as SilhouetteKey[];

/** Estatura representativa de cada rango, para el maniquí. */
const HEIGHT_CM: Record<HeightKey, number> = { b: 155, m: 165, a: 175 };

const imageSearch = (q: string) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`;

export function StyleGuide() {
  const router = useRouter();
  const { silhouette, height, season, setSilhouette, setHeight, setOutfit } = useLliw();
  const sil = silhouette ? SILHOUETTES[silhouette] : null;
  const [angle, setAngle] = useState(0);
  // Imágenes del maniquí 3D real para cada silueta (se renderizan una vez en el navegador).
  const [shots, setShots] = useState<Partial<Record<SilhouetteKey, string>>>({});
  const onShot = useCallback((id: string, url: string) => setShots((p) => ({ ...p, [id]: url })), []);
  const snapItems = useMemo(() => KEYS.map((k) => ({ id: k, shape: k, fit: false, measures: { H: 165, ...SILHOUETTES[k].measures } })), []);

  const look: Outfit | null = sil
    ? { mode: "sep", bz: { k: sil.bz, c: 0 }, tp: { k: "camisera", c: 7 }, bt: { k: sil.bt, c: 6 }, dr: { k: "recto", c: 0 } }
    : null;

  const toCloset = () => {
    if (!sil) return;
    setOutfit((o) => ({ ...o, mode: "sep", bz: { ...o.bz, k: sil.bz }, bt: { ...o.bt, k: sil.bt } }));
    router.push("/closet");
  };

  return (
    <div>
      <fieldset>
        <legend className="mb-3 text-sm font-medium">Tu silueta</legend>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {KEYS.map((k) => {
            const on = silhouette === k;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => setSilhouette(k)}
                className={`flex flex-col items-center rounded-2xl border px-2 pt-3 pb-3 text-sm transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] ${
                  on ? "border-wine bg-blush text-wine-deep" : "border-line bg-card hover:border-[#cdb6bb]"
                }`}
              >
                <span className="relative flex h-44 w-full items-center justify-center overflow-hidden sm:h-52">
                  {shots[k] ? (
                    // Imagen generada en el navegador (data URL); next/image no aplica.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={shots[k]} alt="" className="h-44 w-auto max-w-full object-contain sm:h-52" />
                  ) : (
                    <SilhouetteIcon shape={k} className="h-32 w-auto opacity-60 sm:h-40" />
                  )}
                </span>
                <span className="mt-2 text-center leading-tight">{SILHOUETTES[k].name}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <MannequinSnapshots items={snapItems} color="#ECE7E3" onShot={onShot} />

      <div className="mt-6 max-w-xs">
        <Label htmlFor="alt">Estatura</Label>
        <select
          id="alt"
          className="field"
          value={height ?? ""}
          onChange={(e) => setHeight((e.target.value || null) as HeightKey | null)}
        >
          <option value="">Elige una</option>
          {(Object.keys(HEIGHTS) as HeightKey[]).map((h) => (
            <option key={h} value={h}>
              {HEIGHTS[h].label}
            </option>
          ))}
        </select>
      </div>

      {(sil || height) && (
        <section className="mt-10 grid gap-8 rounded-3xl border border-line bg-card p-6 sm:p-10 md:grid-cols-[minmax(0,340px)_1fr]">
          {sil && look ? (
            <div>
              <MannequinView
                outfit={look}
                measures={{ H: HEIGHT_CM[height ?? "m"], ...sil.measures }}
                angle={angle}
                onAngle={setAngle}
                shape={silhouette}
                fitMeasures={false}
                label={`Maniquí 3D con el look recomendado para silueta ${sil.name}. Arrastra para girarlo.`}
                className="h-[460px]"
              />
              <p className="mt-2 text-center text-xs text-mute">Arrastra para girarlo</p>
            </div>
          ) : (
            <div />
          )}
          <div>
            {sil && (
              <>
                <h2 className="text-3xl">Silueta {sil.name.toLowerCase()}</h2>
                <p className="mt-2 text-mute">{sil.desc}</p>
                <dl className="mt-6 space-y-4">
                  <div>
                    <dt className="font-medium">Blazer</dt>
                    <dd className="text-mute">
                      {sil.blazer}{" "}
                      <a
                        className="inline-flex items-center gap-1 text-wine underline"
                        href={imageSearch(`blazer ${sil.bz} mujer silueta ${sil.name.toLowerCase()}`)}
                        target="_blank"
                        rel="noopener"
                      >
                        Ver fotos de ejemplo <ExternalLink aria-hidden size={13} />
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium">Pantalón</dt>
                    <dd className="text-mute">
                      {sil.pants}{" "}
                      <a
                        className="inline-flex items-center gap-1 text-wine underline"
                        href={imageSearch(`pantalón sastre ${sil.bt} mujer tiro alto silueta ${sil.name.toLowerCase()}`)}
                        target="_blank"
                        rel="noopener"
                      >
                        Ver fotos de ejemplo <ExternalLink aria-hidden size={13} />
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium">Evita</dt>
                    <dd className="text-mute">{sil.avoid}</dd>
                  </div>
                </dl>
              </>
            )}
            {height && (
              <div className={sil ? "mt-6 border-t border-line pt-6" : ""}>
                <h3 className="text-xl">Tu estatura</h3>
                <p className="mt-1 text-mute">{HEIGHTS[height].advice}</p>
              </div>
            )}
            <p className="mt-6 text-sm text-mute">
              {season ? (
                <>Colores tomados de tu paleta {season}. </>
              ) : (
                <>
                  Haz el{" "}
                  <Link href="/test" className="text-wine underline">
                    test de colorimetría
                  </Link>{" "}
                  para ver el look con tus colores.{" "}
                </>
              )}
              La figura es una ilustración; los enlaces abren fotos reales de referencia.
            </p>
            {sil && (
              <Button className="mt-6" onClick={toCloset}>
                Probar este look en el closet
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
