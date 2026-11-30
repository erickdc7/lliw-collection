"use client";

import { useId, useRef, type ReactNode } from "react";
import { gsap, useGSAP } from "@/lib/motion";

/** La aguja entra un poco antes del inicio de la costura y sale un poco después del final. */
const LEAD = 10;
const TRAIL = 20;
/** Velocidad media de la aguja (px por segundo), con un tiempo mínimo y máximo por costura. */
const SPEED = 640;
/** Arranca y frena suave, con un ritmo parejo al medio (como una máquina de coser). */
const EASE = "sine.inOut";

/**
 * Una costura: la línea de unión, tenue, y encima el pespunte vino que la aguja va dejando. Va en el
 * borde de arriba del bloque que la contiene (que debe tener `data-stitch` y posición relativa).
 */
export function Seam() {
  const steel = `steel${useId().replace(/[^\w-]/g, "")}`;
  return (
    <span data-seam aria-hidden className="pointer-events-none absolute inset-x-0 top-0">
      <span className="absolute inset-x-0 -top-[0.5px] h-px bg-line" />
      <span data-seam-sewn className="seam-stitch absolute inset-x-0 -top-px h-[2px] text-wine" />
      {/* La aguja, de acero, con la punta justo en el borde derecho de su caja: ahí va la puntada. */}
      <span data-needle className="invisible absolute top-0 left-0">
        <svg
          viewBox="-19 -3.2 34 6.4"
          width="51"
          height="9.6"
          className="absolute top-0 right-0 -translate-y-1/2 overflow-visible drop-shadow-[0_1px_1px_rgb(28_26_24/0.3)]"
        >
          <defs>
            <linearGradient id={steel} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--silver-hi)" }} />
              <stop offset="0.55" style={{ stopColor: "var(--silver)" }} />
              <stop offset="1" style={{ stopColor: "var(--silver-lo)" }} />
            </linearGradient>
          </defs>
          <path
            d="M-16,-1.7 C-11,-2.4 6,-1.3 15,0 C6,1.3 -11,2.4 -16,1.7 C-18.2,1.4 -18.2,-1.4 -16,-1.7 Z M-14.6,-0.55 L-10.8,-0.5 L-10.8,0.5 L-14.6,0.55 Z"
            fill={`url(#${steel})`}
            fillRule="evenodd"
            style={{ stroke: "var(--silver-lo)" }}
            strokeWidth={0.35}
          />
        </svg>
      </span>
    </span>
  );
}

/**
 * Pasos cosidos: cuando cada bloque con `data-stitch` llega a la pantalla, una aguja cose su costura de
 * izquierda a derecha y lo que hay debajo (`data-stitch-in`) aparece a medida que la aguja pasa por
 * encima. Una sola vez por bloque. Sin JavaScript o con «reducir movimiento», todo se ve cosido y quieto.
 */
export function Stitched({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    (_, contextSafe) => {
      const html = document.documentElement;
      if (!contextSafe || html.classList.contains("reveal-off")) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      // Cuándo llega la punta a una fracción del recorrido (la inversa de la curva, por bisección).
      const curve = gsap.parseEase(EASE);
      const inv = (v: number) => {
        let lo = 0;
        let hi = 1;
        for (let k = 0; k < 14; k++) {
          const m = (lo + hi) / 2;
          if (curve(m) < Math.min(1, Math.max(0, v))) lo = m;
          else hi = m;
        }
        return lo;
      };

      const sew = contextSafe((el: HTMLElement, delay: number) => {
        const seam = el.querySelector<HTMLElement>("[data-seam]");
        const sewn = el.querySelector<HTMLElement>("[data-seam-sewn]");
        const needle = el.querySelector<HTMLElement>("[data-needle]");
        const body = needle?.querySelector("svg");
        if (!seam || !sewn || !needle || !body) return;
        const box = seam.getBoundingClientRect();
        const w = Math.max(1, box.width);
        const run = w + LEAD + TRAIL;
        const T = gsap.utils.clamp(0.9, 1.35, run / SPEED);
        const reach = (x: number) => T * inv((x + LEAD) / run);

        const tip = { x: -LEAD };
        const paint = () => {
          needle.style.transform = `translate3d(${tip.x.toFixed(2)}px,0,0)`;
          const cut = 100 - Math.min(100, Math.max(0, (tip.x / w) * 100));
          sewn.style.clipPath = `inset(-2px ${cut.toFixed(3)}% -2px 0)`;
        };
        const items = gsap.utils.toArray<HTMLElement>(el.querySelectorAll("[data-stitch-in]"));

        const tl = gsap.timeline({
          delay,
          onComplete: () => {
            el.dataset.stitched = "";
            gsap.set([sewn, needle, body, ...items], { clearProps: "all" });
          },
        });
        // La aguja recorre la costura y deja las puntadas justo detrás de su punta.
        tl.fromTo(tip, { x: -LEAD }, { x: w + TRAIL, duration: T, ease: EASE, onUpdate: paint }, 0)
          .fromTo(needle, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: "power1.out" }, 0)
          // Al final se levanta de la tela (la punta sube) y se va.
          .to(body, { rotation: -14, transformOrigin: "0% 50%", duration: 0.32, ease: "power1.in" }, T - 0.32)
          .to(needle, { autoAlpha: 0, duration: 0.26, ease: "power1.in" }, T - 0.26);

        // Lo de abajo aparece cuando la aguja pasa por encima. Lo que está en la misma columna (todo, en el
        // celular) sale en orden de lectura, un instante después de lo anterior.
        let at = 0;
        items.forEach((it, i) => {
          const x = it.getBoundingClientRect().left - box.left;
          at = Math.max(reach(x) + 0.04, i ? at + 0.07 : 0);
          tl.fromTo(it, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, at);
        });
      });

      const io = new IntersectionObserver(
        (entries) => {
          entries
            .filter((e) => e.isIntersecting)
            .map((e) => e.target as HTMLElement)
            .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
            .forEach((el, i) => {
              io.unobserve(el);
              sew(el, i * 0.3); // si entran varios a la vez, uno tras otro
            });
        },
        { rootMargin: "0px 0px -12% 0px" },
      );

      const start = () =>
        root.current?.querySelectorAll<HTMLElement>("[data-stitch]:not([data-stitched])").forEach((el) => io.observe(el));
      // En la portada, con la animación del logo, se espera a que se levante la cartulina.
      const waiting = html.dataset.intro === "on";
      if (waiting) window.addEventListener("lliw:intro-exit", start, { once: true });
      else start();

      return () => {
        window.removeEventListener("lliw:intro-exit", start);
        io.disconnect();
      };
    },
    { scope: root },
  );

  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
