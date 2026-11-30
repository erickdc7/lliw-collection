"use client";

import { useRef, type CSSProperties } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/** Tramo de cinta que existe (en cm): de sobra para todo el recorrido en cualquier ancho. */
const FROM = 350;
const TO = 432;
const SPAN = TO - FROM;
/** La cifra que marca la tiza. */
const MARK = 404;
/** Cuánto corre la cinta al cargar (cm): pasa por 372, 373… y frena en 404. */
const RUN = 32;
/** Alto de la cinta en cm (con 1 cm = --cm px). */
const TH = 2.2;
/** Redondeo a milésimas: las medidas calculadas salen limpias en el HTML. */
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Radio del carrete, en cm: un rollo de cinta enrollada (un poco más de tres cuartos del alto de la cinta). */
const COIL = 1.72;

/** Marcas de la cinta como un solo trazo por tipo (mm, medio cm, cm), en cm. */
function ticks() {
  let mm = "";
  let half = "";
  let cm = "";
  for (let i = 0; i <= SPAN * 10; i++) {
    const x = Math.round((i / 10) * 1000) / 1000;
    if (i % 10 === 0) cm += `M${x} 0v0.72M${x} ${TH}v-0.34`;
    else if (i % 5 === 0) half += `M${x} 0v0.5M${x} ${TH}v-0.24`;
    else mm += `M${x} 0v0.3M${x} ${TH}v-0.14`;
  }
  return { mm, half, cm };
}
const TICKS = ticks();
const NUMBERS = Array.from({ length: SPAN + 1 }, (_, i) => FROM + i);

/**
 * La página que no existe, medida en el taller: una cinta de sastre sale de su carrete, corre bajo el
 * jaboncillo (la tiza triangular del sastre) y frena justo en 404; el carrete gira con ella y la tiza marca
 * la cifra. Es el único movimiento de la página. Sin JavaScript o con «reducir movimiento», la cinta ya está
 * en 404 (todo se posiciona con CSS; GSAP solo parte desde atrás).
 */
export function MissingTape() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const el = root.current;
      if (!el || !matchMedia(MOTION_OK).matches) return;
      const q = gsap.utils.selector(el);
      const [strip] = q("[data-tape-strip]");
      const [coil] = q("[data-coil]");
      const [chalk] = q("[data-chalk]");
      const [mark] = q("[data-chalk-mark]");
      const [num] = q("[data-cm-mark]");
      const cm = strip.getBoundingClientRect().width / SPAN;
      const run = RUN * cm;
      const radius = COIL * cm;

      // GSAP toma el relevo del estado inicial que puso el CSS (la cinta corrida, la tiza sin marcar).
      gsap.set(strip, { x: run });
      gsap.set(mark, { scaleY: 0, transformOrigin: "50% 0%" });
      gsap.set(num, { fill: "var(--tape-ink)" });
      el.dataset.armed = "";

      // El carrete suelta tanta cinta como la que corre: gira lo recorrido dividido por su radio.
      const spin = () => gsap.set(coil, { rotation: ((run - Number(gsap.getProperty(strip, "x"))) / radius) * (180 / Math.PI) });
      gsap
        .timeline({ delay: 0.25, onUpdate: spin })
        // Sale rápido, como un tirón, y frena pasándose apenas de la marca…
        .to(strip, { x: -0.16 * cm, duration: 1.45, ease: "power3.out" })
        // …y vuelve a asentarse en 404.
        .to(strip, { x: 0, duration: 0.45, ease: "power2.inOut" })
        // La tiza presiona y marca la cifra.
        .to(chalk, { y: 4, duration: 0.12, ease: "power2.out" }, "-=0.12")
        .to(mark, { scaleY: 1, duration: 0.28, ease: "power2.out" }, "<0.06")
        .to(num, { fill: "var(--wine)", duration: 0.3, ease: "none" }, "<")
        .to(chalk, { y: 0, duration: 0.35, ease: "power2.out" }, "<0.1");
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      data-tape
      role="img"
      aria-label={`Cinta métrica de sastre que marca ${MARK} centímetros`}
      className="relative"
      style={
        {
          // 1 cm de cinta: crece con el ancho del contenedor; en el celular se ven unos 11 cm, en escritorio ~20.
          "--cm": "clamp(30px, 5cqw, 60px)",
          "--run": RUN,
          // Dónde está la tiza, desde la izquierda de la cinta.
          "--at": "36%",
          height: `calc(${r3(TH + 1.1)} * var(--cm))`,
        } as CSSProperties
      }
    >
      {/* Ventana de la cinta: se desvanece a la izquierda (la cinta sigue más allá) y llega hasta el carrete. */}
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 overflow-hidden"
        style={{
          height: `calc(${TH} * var(--cm) + 6px)`,
          maskImage: "linear-gradient(to right, transparent, black 7%)",
          paddingBottom: 6,
        }}
      >
        <svg
          data-tape-strip
          viewBox={`0 0 ${SPAN} ${TH}`}
          className="absolute top-0 drop-shadow-[0_2px_2px_rgb(28_26_24/0.25)]"
          style={{
            width: `calc(${SPAN} * var(--cm))`,
            height: `calc(${TH} * var(--cm))`,
            left: `calc(var(--at) - ${MARK - FROM} * var(--cm))`,
          }}
        >
          <rect width={SPAN} height={TH} fill="var(--tape)" />
          {/* Ribete de la cinta, arriba y abajo. */}
          <path d={`M0 0.02H${SPAN}M0 ${r3(TH - 0.02)}H${SPAN}`} stroke="var(--tape-ink)" strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d={TICKS.mm} stroke="var(--tape-ink)" strokeOpacity={0.55} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d={TICKS.half} stroke="var(--tape-ink)" strokeOpacity={0.8} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d={TICKS.cm} stroke="var(--tape-ink)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
          {NUMBERS.map((n) => (
            <text
              key={n}
              x={n - FROM}
              y={1.3}
              textAnchor="middle"
              fontSize={n === MARK ? 0.5 : 0.42}
              fontWeight={n === MARK ? 600 : 500}
              className="font-sans"
              style={{ fontVariantNumeric: "tabular-nums" }}
              fill={n === MARK ? "var(--wine)" : "var(--tape-ink)"}
              {...(n === MARK ? { "data-cm-mark": "" } : {})}
            >
              {n}
            </text>
          ))}
        </svg>
        {/* La marca de tiza sobre la cifra. */}
        <span
          data-chalk-mark
          className="absolute top-0 w-[3px] -translate-x-1/2 rounded-full bg-wine/85"
          style={{ left: "var(--at)", height: `calc(${r3(TH * 0.42)} * var(--cm))` }}
        />
      </div>

      {/* Jaboncillo de sastre: el triángulo de tiza con que se marca la tela, apuntando a la cifra. */}
      <svg
        data-chalk
        aria-hidden
        viewBox="-0.6 -0.05 1.2 1"
        className="absolute top-0 -translate-x-1/2 drop-shadow-[0_2px_2px_rgb(28_26_24/0.3)]"
        style={{ left: "var(--at)", width: "calc(1.15 * var(--cm))", height: "calc(0.96 * var(--cm))" }}
      >
        <path d="M-0.48 0.04H0.48L0 0.86Z" fill="var(--wine)" stroke="var(--wine)" strokeWidth={0.12} strokeLinejoin="round" />
        {/* El borde gastado de la tiza, un poco más claro. */}
        <path d="M-0.36 0.1H0.36" stroke="var(--on-wine-mute)" strokeOpacity={0.55} strokeWidth={0.05} strokeLinecap="round" />
      </svg>

      {/* Carrete: la cinta enrollada, que gira mientras la cinta sale. */}
      <svg
        data-coil
        aria-hidden
        viewBox="-1 -1 2 2"
        className="absolute right-0 drop-shadow-[0_3px_4px_rgb(28_26_24/0.3)]"
        style={{
          width: `calc(${r3(COIL * 2)} * var(--cm))`,
          height: `calc(${r3(COIL * 2)} * var(--cm))`,
          bottom: `calc(${r3(TH / 2 - COIL)} * var(--cm) + 6px)`,
        }}
      >
        <circle r={1} fill="var(--tape)" />
        {[0.9, 0.78, 0.66, 0.54, 0.44].map((r) => (
          <circle key={r} r={r} fill="none" stroke="var(--tape-ink)" strokeOpacity={0.22} strokeWidth={0.02} />
        ))}
        {/* Marcas de la vuelta de afuera: dejan ver que el carrete gira. */}
        {Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2;
          const l = i % 6 === 0 ? 0.86 : 0.92;
          // Redondeado: el servidor y el navegador no dan el mismo último decimal de un coseno, y React
          // avisaba que el HTML no coincidía.
          return (
            <line
              key={i}
              x1={r3(Math.cos(a) * l)}
              y1={r3(Math.sin(a) * l)}
              x2={r3(Math.cos(a))}
              y2={r3(Math.sin(a))}
              stroke="var(--tape-ink)"
              strokeWidth={i % 6 === 0 ? 0.035 : 0.02}
            />
          );
        })}
        <circle r={0.3} fill="var(--cover)" />
        <circle r={0.12} fill="var(--paper)" />
      </svg>
    </div>
  );
}
