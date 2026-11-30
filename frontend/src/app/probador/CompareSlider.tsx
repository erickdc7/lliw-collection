"use client";

import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronsLeftRight } from "lucide-react";
import { gsap } from "@/lib/motion";

/**
 * Antes y después: la foto con la prenda encima de la original, cortada por una línea vertical que se
 * arrastra. A la izquierda de la línea, el después; a la derecha, el antes.
 *
 * Cuando el resultado acaba de llegar (`reveal` cambia), la línea cruza la foto de izquierda a derecha y
 * la descubre como una cortina; así enseña, sin decirlo, que se puede arrastrar. Mientras se arrastra, la
 * línea sigue al dedo 1:1 (escritura directa de estilos, sin re-render de React) y al soltar se queda
 * donde quedó. Con el teclado: flechas, Inicio y Fin.
 */
export function CompareSlider({
  before,
  after,
  mode,
}: {
  before: string;
  after: string;
  /** static: el resultado entero (ya estaba guardado). hold: aún tapado (se está terminando de coser). reveal: la cortina. */
  mode: "static" | "hold" | "reveal";
}) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLImageElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLButtonElement>(null);
  const tagAfter = useRef<HTMLSpanElement>(null);
  const tagBefore = useRef<HTMLSpanElement>(null);
  const pos = useRef({ d: 100 });
  const drag = useRef<{ id: number } | null>(null);

  const apply = () => {
    const d = Math.min(100, Math.max(0, pos.current.d));
    if (top.current) top.current.style.clipPath = `inset(0 ${100 - d}% 0 0)`;
    if (line.current) line.current.style.left = `${d}%`;
    if (grip.current) {
      grip.current.style.left = `clamp(24px, ${d}%, calc(100% - 24px))`;
      grip.current.setAttribute("aria-valuenow", String(Math.round(d)));
    }
    // Las etiquetas solo cuando hay de los dos lados para comparar.
    if (tagAfter.current) tagAfter.current.style.opacity = d > 16 ? "1" : "0";
    if (tagBefore.current) tagBefore.current.style.opacity = d < 84 ? "1" : "0";
  };

  // La cortina: la línea cruza la foto y deja el resultado entero a la vista. Mientras se termina de
  // coser (hold) no se ve nada del comparador: la línea y el tirador aparecen con la cortina.
  // Antes de pintar (layout effect): si no, se vería un cuadro del resultado entero antes de taparse.
  useLayoutEffect(() => {
    gsap.killTweensOf(pos.current);
    const ui = root.current?.querySelectorAll("[data-compare-ui]");
    if (mode !== "reveal") {
      pos.current.d = mode === "hold" ? 0 : 100;
      if (ui) gsap.set(ui, { autoAlpha: mode === "hold" ? 0 : 1 });
      apply();
      return;
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tl = gsap.timeline({ paused: true });
    if (ui) tl.to(ui, { autoAlpha: 1, duration: 0.2, ease: "power1.out" }, 0);
    tl.fromTo(pos.current, { d: 0 }, { d: 100, duration: still ? 0.01 : 1.25, ease: "power2.inOut", onUpdate: apply }, 0);
    // La IA tarda cerca de un minuto: si mientras tanto la foto quedó fuera de la pantalla, la cortina
    // espera a que vuelva a verse (si no, se descubriría sin que nadie lo vea).
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        tl.play();
      },
      { threshold: 0.4 },
    );
    if (root.current) io.observe(root.current);
    else tl.play();
    return () => {
      io.disconnect();
      tl.kill();
    };
  }, [mode, after]);

  const toPointer = (e: PointerEvent) => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    pos.current.d = ((e.clientX - r.left) / r.width) * 100;
    apply();
  };

  const onDown = (e: PointerEvent) => {
    // Los botones de abajo (Descargar) no empiezan el arrastre.
    if ((e.target as HTMLElement).closest("a, button:not([data-grip])")) return;
    gsap.killTweensOf(pos.current); // se puede atrapar la cortina a medio camino
    drag.current = { id: e.pointerId };
    root.current?.setPointerCapture(e.pointerId);
    toPointer(e);
  };
  const onMove = (e: PointerEvent) => drag.current?.id === e.pointerId && toPointer(e);
  const onUp = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    root.current?.releasePointerCapture(e.pointerId);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 5;
    const next =
      e.key === "ArrowLeft" ? pos.current.d - step
      : e.key === "ArrowRight" ? pos.current.d + step
      : e.key === "Home" ? 0
      : e.key === "End" ? 100
      : null;
    if (next === null) return;
    e.preventDefault();
    gsap.killTweensOf(pos.current);
    gsap.to(pos.current, { d: Math.min(100, Math.max(0, next)), duration: 0.18, ease: "power2.out", onUpdate: apply });
  };

  return (
    <div
      ref={root}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      className="absolute inset-0 touch-pan-y select-none"
    >
      {/* Imágenes locales (blob:): next/image no aplica. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={before} alt="Tu foto" className="absolute inset-0 h-full w-full object-contain" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={top}
        src={after}
        alt="Tu foto con el look puesto"
        className="absolute inset-0 h-full w-full object-contain"
        style={{ clipPath: "inset(0 0% 0 0)" }}
        draggable={false}
      />
      {/* Los controles del comparador, en una sola capa: aparecen juntos con la cortina. */}
      <div data-compare-ui className="pointer-events-none absolute inset-0">
        <span
          ref={tagAfter}
          aria-hidden
          className="absolute top-3 left-3 rounded-[3px] bg-card/90 px-2.5 py-1 text-xs shadow-sm transition-opacity duration-200"
        >
          Después
        </span>
        <span
          ref={tagBefore}
          aria-hidden
          className="absolute top-3 right-3 rounded-[3px] bg-card/90 px-2.5 py-1 text-xs opacity-0 shadow-sm transition-opacity duration-200"
        >
          Antes
        </span>
        <div
          ref={line}
          aria-hidden
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-card shadow-[0_0_4px_rgb(28_26_24/0.45)]"
          style={{ left: "100%" }}
        />
        <button
          ref={grip}
          type="button"
          data-grip
          role="slider"
          aria-label="Comparar con tu foto original"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={100}
          onKeyDown={onKey}
          className="pointer-events-auto absolute top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-card text-ink shadow-[0_6px_16px_-6px_rgb(28_26_24/0.6)]"
          style={{ left: "calc(100% - 24px)" }}
        >
          <ChevronsLeftRight aria-hidden size={20} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
