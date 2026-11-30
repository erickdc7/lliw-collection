"use client";

import { useRef, useState, type CSSProperties } from "react";
import { ButtonLink } from "@/components/ui";
import { SEASONS, type SeasonName } from "@/lib/data";
import { EASE_OUT, gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/** Cómo se lee cada estación en el muestrario (el margen impreso de cada hilera). */
const ROWS: { season: SeasonName; note: string }[] = [
  { season: "Primavera", note: "cálida y luminosa" },
  { season: "Verano", note: "fría y suave" },
  { season: "Otoño", note: "cálida y profunda" },
  { season: "Invierno", note: "fría e intensa" },
];

/** Telas claras llevan la etiqueta en tinta; las oscuras, en blanco. */
const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
};

/**
 * Portada: una hoja del muestrario de telas. El titular y la acción arriba; debajo, una hilera de telas
 * por estación, con su nombre impreso en el margen. Tocar una tela la levanta y muestra su nombre.
 */
export function Hero() {
  const root = useRef<HTMLElement>(null);
  const [lifted, setLifted] = useState<string | null>(null);

  // Entrada única al cargar: el texto sube un poco y las telas se descubren hilera por hilera.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        // Si se está viendo la animación del logo, la portada entra cuando la cartulina se levanta.
        const waiting = document.documentElement.dataset.intro === "on";
        const tl = gsap.timeline({ defaults: { ease: EASE_OUT }, paused: waiting });
        if (waiting) window.addEventListener("lliw:intro-exit", () => tl.play(), { once: true });
        tl.fromTo("[data-hero-text]", { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.07 })
          .fromTo(
            "[data-swatch]",
            { clipPath: "inset(0 0 100% 0)" },
            // Al final se quita el recorte: el diente de cada tela vive bajo su borde y no debe quedar cortado.
            { clipPath: "inset(0 0 -8px 0)", duration: 0.9, stagger: { each: 0.035, grid: "auto", from: "start" }, clearProps: "clipPath" },
            0.15,
          )
          .fromTo("[data-row-label]", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, stagger: 0.08 }, 0.3);
        gsap.set(root.current, { visibility: "visible" });
      });
      mm.add("(prefers-reduced-motion: reduce)", () => gsap.set(root.current, { visibility: "visible" }));
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} aria-labelledby="hero-title" className="mx-auto max-w-7xl px-4 pt-8 pb-6 sm:px-6 sm:pt-12" data-enter>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end">
        <h1 id="hero-title" data-hero-text className="text-[clamp(2.7rem,6.6vw,5.4rem)] leading-[0.98] text-ink">
          Tu color, tu medida, tu estilo.
        </h1>
        <div className="lg:pb-2">
          <p data-hero-text className="max-w-[40ch] text-[1.1rem] text-mute">
            Sastrería femenina a medida en Trujillo, empezando por los colores que te favorecen.
          </p>
          <div data-hero-text className="mt-5 flex flex-wrap gap-3">
            <ButtonLink href="/test">Hacer el test gratis</ButtonLink>
            <ButtonLink href="/probador" variant="line">
              Probarme una prenda
            </ButtonLink>
          </div>
          <p data-hero-text className="mt-3 text-sm text-mute">
            Toma unos 3 minutos y tu foto no sale de tu celular.
          </p>
        </div>
      </div>

      {/* La hoja del muestrario: cuatro hileras de telas, una por estación. */}
      <div className="mt-8 border-t border-line pt-5 sm:mt-10">
        <ul className="space-y-2.5 sm:space-y-3" aria-label="Muestrario de colores por estación">
          {ROWS.map(({ season, note }) => (
            <li key={season} className="grid grid-cols-[5.6rem_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-5">
              <p data-row-label className="leading-tight">
                <span className="block font-display text-[1.15rem] sm:text-[1.45rem]">{season}</span>
                <span className="block text-xs text-mute sm:text-sm">{note}</span>
              </p>
              <div className="grid grid-cols-6 gap-1.5 sm:gap-2.5">
                {SEASONS[season].colors.slice(0, 6).map((c) => {
                  const id = `${season}-${c.hex}`;
                  const on = lifted === id;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      data-swatch
                      aria-label={`${c.name}, ${season}`}
                      aria-pressed={on}
                      onClick={() => setLifted(on ? null : id)}
                      onPointerEnter={(e) => e.pointerType === "mouse" && setLifted(id)}
                      onPointerLeave={(e) => e.pointerType === "mouse" && setLifted((l) => (l === id ? null : l))}
                      className={`swatch-cut weave h-[calc(3.5rem-5px)] transition-[translate,filter] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] sm:h-[calc(4rem-5px)] ${
                        on ? "z-10 -translate-y-1.5 drop-shadow-[0_10px_8px_rgb(28_26_24/0.28)]" : ""
                      }`}
                      style={{ "--c": c.hex } as CSSProperties}
                    >
                      {/* El nombre sube desde el canto de la tela, como una etiqueta que asoma: entra suave
                          (con un respiro tras levantarse la tela) y se va rápido, sin estorbar al pasar. */}
                      <span className="absolute bottom-2 left-1.5 hidden overflow-hidden pr-1 text-left text-[0.72rem] leading-tight sm:block">
                        <span
                          className={`block transition-[opacity,translate,filter] ease-[cubic-bezier(0.23,1,0.32,1)] ${
                            on
                              ? "translate-y-0 opacity-100 blur-none delay-[60ms] duration-[320ms]"
                              : "translate-y-[0.9em] opacity-0 blur-[2px] delay-0 duration-[140ms]"
                          } ${isLight(c.hex) ? "text-ink" : "text-on-wine"}`}
                        >
                          {c.name}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
        {/* En el celular el nombre de la tela tocada se lee aquí. */}
        <p aria-live="polite" className="mt-3 min-h-5 text-sm text-mute sm:hidden">
          {lifted ? `${lifted.split("-")[0]}: ${SEASONS[lifted.split("-")[0] as SeasonName].colors.find((c) => lifted.endsWith(c.hex))?.name}` : "Toca una tela para ver su nombre."}
        </p>
      </div>
    </section>
  );
}
