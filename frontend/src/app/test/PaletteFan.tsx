"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { printOn } from "@/lib/contrast";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

type Swatch = { name: string; hex: string };

/** Grados entre una tira y la siguiente. */
const STEP = 15;

/**
 * La paleta como un muestrario de telas en abanico, sujeto por un remache del metal que le favorece.
 * Al aparecer el resultado, el muestrario cerrado sube y se abre. Pasar el dedo o el mouse por el
 * abanico levanta la tira que queda debajo y muestra su nombre; también se toca o se recorre con las
 * flechas del teclado.
 *
 * Geometría en CSS: --len (largo de cada tira) y --bw (ancho) se adaptan al ancho de la pantalla; cada
 * tira gira alrededor del ojal de su base, que coincide con el remache.
 */
export function PaletteFan({
  colors,
  metal,
  onSelect,
}: {
  colors: Swatch[];
  metal: "oro" | "plata";
  /** Avisa qué tira quedó levantada (p. ej. para teñir el fondo con ese color). */
  onSelect?: (i: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pivot = useRef<HTMLSpanElement>(null);
  const [sel, setSelState] = useState(0);
  const setSel = (i: number) => {
    if (i === sel) return;
    setSelState(i);
    onSelect?.(i);
  };
  const n = colors.length;
  const mid = (n - 1) / 2;
  const angle = (i: number) => (i - mid) * STEP;
  const key = colors.map((c) => c.hex).join();

  // El muestrario sube cerrado y se abre: todas las tiras parten juntas (son un solo objeto) y cada una
  // recorre su propio ángulo, así las de los extremos viajan más. Una vez por resultado y cuando la mitad
  // del abanico ya está a la vista (el resultado puede quedar debajo del borde de la pantalla).
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const tl = gsap.timeline({ paused: true, defaults: { ease: "power3.out" } });
        tl.fromTo("[data-fan]", { y: 26, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.55 })
          .fromTo("[data-rivet]", { scale: 0.4, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.45, ease: "expo.out" }, 0.18)
          .fromTo(
            "[data-arm]",
            { rotation: 0 },
            // Curva suave: con expo.out el 75 % de la apertura pasaba en un cuarto de segundo y se veía de golpe.
            { rotation: (i: number) => angle(i), duration: 1.25, ease: "power3.out" },
            0.38,
          )
          .fromTo("[data-fan-caption]", { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5 }, 0.95);
        const fan = root.current?.querySelector("[data-fan]");
        if (!fan) return void tl.play();
        const io = new IntersectionObserver(
          ([e]) => {
            if (!e.isIntersecting) return;
            io.disconnect();
            tl.play();
          },
          { threshold: 0.5 },
        );
        io.observe(fan);
        return () => io.disconnect();
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [key], revertOnUpdate: true },
  );

  // La tira bajo el dedo o el puntero: el ángulo desde el remache dice cuál es.
  const scrub = (e: PointerEvent) => {
    const p = pivot.current?.getBoundingClientRect();
    if (!p) return;
    const dx = e.clientX - (p.left + p.width / 2);
    const dy = p.top + p.height / 2 - e.clientY;
    if (dy < -10) return; // debajo del remache no hay tela
    const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
    const i = Math.round(deg / STEP + mid);
    if (i >= 0 && i < n) setSel(i);
  };

  const onKey = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = Math.min(n - 1, Math.max(0, sel + d));
    setSel(next);
    root.current?.querySelectorAll<HTMLButtonElement>("[data-blade]")[next]?.focus();
  };

  return (
    <div
      ref={root}
      className="[--len:min(250px,44vw)] [--bw:calc(var(--len)*0.24)]"
      // --pad: del remache al borde de abajo. Las esquinas de las tiras más abiertas bajan ~0,7 del ancho de
      // una tira por debajo del remache; esto las deja siempre por encima del borde, lejos del nombre.
      style={{ "--pad": "calc(var(--bw) * 0.75 + 8px)" } as CSSProperties}
    >
      <div
        data-fan
        role="group"
        aria-label={`Tu paleta: ${n} colores`}
        onPointerMove={scrub}
        onPointerDown={scrub}
        onKeyDown={onKey}
        className="relative mx-auto h-[calc(var(--len)+var(--pad)+22px)] w-full touch-pan-y select-none"
      >
        {colors.map((c, i) => {
          const on = i === sel;
          return (
            <div
              key={c.hex}
              data-arm
              className="absolute left-1/2"
              style={{
                width: "var(--bw)",
                height: "var(--len)",
                marginLeft: "calc(var(--bw) / -2)",
                bottom: "calc(var(--pad) - var(--bw) / 2)",
                transformOrigin: "50% calc(100% - var(--bw) / 2)",
                transform: `rotate(${angle(i)}deg)`,
                zIndex: on ? 20 : i + 1,
              }}
            >
              <button
                type="button"
                data-blade
                aria-label={c.name}
                aria-pressed={on}
                tabIndex={on ? 0 : -1}
                onClick={() => setSel(i)}
                onFocus={() => setSel(i)}
                // Sombra con drop-shadow (sigue la forma, dientes incluidos). Con box-shadow, la sombra de la caja
                // asomaba entre diente y diente y se veía como una raya en la punta.
                className={`swatch-top weave block h-full w-full rounded-b-[3px] transition-[translate,filter] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-offset-4 ${
                  on ? "-translate-y-3.5 drop-shadow-[0_10px_9px_rgb(28_26_24/0.38)]" : "drop-shadow-[0_1px_1.5px_rgb(28_26_24/0.25)]"
                }`}
                style={{ "--c": c.hex } as CSSProperties}
              >
                {/* El nombre impreso a lo largo de la tira, como en un muestrario de verdad. */}
                <span
                  aria-hidden
                  className={`absolute left-1/2 origin-left -rotate-90 text-[0.62rem] leading-none whitespace-nowrap sm:text-[0.7rem] ${
                    printOn(c.hex)
                  }`}
                  style={{ bottom: "calc(var(--bw) + 12px)", marginLeft: "0.3em" }}
                >
                  {c.name}
                </span>
              </button>
            </div>
          );
        })}
        {/* El remache: dorado o plateado, el metal que le favorece. */}
        <span
          ref={pivot}
          data-rivet
          aria-hidden
          className="absolute left-1/2 z-30 size-[18px] -translate-x-1/2 translate-y-1/2 rounded-full shadow-[0_1px_2px_rgb(28_26_24/0.45),inset_0_-1px_1px_rgb(28_26_24/0.25)]"
          style={{
            bottom: "var(--pad)",
            background:
              metal === "oro"
                ? "radial-gradient(circle at 35% 30%, var(--gold-hi), var(--gold) 55%, var(--gold-lo))"
                : "radial-gradient(circle at 35% 30%, var(--silver-hi), var(--silver) 55%, var(--silver-lo))",
          }}
        />
      </div>
      <div data-fan-caption className="mt-5 text-center">
        <p aria-live="polite" className="font-display text-[1.7rem] leading-tight">
          {colors[sel].name}
        </p>
        <p className="tabular mt-0.5 text-sm text-mute">
          Color {sel + 1} de {n}. Toca o pasa el mouse por el abanico para ver cada uno.
        </p>
      </div>
    </div>
  );
}
