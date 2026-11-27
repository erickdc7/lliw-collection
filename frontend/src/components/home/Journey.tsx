"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Figure } from "@/components/Figure";
import { DEFAULT_MEASURES, SEASONS, SILHOUETTES, type SilhouetteKey } from "@/lib/data";
import { DEFAULT_OUTFIT, type Outfit } from "@/lib/store";

const BASIC: Outfit = { ...DEFAULT_OUTFIT, bz: { k: "ninguno", c: 0 }, tp: { k: "basico", c: 7 } };
const ROTATE: Outfit = { ...DEFAULT_OUTFIT, bz: { k: "cruzado", c: 0 } };

function SeasonsVisual() {
  return (
    <div className="grid grid-cols-4 gap-2" aria-hidden>
      {(Object.keys(SEASONS) as (keyof typeof SEASONS)[]).map((s) => (
        <div key={s}>
          <div className="flex h-16">
            {SEASONS[s].colors.slice(0, 4).map((c) => (
              <span key={c.hex} className="pinked flex-1" style={{ background: c.hex }} />
            ))}
          </div>
          <p className="mt-2 text-xs text-mute">{s}</p>
        </div>
      ))}
    </div>
  );
}

function SilhouettesVisual() {
  return (
    <div className="flex items-end justify-between gap-1" aria-hidden>
      {(Object.keys(SILHOUETTES) as SilhouetteKey[]).map((k) => (
        <Figure
          key={k}
          tight
          bare
          outfit={BASIC}
          measures={{ H: 165, ...SILHOUETTES[k].measures }}
          label=""
          className="h-28 w-auto"
        />
      ))}
    </div>
  );
}

function ClosetVisual() {
  const ids = ["val-perla", "conj2-saco", "nala-blanco", "silvia-celeste"];
  return (
    <div className="grid grid-cols-4 gap-2" aria-hidden>
      {ids.map((id) => (
        <div key={id} className="aspect-[3/4] rounded-lg bg-blush/60 p-1.5">
          <Image src={`/garments/${id}.webp`} alt="" width={120} height={160} className="h-full w-full object-contain" />
        </div>
      ))}
    </div>
  );
}

function RotateVisual() {
  return (
    <div className="flex items-end justify-around" aria-hidden>
      {[0, 60, 180].map((a) => (
        <Figure key={a} outfit={ROTATE} measures={DEFAULT_MEASURES} angle={a} label="" className="h-32 w-auto" />
      ))}
    </div>
  );
}

const STEPS = [
  {
    href: "/test",
    title: "Test de colorimetría",
    text: "Una foto con luz natural basta para estimar tu tono de piel, tu subtono y tu estación. La foto se analiza en tu celular: no se sube ni se guarda.",
    action: "Descubrir mi paleta",
    Visual: SeasonsVisual,
  },
  {
    href: "/estilo",
    title: "Estilo y cortes",
    text: "Elige tu silueta y tu estatura. Te decimos qué blazer y qué pantalón favorecen tus proporciones, y qué conviene evitar.",
    action: "Ver cortes para mí",
    Visual: SilhouettesVisual,
  },
  {
    href: "/closet",
    title: "Closet virtual",
    text: "Combina prendas del catálogo de la tienda o diseña la tuya: cambia el corte, no solo el color, y mira el precio referencial del look.",
    action: "Armar un look",
    Visual: ClosetVisual,
  },
  {
    href: "/prueba",
    title: "Prueba virtual",
    text: "Ingresa tus medidas, gira la figura de frente, de perfil y de espalda, y conoce tu talla de referencia antes de cotizar por WhatsApp.",
    action: "Probarme el look",
    Visual: RotateVisual,
  },
];

export function Journey() {
  return (
    <section className="mx-auto max-w-6xl px-4 pt-24 sm:px-6">
      <h2 className="max-w-[20ch] text-[clamp(1.9rem,4vw,2.8rem)]">De tu color a tu talla, en cuatro pasos</h2>
      <ol className="mt-10 divide-y divide-line border-y border-line">
        {STEPS.map((s, i) => (
          <li key={s.href} className="group grid gap-6 py-8 md:grid-cols-[auto_1fr_1fr] md:items-center md:gap-10">
            <span className="font-display text-4xl text-wine/70 md:w-14" aria-hidden>
              {i + 1}
            </span>
            <div>
              <h3 className="text-2xl">{s.title}</h3>
              <p className="mt-2 max-w-[52ch] text-mute">{s.text}</p>
              <Link
                href={s.href}
                className="mt-4 inline-flex items-center gap-1.5 font-medium text-wine underline-offset-4 hover:underline"
              >
                {s.action}
                <ArrowRight aria-hidden size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </div>
            <s.Visual />
          </li>
        ))}
      </ol>
    </section>
  );
}
