"use client";

import { useRef } from "react";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import type { Analysis } from "@/lib/color/analysis";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

if (typeof window !== "undefined") gsap.registerPlugin(DrawSVGPlugin);

/** Contorno cerrado y suave que pasa por los puntos (Catmull-Rom a Bézier). */
function closed(p: [number, number][]) {
  const n = p.length;
  const at = (i: number) => p[(i + n) % n];
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return `${d} Z`;
}

/**
 * «La IA mide tu rostro»: sobre la foto, lo que de verdad hizo el análisis (todo en el celular). Una línea
 * recorre el rostro de la frente al mentón y los puntos de la malla se encienden a su paso; se traza el
 * contorno; aparecen las zonas medidas con el tono de piel que tomó cada una; la malla se retira y quedan
 * las zonas. Una vez por foto, sin frenar nada: las preguntas ya están abajo.
 *
 * Mismo marco 480×640 que el lienzo de la foto. Sin JavaScript o con «reducir movimiento» se ven solo las
 * zonas medidas, como antes.
 */
export function FaceScan({ analysis }: { analysis: Analysis }) {
  const ref = useRef<SVGSVGElement>(null);
  const { spots = [], mesh } = analysis;
  // Ancho del rostro (con un margen) para la línea de lectura.
  const xs = mesh?.oval.map((p) => p[0]) ?? [];
  const box = xs.length ? { x: Math.min(...xs) - 26, w: Math.max(...xs) - Math.min(...xs) + 52 } : null;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        if (!mesh?.oval.length) return; // método del óvalo: solo las zonas, sin malla que mostrar
        const ys = mesh.oval.map((p) => p[1]);
        const top = Math.min(...ys);
        const span = Math.max(1, Math.max(...ys) - top);
        const SCAN = 0.95; // lo que tarda la línea de la frente al mentón
        const tl = gsap.timeline();

        // 1. La línea de lectura baja por el rostro (deja de verse justo al llegar al mentón).
        tl.fromTo("[data-scanline]", { y: top - 12, autoAlpha: 0 }, { y: top + span - 12, autoAlpha: 1, duration: SCAN, ease: "power1.inOut" }, 0)
          .to("[data-scanline]", { autoAlpha: 0, duration: 0.3, ease: "power1.out" }, SCAN - 0.1);

        // 2. Cada punto de la malla se enciende cuando la línea pasa por él (misma curva que la línea).
        const pass = gsap.parseEase("power1.inOut");
        const inv = (v: number) => {
          let lo = 0;
          let hi = 1;
          for (let k = 0; k < 14; k++) {
            const m = (lo + hi) / 2;
            if (pass(m) < v) lo = m;
            else hi = m;
          }
          return lo;
        };
        gsap.utils.toArray<SVGCircleElement>("[data-pt]").forEach((c) => {
          const v = Math.min(1, Math.max(0, (Number(c.getAttribute("cy")) - top) / span));
          tl.fromTo(c, { autoAlpha: 0, scale: 0.2, transformOrigin: "50% 50%" }, { autoAlpha: 0.85, scale: 1, duration: 0.35, ease: "power2.out" }, SCAN * inv(v));
        });

        // 3. El contorno se traza alrededor del rostro, empezando por la frente.
        tl.fromTo("[data-oval]", { drawSVG: "0% 0%", autoAlpha: 1 }, { drawSVG: "0% 100%", duration: 0.9, ease: "power2.inOut" }, 0.15);

        // 4. Las zonas medidas aparecen con su color: primero rápido y luego más espaciadas.
        tl.fromTo(
          "[data-spot]",
          { autoAlpha: 0, scale: 0.35, transformOrigin: "50% 50%" },
          { autoAlpha: 1, scale: 1, duration: 0.55, ease: "expo.out", stagger: { amount: 0.4, ease: "power1.in" } },
          SCAN - 0.05,
        );

        // 5. La malla y el contorno se retiran; quedan las zonas medidas.
        tl.to("[data-pt]", { autoAlpha: 0, duration: 0.7, ease: "power1.inOut" }, 1.75).to(
          "[data-oval]",
          { autoAlpha: 0, duration: 0.7, ease: "power1.inOut" },
          1.85,
        );
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies: [analysis], revertOnUpdate: true },
  );

  return (
    <svg
      ref={ref}
      viewBox="0 0 480 640"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full text-on-wine"
      aria-hidden
    >
      <defs>
        <linearGradient id="scan-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="0.5" stopColor="currentColor" stopOpacity="0.55" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        {/* La línea abarca solo el ancho del rostro y se desvanece en sus puntas. */}
        <linearGradient id="scan-ends" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="0.18" stopColor="white" stopOpacity="1" />
          <stop offset="0.82" stopColor="white" stopOpacity="1" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        {box && (
          <mask id="scan-fade" maskUnits="userSpaceOnUse" x={box.x} y="0" width={box.w} height="640">
            <rect x={box.x} y="0" width={box.w} height="640" fill="url(#scan-ends)" />
          </mask>
        )}
      </defs>
      {mesh && box && (
        <>
          <g data-scanline mask="url(#scan-fade)" style={{ visibility: "hidden" }}>
            <rect x={box.x} y="0" width={box.w} height="24" fill="url(#scan-glow)" />
            <rect x={box.x} y="11.5" width={box.w} height="1" fill="currentColor" opacity="0.9" />
          </g>
          {mesh.pts.map(([x, y], i) => (
            <circle key={i} data-pt cx={x} cy={y} r={1.6} fill="currentColor" style={{ visibility: "hidden" }} />
          ))}
          <path
            data-oval
            d={closed(mesh.oval)}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeOpacity={0.9}
            style={{ visibility: "hidden" }}
          />
        </>
      )}
      {spots.map((p, i) => (
        <circle key={i} data-spot cx={p.x} cy={p.y} r={p.r + 3} fill={p.hex} stroke="currentColor" strokeWidth={2} />
      ))}
    </svg>
  );
}
