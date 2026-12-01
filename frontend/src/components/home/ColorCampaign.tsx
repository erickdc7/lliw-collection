"use client";

import { useRef, useState, type CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import { PaletteFan } from "@/app/test/PaletteFan";
import { ButtonLink } from "@/components/ui";
import { openWelcomeOffer } from "@/components/WelcomeOffer";
import { SEASONS, type SeasonName } from "@/lib/data";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/*
 * Campaña de lanzamiento «Descubre tu color Lliw»: el test gratis es la puerta de entrada y va con el
 * descuento de bienvenida. Es la tapa del muestrario (vino, con trama) abierta sobre una hoja con el
 * abanico de telas que se ve al terminar el test; encima, la etiqueta del 10 % cosida en la unión.
 *
 * - La tapa lleva solo un titular, una frase y una acción (los pasos los cuenta la sección de abajo,
 *   «Asesoría Lliw, en tres pasos»), con el hashtag de la campaña como firma al pie.
 * - La hoja toma un tono suave del color que se levanta en el abanico: se ve que tu color lo cambia todo.
 */

/** Una tela de cada estación, de cálidas a frías y de vuelta al vino: el abanico que se ve al terminar el test. */
const MIX: [SeasonName, number][] = [
  ["Primavera", 0],
  ["Otoño", 1],
  ["Primavera", 4],
  ["Verano", 1],
  ["Invierno", 1],
  ["Verano", 5],
  ["Otoño", 0],
  ["Invierno", 0],
];
const FAN = MIX.map(([s, i]) => SEASONS[s].colors[i]);

export function ColorCampaign() {
  const root = useRef<HTMLElement>(null);
  const [tint, setTint] = useState(FAN[0].hex);

  // La etiqueta del 10 % baja a la unión y se endereza, sin pasarse de largo. Una vez, al verla.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.fromTo(
          "[data-coupon]",
          { y: -28, rotation: -8, autoAlpha: 0 },
          {
            y: 0,
            rotation: 0,
            autoAlpha: 1,
            duration: 0.75,
            ease: "power3.out",
            scrollTrigger: { trigger: "[data-coupon]", start: "top 85%", once: true },
          },
        );
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} aria-labelledby="campana-color" className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 sm:pt-24">
      <div className="relative grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        {/* La tapa del muestrario: un titular, una frase, una acción y la firma de la campaña al pie. */}
        <div className="weave flex flex-col rounded-t-[4px] bg-wine px-6 pt-12 pb-24 text-on-wine sm:px-12 sm:pt-16 lg:rounded-l-[4px] lg:rounded-tr-none lg:pb-12">
          <h2
            id="campana-color"
            data-reveal="title"
            className="max-w-[11ch] text-[clamp(2.6rem,5.2vw,4.4rem)] leading-[0.95] [overflow-wrap:break-word] text-on-wine"
          >
            Descubre tu color Lliw
          </h2>
          <p data-reveal className="mt-5 max-w-[36ch] text-[1.1rem] leading-relaxed text-on-wine-mute">
            Nuestro test de colorimetría es gratis: en 3 minutos conoces tu estación y los colores que te favorecen.
          </p>
          {/* El margen de abajo es el mínimo hasta la firma; en computadora, la firma baja hasta el pie. */}
          <div data-reveal className="mt-9 mb-12 lg:mb-16">
            <ButtonLink href="/test" variant="light">
              Hacer el test gratis <ArrowRight aria-hidden size={17} />
            </ButtonLink>
          </div>
          <p data-reveal className="mt-auto border-t border-on-wine/20 pt-5 text-sm text-on-wine-mute">
            Compártelo con #DescubreTuColorLliw
          </p>
        </div>

        {/* La hoja con el abanico: toma un tono suave del color que se levanta (al tocarlo o pasar el mouse). */}
        <div
          className="relative flex flex-col justify-center rounded-b-[4px] px-5 pt-24 pb-8 transition-[background-color] duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none sm:px-10 lg:rounded-r-[4px] lg:rounded-bl-none lg:pt-12"
          style={{ backgroundColor: `color-mix(in oklab, ${tint} 16%, var(--card))` } as CSSProperties}
        >
          {/* La etiqueta del 10 %, cosida sobre la unión de la tapa y la hoja. */}
          <div className="absolute top-0 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rotate-[-5deg] lg:top-12 lg:left-0 lg:translate-y-0">
            <button
              type="button"
              data-coupon
              onClick={openWelcomeOffer}
              className="group block drop-shadow-[0_14px_16px_rgb(28_26_24/0.35)]"
            >
              <span className="pinked-all flex flex-col items-center bg-on-wine px-5 pt-4 pb-5 text-center text-ink transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:-translate-y-1">
                <span className="border-y border-dashed border-wine/40 px-1 py-2">
                  <span className="block font-display text-[2.6rem] leading-none text-wine">10 %</span>
                  <span className="mt-1 block text-[0.8rem] leading-tight">en tu primera prenda</span>
                </span>
                <span className="mt-2 text-[0.75rem] text-wine underline underline-offset-2">Pedir mi código</span>
              </span>
            </button>
          </div>
          <p data-reveal className="ref-label relative z-10 mx-auto w-fit">Así se ve tu paleta al terminar</p>
          <div data-reveal className="mt-4">
            <PaletteFan colors={FAN} metal="oro" onSelect={(i) => setTint(FAN[i].hex)} />
          </div>
        </div>
      </div>
    </section>
  );
}
