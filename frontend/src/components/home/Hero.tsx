"use client";

import { motion, useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { MannequinView } from "@/components/three/MannequinView";
import { ButtonLink } from "@/components/ui";
import { SEASONS, type Measures } from "@/lib/data";
import { DEFAULT_OUTFIT, type Outfit } from "@/lib/store";

const HERO_LOOK: Outfit = {
  ...DEFAULT_OUTFIT,
  bz: { k: "cat:val-azul", c: 0 },
  bt: { k: "cat:nala-negro", c: 5 },
  tp: { k: "camisera", c: 7 },
};

/** Medidas de vitrina: talla S, para que el traje luzca entallado. */
const HERO_MEASURES: Measures = { H: 168, B: 86, W: 66, C: 94 };

const FAN = [
  ...SEASONS.Invierno.colors.slice(0, 3),
  ...SEASONS.Otoño.colors.slice(0, 2),
  ...SEASONS.Verano.colors.slice(4, 7),
];

export function Hero() {
  const reduce = useReducedMotion();
  const [angle, setAngle] = useState(0);
  return (
    <section className="relative overflow-hidden bg-wine text-on-wine">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-12 pb-16 sm:px-6 md:grid-cols-[1.05fr_0.95fr] md:pt-16 md:pb-20">
        <div>
          <h1 className="text-[clamp(2.6rem,6.4vw,5rem)] leading-[1.02] tracking-[-0.02em]">
            Sastrería femenina, hecha a tu medida
          </h1>
          <p className="mt-5 max-w-[46ch] text-[1.08rem] text-on-wine-mute">
            Descubre qué colores te favorecen, combina blazers, blusas, pantalones, faldas y vestidos, y mira
            cómo te quedaría cada prenda antes de venir al taller, estés en Trujillo o no.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/test" variant="light">
              Hacer el test de color gratis
            </ButtonLink>
            <ButtonLink href="/prueba" variant="onWine">
              Probar una prenda <ArrowRight aria-hidden size={17} />
            </ButtonLink>
          </div>
        </div>

        {/* Mesa de patronaje: maniquí con un look real del catálogo, cinta métrica y muestrario. */}
        <div className="relative mx-auto w-full max-w-[440px]">
          <div className="relative overflow-hidden rounded-[22px] bg-paper shadow-[0_30px_60px_-30px_#1a0208]">
            <div aria-hidden className="tape-v pointer-events-none absolute top-0 bottom-0 left-0 z-10 w-7" />
            <MannequinView
              outfit={HERO_LOOK}
              measures={HERO_MEASURES}
              shape={null}
              angle={angle}
              onAngle={setAngle}
              idle
              controls={false}
              background="#fbf9f9"
              label="Maniquí 3D con blazer sastre Valentina azul presidencial y pantalón Nala negro. Arrastra para girarlo."
              className="h-[min(64vh,540px)] rounded-none bg-paper"
            />
            <p className="pointer-events-none absolute right-4 bottom-4 left-11 text-right text-[0.78rem] text-mute">
              Blazer Valentina · pantalón Nala
            </p>
            {/* Muestrario abierto sobre la mesa. */}
            <div aria-hidden className="pointer-events-none absolute bottom-10 left-14 h-32 w-8 sm:left-16">
              {FAN.map((c, i) => (
                <motion.span
                  key={c.hex + i}
                  className="pinked absolute bottom-0 left-0 block h-28 w-8 origin-[50%_92%] rounded-t-[3px] shadow-[0_4px_10px_-6px_#0007]"
                  style={{ background: c.hex }}
                  initial={reduce ? false : { rotate: 0 }}
                  animate={{ rotate: -30 + i * 8.5 }}
                  transition={{ delay: 0.4 + i * 0.055, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
