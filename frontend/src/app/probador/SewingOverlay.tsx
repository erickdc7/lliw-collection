"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "@/lib/motion";

/**
 * Lo que tarda la prueba, en segundos: un minuto, y un poco más por cada prenda extra (con OpenAI todo el
 * look va en una sola llamada; el texto dice «uno o dos minutos»).
 */
const expected = (total: number) => 60 + 15 * (total - 1);

/** Hasta dónde corre la aguja rápido, dónde ya va a ritmo normal y dónde empieza a esperar al resultado. */
const FAST_TO = 0.62;
const NORMAL_FROM = 0.7;
const NORMAL_TO = 0.93;
const CAP = 0.97;

/**
 * Avance estimado según el tiempo, en tres ritmos:
 * - rápido hasta el 62 % (la sexta parte del tiempo estimado), para que se note que empezó a coser;
 * - frena suave hasta el 70 %, donde queda a un ritmo normal y parejo, hasta el 93 % hacia el final del
 *   tiempo estimado;
 * - si la IA tarda más, sigue cada vez más despacio sin llegar al final.
 * Nunca finge haber terminado: el último tramo lo cose el resultado cuando llega.
 */
function estimate(t: number, total: number) {
  const E = expected(total);
  const fast = E / 6;
  const v1 = FAST_TO / fast;
  const normal = 0.75 * E;
  const v2 = (NORMAL_TO - NORMAL_FROM) / normal;
  // La frenada: la velocidad baja en línea recta de v1 a v2, justo lo necesario para llegar al 70 %.
  const brake = (2 * (NORMAL_FROM - FAST_TO)) / (v1 + v2);
  if (t < fast) return v1 * t;
  if (t < fast + brake) {
    const s = t - fast;
    return FAST_TO + v1 * s + ((v2 - v1) * s * s) / (2 * brake);
  }
  if (t < fast + brake + normal) return NORMAL_FROM + v2 * (t - fast - brake);
  // Empieza al mismo ritmo normal y se va frenando hacia el 97 %.
  const tau = (CAP - NORMAL_TO) / v2;
  return NORMAL_TO + (CAP - NORMAL_TO) * (1 - Math.exp(-(t - fast - brake - normal) / tau));
}

/** Rectángulo redondeado empezando arriba al centro, en sentido horario. */
function seamPath(w: number, h: number, inset = 14, r = 20) {
  const x0 = inset;
  const y0 = inset;
  const x1 = w - inset;
  const y1 = h - inset;
  const cx = w / 2;
  return [
    `M${cx},${y0}`,
    `H${x1 - r}`,
    `A${r},${r} 0 0 1 ${x1},${y0 + r}`,
    `V${y1 - r}`,
    `A${r},${r} 0 0 1 ${x1 - r},${y1}`,
    `H${x0 + r}`,
    `A${r},${r} 0 0 1 ${x0},${y1 - r}`,
    `V${y0 + r}`,
    `A${r},${r} 0 0 1 ${x0 + r},${y0}`,
    `Z`,
  ].join(" ");
}

/**
 * «Cosiendo tu prenda»: mientras la IA trabaja, una aguja cose un pespunte alrededor de la foto al ritmo
 * del tiempo estimado. Cuando llega el resultado (`done`), cose el tramo que falta, la capa se va y
 * avisa con `onFinished` para que se descubra la foto con la prenda. Con «reducir movimiento» el
 * pespunte avanza igual (es el progreso), pero sin la aguja.
 */
export function SewingOverlay({
  total,
  done,
  onFinished,
  onCancel,
}: {
  /** Cuántas prendas van en la prueba (todas en una sola llamada a la IA). */
  total: number;
  done: boolean;
  onFinished: () => void;
  onCancel: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const mask = useRef<SVGPathElement>(null);
  const needle = useRef<SVGGElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const progress = useRef({ p: 0 });
  const started = useRef(0);
  const finished = useRef(onFinished);
  useEffect(() => {
    finished.current = onFinished;
  }, [onFinished]);

  // El marco de la foto cambia de tamaño con la pantalla: el pespunte lo sigue.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Dibuja el avance: la máscara descubre las puntadas y la aguja va en la punta, mirando hacia adelante.
  const paint = () => {
    const m = mask.current;
    if (!m) return;
    const len = m.getTotalLength();
    const p = Math.min(1, progress.current.p);
    m.style.strokeDasharray = `${len} ${len}`;
    m.style.strokeDashoffset = `${len * (1 - p)}`;
    const n = needle.current;
    if (!n) return;
    const at = m.getPointAtLength(len * p);
    const ahead = m.getPointAtLength(Math.min(len, len * p + 1));
    const deg = (Math.atan2(ahead.y - at.y, ahead.x - at.x) * 180) / Math.PI;
    n.setAttribute("transform", `translate(${at.x} ${at.y}) rotate(${deg})`);
  };

  // Mientras no hay resultado, el avance lo marca el reloj (cuadro a cuadro, sin re-render de React).
  useEffect(() => {
    if (!size || done) return;
    if (!started.current) started.current = performance.now();
    const tick = () => {
      progress.current.p = estimate((performance.now() - started.current) / 1000, total);
      paint();
    };
    tick();
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [size, done, total]);

  // Llegó el resultado: se cose lo que falta, la aguja sale y la capa se va.
  useEffect(() => {
    if (!done || !size) return;
    const tl = gsap.timeline({ onComplete: () => finished.current() });
    tl.to(progress.current, { p: 1, duration: 0.6, ease: "power2.inOut", onUpdate: paint })
      .to(needle.current, { autoAlpha: 0, duration: 0.2, ease: "power1.out" }, 0.5)
      .to(root.current, { autoAlpha: 0, duration: 0.35, ease: "power1.out" }, 0.62);
    return () => {
      tl.kill();
    };
  }, [done, size]);

  return (
    <div ref={root} role="status" className="absolute inset-0">
      {size && (
        <svg
          width={size.w}
          height={size.h}
          // Encima del degradado del texto (la aguja pasa también por abajo) y con sombra para leerse en fotos claras.
          className="pointer-events-none absolute inset-0 z-10 text-on-wine drop-shadow-[0_0_2px_rgb(28_26_24/0.75)]"
          aria-hidden
        >
          <defs>
            <mask id="seam-sewn" maskUnits="userSpaceOnUse" x="0" y="0" width={size.w} height={size.h}>
              <path ref={mask} d={seamPath(size.w, size.h)} fill="none" stroke="white" strokeWidth={10} />
            </mask>
          </defs>
          {/* Dónde irá la costura (tenue) y las puntadas ya cosidas. */}
          <path d={seamPath(size.w, size.h)} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.2} strokeDasharray="2 7" />
          <path
            d={seamPath(size.w, size.h)}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeDasharray="10 7"
            mask="url(#seam-sewn)"
          />
          {/* La aguja, con la punta hacia adelante y su ojo (el grupo de afuera la ubica; el de adentro, su tamaño). */}
          <g ref={needle} className="motion-reduce:hidden">
            <path
              transform="scale(1.6)"
              d="M-16,-1.7 C-11,-2.4 6,-1.3 15,0 C6,1.3 -11,2.4 -16,1.7 C-18.2,1.4 -18.2,-1.4 -16,-1.7 Z M-14.6,-0.55 L-10.8,-0.5 L-10.8,0.5 L-14.6,0.55 Z"
              fill="currentColor"
              fillRule="evenodd"
            />
          </g>
        </svg>
      )}
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1.5 bg-gradient-to-t from-wine-deep/85 via-wine-deep/30 to-transparent px-6 pt-16 pb-6 text-center text-on-wine">
        <p className="font-medium">
          {total > 1 ? `Cosiendo tus ${total} prendas…` : "Cosiendo tu prenda…"}
        </p>
        <p className="text-sm text-on-wine-mute">Puede tardar uno o dos minutos.</p>
        {!done && (
          <button
            type="button"
            onClick={onCancel}
            className="press mt-1 min-h-10 rounded-[3px] border border-on-wine/40 px-4 py-1.5 text-sm hover:bg-white/10"
          >
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}
