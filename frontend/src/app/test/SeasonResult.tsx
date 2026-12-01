"use client";

import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui";
import { SEASONS } from "@/lib/data";
import { designLook, PROBADOR_3D_MEDIDA } from "@/lib/look";
import { useLliw } from "@/lib/store";
import { PaletteFan } from "./PaletteFan";

/** El resultado guardado del test: la estación, el tono de piel, la paleta en abanico y qué hacer después. */
export function SeasonResult({ onRetake }: { onRetake?: () => void }) {
  const router = useRouter();
  const { season, skin, hair, silhouette, setResult, setOutfit } = useLliw();
  if (!season || !skin) return null;
  const P = SEASONS[season];
  const tone = skin.lean ? `neutro, tirando a ${skin.lean}` : skin.undertone;
  const metal = P.metal === "oro" ? "dorados" : "plateados";
  const swap = () => skin.near && setResult(skin.near, { ...skin, near: season }, hair);
  const see3d = () => {
    setOutfit(() => designLook(silhouette));
    router.push(PROBADOR_3D_MEDIDA);
  };
  return (
    <section className="overflow-hidden rounded-3xl border border-line bg-card">
      {/* Jerarquía: primero la estación (lo que vino a saber), luego el porqué (su piel), en segundo plano. En dos
          columnas solo desde 1024 px: en una tablet la del tono de piel dejaba al título en ~170 px y la palabra
          de la estación se partía. */}
      <div className="grid grid-cols-1 gap-6 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-10">
        <div>
          <h2 className="text-[clamp(2.3rem,5vw,3.6rem)] leading-none">Tu paleta es {season}</h2>
          <p className="mt-3 max-w-[46ch] text-[1.05rem] text-mute">
            Estos son los colores que más te favorecen. En accesorios, mejor {metal}.
          </p>
          {skin.noPhoto && (
            <p className="mt-4 max-w-[60ch] rounded-[4px] border border-line bg-blush px-4 py-3 text-[0.95rem]">
              Hiciste el test sin foto, así que es una estimación con tus respuestas. Tu asesora la confirma en el
              taller con telas reales; si quieres más precisión, repite el test con tu foto.
            </p>
          )}
          {skin.near && (
            <div className="mt-4 rounded-2xl bg-blush px-4 py-3 text-[0.95rem]">
              <p>
                Quedaste cerca de <span className="font-medium">{skin.near}</span>: tienes rasgos de las dos. Tu
                asesora lo define en el taller con telas reales.
              </p>
              <button
                type="button"
                onClick={swap}
                className="mt-1 font-medium text-wine underline underline-offset-4 hover:text-wine-deep"
              >
                Usar {skin.near} como mi paleta
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-4 border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
          <span className="weave pinked h-24 w-20 shrink-0" style={{ backgroundColor: skin.hex }} aria-hidden />
          <div>
            <p className="text-sm text-mute">{skin.noPhoto ? "Tu tono de piel, según tu respuesta" : "Tu tono de piel"}</p>
            <p className="text-lg font-medium">Piel {skin.depth}</p>
            <p className="text-sm text-mute">
              Subtono {tone}
              {skin.contrast ? `, contraste ${skin.contrast}` : ""}
            </p>
          </div>
        </div>
      </div>
      {/* El momento del resultado: la paleta llega como un muestrario de telas que se abre en abanico. */}
      <div className="border-t border-line px-4 pt-10 pb-8 sm:px-10">
        <PaletteFan colors={P.colors} metal={P.metal === "oro" ? "oro" : "plata"} />
      </div>
      <div className="border-t border-line p-6 sm:p-10">
        <p>
          <span className="font-medium">Mejor evita:</span> {P.avoid.join(", ")}.
        </p>
        <p className="mt-2">
          Para un conjunto sastre, prueba el blazer en {P.colors[0].name.toLowerCase()}, la blusa en{" "}
          {P.colors[7].name.toLowerCase()} y el pantalón en {P.colors[6].name.toLowerCase()}.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/probador">Ver prendas que van con mi paleta</ButtonLink>
          <Button variant="line" onClick={see3d}>
            Ver ese conjunto en 3D
          </Button>
          {onRetake && (
            <Button variant="ghost" onClick={onRetake}>
              <RotateCcw aria-hidden size={17} /> Repetir el test
            </Button>
          )}
        </div>
        <p className="mt-6 max-w-[70ch] text-sm text-mute">
          Es una estimación hecha con tu foto, tus respuestas y la comparación de colores. Tu asesora Lliw la confirma en
          el taller con luz controlada y telas reales.
        </p>
      </div>
    </section>
  );
}
