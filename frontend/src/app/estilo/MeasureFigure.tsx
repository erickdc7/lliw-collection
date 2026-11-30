"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { SILHOUETTES, type SilhouetteKey } from "@/lib/data";
import { gsap, useGSAP } from "@/lib/motion";

type Line = [y: number, left: number, right: number];

/**
 * Hombros, cintura y cadera de cada silueta, medidos sobre el contorno (canal alfa) de /siluetas/*.webp, en
 * px de la imagen (800 de alto). Hombros: la fila en que el contorno llega al 95 % de su ancho bajo la
 * axila. Cintura: el torso más angosto. Cadera: el más ancho entre la cintura y la entrepierna.
 */
const BODY: Record<SilhouetteKey, { w: number; hombros: Line; cintura: Line; cadera: Line }> = {
  reloj: { w: 321, hombros: [165, 65, 255], cintura: [275, 112, 208], cadera: [396, 77, 243] },
  pera: { w: 325, hombros: [168, 67, 257], cintura: [270, 112, 212], cadera: [385, 67, 257] },
  rect: { w: 326, hombros: [170, 68, 257], cintura: [275, 106, 219], cadera: [387, 78, 247] },
  manz: { w: 335, hombros: [165, 67, 267], cintura: [261, 104, 230], cadera: [387, 77, 257] },
  inv: { w: 331, hombros: [167, 61, 269], cintura: [281, 111, 219], cadera: [393, 87, 243] },
};
const KEYS = Object.keys(BODY) as SilhouetteKey[];
const PARTS = [
  ["hombros", "Hombros"],
  ["cintura", "Cintura"],
  ["cadera", "Cadera"],
] as const;

/** Recorte de la imagen: del cuello al muslo (filas) y 250 px centrados en la figura. */
const Y0 = 100;
const Y1 = 460;
const SPAN = 250;
/** Alto de la ficha y ancho del recorte en pantalla (px). */
const H = 260;
const BOX = Math.round((SPAN / (Y1 - Y0)) * H);
/** Dónde empiezan los nombres, a la derecha de la figura. */
const LABEL_X = BOX + 26;
/** Ancho total de la ficha: la figura, la línea guía y el nombre más largo («Hombros»). */
const WIDTH = LABEL_X + 76;
const TAPE = 9;

/** Cada medida en px de la ficha: la fila y los dos bordes del cuerpo. */
function geometry(k: SilhouetteKey) {
  const b = BODY[k];
  const x0 = b.w / 2 - SPAN / 2;
  return PARTS.map(([part]) => {
    const [y, l, r] = b[part];
    return { y: ((y - Y0) / (Y1 - Y0)) * H, l: ((l - x0) / SPAN) * BOX, r: ((r - x0) / SPAN) * BOX };
  });
}
type Geo = ReturnType<typeof geometry>[number];

// Un decimal y sin ceros al final: con «50.0px» GSAP no interpola el recorte y la cinta salta de golpe.
const px = (v: number) => `${Math.round(v * 10) / 10}px`;
// La cinta cubre todo el ancho del recorte y un recorte (clip-path) deja ver solo el tramo del cuerpo:
// así las marcas no se estiran al cambiar de ancho y no se anima nada que mueva el diseño.
const tapeClip = (p: Geo) => `inset(-3px ${px(BOX - p.r - 1)} -3px ${px(p.l - 1)})`;
const tapeShut = (p: Geo) => {
  const c = (p.l + p.r) / 2;
  return `inset(-3px ${px(BOX - c)} -3px ${px(c)})`;
};
// La línea guía va del borde del cuerpo al nombre.
const LINE_W = LABEL_X - 6;
const lineClip = (p: Geo) => `inset(-1px 0px -1px ${px(p.r + 5)})`;
const lineShut = (p: Geo) => `inset(-1px ${px(LINE_W - p.r - 5)} -1px ${px(p.r + 5)})`;

/**
 * La silueta medida: una cinta métrica rodea los hombros, la cintura y la cadera, cada una con su nombre.
 * La primera vez que se ve, las cintas se ciñen una tras otra desde el centro del cuerpo hacia los
 * costados. Al cambiar de silueta, la figura se funde con la nueva y las cintas se ajustan a sus anchos:
 * se ve, sin palabras, qué cambia de una silueta a otra.
 */
export function MeasureFigure({ silhouette, className = "" }: { silhouette: SilhouetteKey; className?: string }) {
  const root = useRef<HTMLElement>(null);
  const shown = useRef<SilhouetteKey | null>(null);
  const entered = useRef(false);
  const waiting = useRef(false);

  useGSAP(
    (_, contextSafe) => {
      const el = root.current;
      if (!el || !contextSafe) return;
      const q = gsap.utils.selector(el);
      const tapes = q("[data-tape]");
      const lines = q("[data-leader]");
      const labels = q("[data-label]");
      const img = (k: SilhouetteKey) => q(`[data-sil="${k}"]`);
      const g = geometry(silhouette);
      const before = shown.current;
      shown.current = silhouette;

      const settle = () => {
        gsap.set(q("[data-sil]"), { opacity: 0 });
        gsap.set(img(silhouette), { opacity: 1 });
        g.forEach((p, i) => {
          gsap.set(tapes[i], { y: p.y - TAPE / 2, clipPath: tapeClip(p) });
          gsap.set(lines[i], { y: p.y, clipPath: lineClip(p) });
          gsap.set(labels[i], { y: p.y, autoAlpha: 1, x: 0 });
        });
      };

      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        entered.current = true;
        settle();
        return;
      }

      // Cambio de silueta con la ficha ya a la vista: la figura se funde y las cintas se reajustan.
      if (before && before !== silhouette && entered.current) {
        const figs = q("[data-sil]");
        const old = figs.filter((f) => (f as HTMLElement).dataset.sil !== silhouette);
        gsap.killTweensOf([...tapes, ...lines, ...labels, ...figs]);
        const tl = gsap.timeline({ defaults: { duration: 0.6, ease: "power2.inOut" } });
        // La nueva entra encima y la anterior se va un instante después: el cuerpo nunca se ve transparente.
        gsap.set(figs, { zIndex: 0 });
        tl.set(img(silhouette), { zIndex: 1 }, 0)
          .to(img(silhouette), { opacity: 1, duration: 0.35, ease: "power1.inOut" }, 0)
          .to(old, { opacity: 0, duration: 0.35, ease: "power1.inOut" }, 0.12);
        g.forEach((p, i) => {
          const at = i * 0.04;
          tl.to(tapes[i], { y: p.y - TAPE / 2, clipPath: tapeClip(p) }, at)
            .to(lines[i], { y: p.y, clipPath: lineClip(p) }, at)
            .to(labels[i], { y: p.y, autoAlpha: 1, x: 0 }, at);
        });
        return;
      }
      if (entered.current) return settle();

      // Primera vez: todo listo para ceñirse y la entrada corre cuando la ficha llega a la pantalla.
      gsap.set(q("[data-sil]"), { opacity: 0 });
      gsap.set(img(silhouette), { opacity: 1 });
      g.forEach((p, i) => {
        gsap.set(tapes[i], { y: p.y - TAPE / 2, clipPath: tapeShut(p) });
        gsap.set(lines[i], { y: p.y, clipPath: lineShut(p) });
        gsap.set(labels[i], { y: p.y, autoAlpha: 0, x: -6 });
      });
      if (waiting.current) return; // ya hay una espera en curso (la entrada mide la silueta del momento)

      const enter = contextSafe(() => {
        entered.current = true;
        const now = geometry(shown.current ?? silhouette);
        const tl = gsap.timeline({ delay: 0.15 });
        now.forEach((p, i) => {
          const at = i * 0.16;
          tl.fromTo(tapes[i], { clipPath: tapeShut(p) }, { clipPath: tapeClip(p), duration: 0.8, ease: "power3.inOut" }, at)
            .fromTo(lines[i], { clipPath: lineShut(p) }, { clipPath: lineClip(p), duration: 0.45, ease: "power2.out" }, at + 0.5)
            .fromTo(labels[i], { autoAlpha: 0, x: -6 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: "power2.out" }, at + 0.68);
        });
      });
      const io = new IntersectionObserver(
        ([e]) => {
          if (!e.isIntersecting) return;
          io.disconnect();
          waiting.current = false;
          enter();
        },
        { rootMargin: "0px 0px -15% 0px" },
      );
      io.observe(el);
      waiting.current = true;
      return () => {
        io.disconnect();
        waiting.current = false;
      };
    },
    { scope: root, dependencies: [silhouette] },
  );

  // En un celular angosto (320–360 px) la ficha no cabe: se achica entera, en vez de recalcular las medidas.
  const wrap = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setFit(Math.min(1, e.contentRect.width / WIDTH)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const name = SILHOUETTES[silhouette].name.toLowerCase();
  return (
    <div ref={wrap} className={className} style={{ height: H * fit }}>
      <figure
        ref={root}
        role="img"
        aria-label={`Silueta ${name} con una cinta métrica en los hombros, la cintura y la cadera`}
        className="relative origin-top-left"
        style={{ width: WIDTH, height: H, transform: fit < 1 ? `scale(${fit})` : undefined }}
      >
        {/* isolate: el orden de las figuras al fundirse queda adentro y las cintas siempre encima. */}
        {/* El recorte se desvanece arriba (cuello) y abajo (muslos) en vez de cortarse en seco. */}
        <div
          className="absolute inset-y-0 left-0 isolate overflow-hidden"
          style={{ width: BOX, maskImage: "linear-gradient(to bottom, transparent, black 9%, black 87%, transparent)" }}
        >
          {KEYS.map((k) => {
            const b = BODY[k];
            const scale = BOX / SPAN;
            return (
              <Image
                key={k}
                data-sil={k}
                src={`/siluetas/${k}.webp`}
                alt=""
                width={330}
                height={800}
                // La opacidad la maneja GSAP (para el fundido): todas parten ocultas.
                className="absolute max-w-none opacity-0"
                style={{
                  width: b.w * scale,
                  height: 800 * scale,
                  left: -(b.w / 2 - SPAN / 2) * scale,
                  top: -Y0 * scale,
                }}
              />
            );
          })}
          {PARTS.map(([part]) => (
            <span key={part} data-tape className="tape-h absolute inset-x-0 top-0 z-10" style={{ height: TAPE }} />
          ))}
        </div>
        {PARTS.map(([part]) => (
          <span key={part} data-leader className="absolute top-0 left-0 h-px bg-line-strong" style={{ width: LINE_W }} />
        ))}
        {PARTS.map(([part, label]) => (
          <span
            key={part}
            data-label
            className="absolute top-0 -mt-[0.7em] text-sm leading-[1.4] text-ink"
            style={{ left: LABEL_X }}
          >
            {label}
          </span>
        ))}
      </figure>
    </div>
  );
}
