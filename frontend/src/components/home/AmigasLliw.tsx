"use client";

import Image from "next/image";
import { useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { MessageCircle } from "lucide-react";
import { gsap, MOTION_OK, ScrollTrigger, useGSAP } from "@/lib/motion";

/*
 * Programa de referidos «Amigas Lliw»: la recomendación de una amiga es lo que más influye, así que la
 * sección es una banda de color de lado a lado (el rosa de la foto), con el canto de tijera de zigzag arriba
 * y abajo, dos amigas de traje sujetas con alfileres y un sello que gira.
 *
 * Lo que gana cada una va en un boleto con una línea troquelada al medio, una mitad para cada amiga: al
 * pasar el mouse se insinúa el corte y, al abrir la invitación, se parte en dos («las dos ganan»). La
 * invitación sale por WhatsApp con el nombre de quien recomienda.
 */

const STEPS = [
  "Escribe tu nombre y apellido, y envíale la invitación por WhatsApp.",
  "Tu amiga agenda su cita y concreta su primera prenda.",
  "Cuando ella compre, te escribimos por WhatsApp para darte tu 10 %.",
];

/** Curva de salida fuerte del sitio (--ease-out), para las transiciones de Tailwind. */
const EASE = "ease-[cubic-bezier(0.23,1,0.32,1)]";

/**
 * Nombre y apellido: con el nombre solo, el taller podría confundir a dos clientas que se llaman igual y no
 * sabría a quién darle el 10 %. Devuelve el aviso a mostrar, o "" si está bien.
 */
function nameProblem(name: string) {
  const words = name.trim().split(/\s+/).filter((w) => w.length >= 2);
  if (!words.length) return "Escribe tu nombre y apellido para que podamos darte tu 10 %.";
  if (words.length < 2) return "Agrega tu apellido: así no te confundimos con otra clienta.";
  return "";
}

/** El texto que llega a la amiga, con el nombre de quien la recomienda. */
function invitation(name: string) {
  const site = typeof window === "undefined" ? "" : window.location.origin;
  return (
    "¡Hola! Te recomiendo Lliw Collection, sastrería femenina a medida en Trujillo. " +
    `Haz gratis su test de color: ${site}/test . ` +
    `Di que vas de parte de ${name.trim().replace(/\s+/g, " ")} (Amigas Lliw) y tendrás asesoría prioritaria.`
  );
}

export function AmigasLliw() {
  const root = useRef<HTMLElement>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const id = useId();

  // Las fotos se mueven a distinto ritmo al bajar (la chica más rápido). El sello gira siempre, despacio, y
  // acelera mientras se hace scroll (más rápido cuanto más rápido se baja o se sube); al soltar, vuelve de a
  // poco a su ritmo. Solo gira mientras la sección está en pantalla.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const st = { trigger: root.current, start: "top bottom", end: "bottom top", scrub: 0.6 };
        gsap.fromTo("[data-photo-main]", { y: 40 }, { y: -40, ease: "none", scrollTrigger: st });
        gsap.fromTo("[data-photo-side]", { y: 90, rotation: 9 }, { y: -50, rotation: 4, ease: "none", scrollTrigger: st });

        const seal = root.current?.querySelector("[data-seal]");
        if (!seal) return;
        const BASE = 20; // grados por segundo: una vuelta cada 18 s
        let angle = 0;
        let boost = 0;
        let visible = false;
        const watch = ScrollTrigger.create({
          trigger: root.current,
          start: "top bottom",
          end: "bottom top",
          onToggle: (self) => (visible = self.isActive),
          // La velocidad del scroll (px/s) se vuelve giro extra, con tope para que no se vea frenético.
          onUpdate: (self) => (boost = Math.max(boost, Math.min(420, Math.abs(self.getVelocity()) * 0.18))),
        });
        visible = watch.isActive;
        // Un bucle propio de cuadros: el reloj de GSAP se duerme cuando no hay animaciones y, quieto, el sello
        // se detenía.
        let raf = 0;
        let last = performance.now();
        const spin = (now: number) => {
          const dt = Math.min(200, now - last); // tope: al volver de otra pestaña no da un salto
          last = now;
          if (visible) {
            angle = (angle + ((BASE + boost) * dt) / 1000) % 360;
            boost *= Math.exp(-dt / 450); // el impulso se apaga en medio segundo, más o menos
            gsap.set(seal, { rotation: angle });
          }
          raf = requestAnimationFrame(spin);
        };
        raf = requestAnimationFrame(spin);
        return () => {
          cancelAnimationFrame(raf);
          watch.kill();
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  // Se abre el WhatsApp de la clienta (no el del taller) con el mensaje listo: ella elige a qué amiga enviarlo.
  const invite = (e: FormEvent) => {
    e.preventDefault();
    const problem = nameProblem(name);
    setError(problem);
    if (problem) return void (e.currentTarget as HTMLFormElement).querySelector("input")?.focus();
    window.open(`https://wa.me/?text=${encodeURIComponent(invitation(name))}`, "_blank", "noopener");
    setSent(true);
  };

  // Cada mitad del boleto gira sobre su esquina de abajo, hacia afuera: el corte se abre desde arriba.
  const half = (side: "l" | "r") =>
    `pinked-y relative bg-card px-4 py-5 sm:px-6 transition-[translate,rotate] duration-500 ${EASE} motion-reduce:transition-none ${
      side === "l"
        ? `origin-bottom-left ${sent ? "-translate-x-1 -rotate-2 sm:-translate-x-2 sm:-rotate-3" : "group-hover/ticket:-rotate-1"}`
        : `origin-bottom-right ${sent ? "translate-x-1 rotate-2 sm:translate-x-2 sm:rotate-3" : "group-hover/ticket:rotate-1"}`
    }`;
  const paper = { "--band": "var(--card)", "--z": "5px" } as CSSProperties;

  return (
    <section
      ref={root}
      aria-labelledby="amigas-lliw"
      className="pinked-y relative mt-24 bg-rosa text-ink sm:mt-32"
      style={{ "--band": "var(--rosa)", "--z": "8px" } as CSSProperties}
    >
      {/* El recorte va adentro: los dientes de la banda quedan por fuera del borde y no se cortan. */}
      <div className="overflow-hidden">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-14 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h2 id="amigas-lliw" data-reveal="title" className="text-[clamp(3rem,7.4vw,6.2rem)] leading-[0.92] text-ink">
              Amigas Lliw
            </h2>
            <p data-reveal className="mt-5 max-w-[38ch] text-[1.1rem] leading-relaxed">
              Tu amiga también merece algo hecho a su medida. Recomiéndanos: cuando ella compre, las dos ganan.
            </p>

            {/* El boleto: una mitad para cada una, unidas por la línea troquelada. */}
            <ul
              data-reveal
              aria-label="Lo que gana cada una"
              className="group/ticket mt-10 grid max-w-xl grid-cols-2 drop-shadow-[0_14px_14px_rgb(87_9_26/0.3)]"
            >
              <li className={half("l")} style={paper}>
                {/* La línea troquelada: dentro de la mitad (no como borde) para que los dientes de arriba y de
                    abajo sigan de largo sobre ella, sin dejar un hueco. */}
                <span aria-hidden className="absolute inset-y-0 right-0 border-r-2 border-dashed border-wine/30" />
                <p className="text-sm text-mute">Para ti</p>
                <p className="mt-1 font-display text-[clamp(2.5rem,5vw,3.3rem)] leading-none text-wine">10 %</p>
                <p className="mt-1.5 text-[0.95rem] leading-snug">en tu siguiente prenda</p>
              </li>
              <li className={half("r")} style={paper}>
                <p className="text-sm text-mute">Para tu amiga</p>
                <p className="mt-1.5 font-display text-[clamp(1.5rem,2.7vw,2rem)] leading-[1.05] text-wine">
                  Asesoría prioritaria
                </p>
              </li>
            </ul>

            <ol data-reveal-items className="mt-10 max-w-[46ch] space-y-3">
              {STEPS.map((s, i) => (
                <li key={s} className="grid grid-cols-[2rem_minmax(0,1fr)] items-baseline gap-2">
                  <span aria-hidden className="tabular font-display text-2xl leading-none text-wine">
                    {i + 1}
                  </span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>

            <form data-reveal noValidate onSubmit={invite} className="mt-9 flex max-w-xl flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label htmlFor={`${id}-n`} className="mb-1.5 block text-sm font-medium">
                  Tu nombre y apellido
                </label>
                <input
                  id={`${id}-n`}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value.slice(0, 60));
                    if (error) setError("");
                  }}
                  autoComplete="name"
                  placeholder="Ej.: Andrea Ríos"
                  aria-invalid={!!error || undefined}
                  aria-describedby={`${id}-e ${id}-h`}
                  className="field"
                />
              </div>
              <button
                type="submit"
                className="press inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-[3px] bg-wine px-5 py-2.5 text-[0.95rem] font-medium text-on-wine shadow-[0_8px_18px_-10px_rgb(87_9_26/0.7)] hover:bg-wine-deep"
              >
                <MessageCircle aria-hidden size={18} /> Invitar por WhatsApp
              </button>
            </form>
            {/* El aviso de error o, al abrir WhatsApp, qué sigue. */}
            <p
              id={`${id}-e`}
              aria-live="polite"
              className={`mt-2 min-h-5 max-w-xl text-sm font-medium ${error ? "text-wine-deep" : "text-ink"}`}
            >
              {error || (sent ? "Listo: en tu WhatsApp elige a tu amiga y envíale el mensaje." : "")}
            </p>
            <p id={`${id}-h`} data-reveal className="mt-1 max-w-[52ch] text-sm text-ink/75">
              Se abre tu WhatsApp con el mensaje listo para que elijas a tu amiga. El 10 % se aplica cuando ella
              concreta su compra en el taller.
            </p>
          </div>

          {/* Dos amigas de traje, sujetas con alfileres, y el sello que gira. */}
          <div className="relative mx-auto w-full max-w-[560px] pb-16 sm:pb-20">
            <figure data-photo-main className="relative ml-auto w-[78%] -rotate-2">
              <Pin className="left-1/2 -translate-x-1/2" />
              <div className="overflow-hidden rounded-[3px] shadow-[0_30px_50px_-24px_rgb(87_9_26/0.6)]">
                <Image
                  src="/amigas/amigas-rosa.jpg"
                  alt="Dos amigas sonríen, una con traje rojo y la otra con traje negro"
                  width={1200}
                  height={1799}
                  sizes="(min-width: 1024px) 440px, 78vw"
                  className={`aspect-[4/5] w-full object-cover object-[50%_35%] transition-[scale] duration-700 ${EASE} hover:scale-[1.03] motion-reduce:transition-none`}
                />
              </div>
            </figure>
            <figure data-photo-side className="absolute bottom-0 left-0 w-[46%] rotate-[5deg]">
              <Pin className="right-6" />
              <div className="overflow-hidden rounded-[3px] border-[6px] border-card shadow-[0_24px_40px_-20px_rgb(28_26_24/0.55)]">
                <Image
                  src="/amigas/amigas-naranja.jpg"
                  alt="Dos mujeres con blazers de colores, naranja y lila"
                  width={1200}
                  height={1832}
                  sizes="(min-width: 1024px) 260px, 46vw"
                  className={`aspect-[3/4] w-full object-cover object-[50%_25%] transition-[scale] duration-700 ${EASE} hover:scale-[1.03] motion-reduce:transition-none`}
                />
              </div>
            </figure>
            <Seal />
          </div>
        </div>
      </div>
    </section>
  );
}

/** Alfiler de costura: la cabeza de color y la sombra que deja sobre la foto. */
function Pin({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`absolute -top-2.5 z-10 ${className}`}>
      <span className="block size-5 rounded-full bg-[radial-gradient(circle_at_35%_30%,var(--on-wine-mute),var(--wine)_60%,var(--wine-deep))] shadow-[0_3px_5px_rgb(28_26_24/0.45)]" />
    </span>
  );
}

/** Sello circular con el texto alrededor; gira siempre y acelera con el scroll (ver arriba). */
function Seal() {
  const id = useId().replace(/[^\w-]/g, "");
  return (
    <div
      aria-hidden
      className="absolute top-6 left-[6%] z-10 grid size-28 place-items-center rounded-full bg-wine text-on-wine shadow-[0_14px_28px_-14px_rgb(28_26_24/0.6)] sm:size-32"
    >
      <svg data-seal viewBox="0 0 100 100" className="absolute inset-0 size-full">
        <defs>
          <path id={`seal-${id}`} d="M50,50 m-37,0 a37,37 0 1,1 74,0 a37,37 0 1,1 -74,0" />
        </defs>
        <text className="fill-current text-[11px]" textLength={228} lengthAdjust="spacing">
          <textPath href={`#seal-${id}`} textLength={228} lengthAdjust="spacing">
            Amigas Lliw · las dos ganan ·
          </textPath>
        </text>
      </svg>
      <span className="font-display text-2xl leading-none">10 %</span>
    </div>
  );
}
