"use client";

import { useRef } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/**
 * Una frase grande que se tiñe palabra por palabra mientras se lee al hacer scroll (como el hilo que
 * entra en la tela). Sin JavaScript o con «reducir movimiento», la frase se ve entera en tinta.
 */
export function InkStatement({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const words = ref.current?.querySelectorAll("[data-w]");
        if (!words?.length) return;
        // GSAP no mezcla colores escritos como var(--…): pasaba por tonos casi blancos. Se leen los valores
        // reales; el gris de partida mantiene 3,2:1 sobre la cartulina, así ninguna palabra se pierde.
        const css = getComputedStyle(document.documentElement);
        const from = css.getPropertyValue("--line-strong").trim() || "#7d786f";
        const to = css.getPropertyValue("--ink").trim() || "#1c1a18";
        gsap.fromTo(
          words,
          { color: from },
          {
            color: to,
            ease: "none",
            stagger: 0.12,
            scrollTrigger: { trigger: ref.current, start: "top 85%", end: "bottom 40%", scrub: 0.4 },
          },
        );
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <p ref={ref} className={className}>
      {text.split(" ").map((w, i) => (
        <span key={i} data-w>
          {w}{" "}
        </span>
      ))}
    </p>
  );
}
