"use client";

import { Fragment, useRef } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/*
 * La frase de la portada. Las palabras se enfocan una por una al hacer scroll (avanzan y retroceden con él)
 * y antes de cada clave se abre una cápsula con lo que nombra: las telas de la marca antes de «color», la
 * silueta del maniquí antes de «silueta» y la cinta métrica antes de «medidas». Las claves quedan en vino.
 * Sin JavaScript o con «reducir movimiento», la frase se ve entera y quieta, con sus cápsulas abiertas.
 */

type Props = { text: string; keys: string[]; className?: string };
type Token = { word: string; rest: string; key: string | null };

/** «tu color, tu…» → palabras, con las claves marcadas y el signo pegado aparte. */
function tokens(text: string, keys: string[]): Token[] {
  return text.split(" ").map((t) => {
    const m = t.match(/^(\p{L}+)(.*)$/u);
    const word = m ? m[1] : t;
    const key = keys.includes(word.toLowerCase()) ? word.toLowerCase() : null;
    return { word, rest: m ? m[2] : "", key };
  });
}

const Word = ({ t }: { t: Token }) =>
  t.key ? (
    <>
      <span className="st-key">{t.word}</span>
      {t.rest}
    </>
  ) : (
    <>{t.word + t.rest}</>
  );

/**
 * Cada palabra empieza casi transparente, desenfocada y un poco abajo. El desenfoque va en `em`: sigue al
 * tamaño de la letra (unos 10 px en computadora y 5 px en el celular, donde además pesa menos dibujarlo).
 */
const FOCUS_FROM = { opacity: 0.1, filter: "blur(0.16em)", yPercent: 35 };
const FOCUS_TO = { opacity: 1, filter: "blur(0em)", yPercent: 0, duration: 0.8, ease: "power1.out" };

/** La cápsula que va antes de cada clave: telas, la silueta del maniquí o la cinta métrica. */
function Chip({ kind }: { kind: string }) {
  return (
    <span aria-hidden className={`st-chip st-chip-${kind}`}>
      <span className="st-chip-in" />
    </span>
  );
}

/**
 * Las cápsulas se abren desde el centro como un telón, con la imagen acercándose; la cinta sigue corriendo
 * mientras se baja. El espacio de cada cápsula está reservado desde el principio para que las palabras no
 * salten de línea mientras se abre.
 */
export function InkStatement({ text, keys, className = "" }: Props) {
  const ref = useRef<HTMLParagraphElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const p = ref.current;
        if (!p) return;
        const tl = gsap.timeline({
          // Termina cuando el final de la frase llega a los tres cuartos de la pantalla: se lee entera y
          // nítida en el centro (con «bottom 45%», en el celular las últimas palabras seguían borrosas hasta
          // que la frase ya estaba arriba, bajo el menú).
          scrollTrigger: { trigger: p, start: "top 90%", end: "bottom 75%", scrub: 1 },
        });
        let at = 0;
        p.querySelectorAll<HTMLElement>(".st-word, .st-chip").forEach((el) => {
          if (el.classList.contains("st-chip")) {
            tl.fromTo(
              el,
              { clipPath: "inset(0% 50% 0% 50% round 3px)" },
              { clipPath: "inset(0% 0% 0% 0% round 3px)", duration: 1, ease: "power3.out" },
              at,
            ).fromTo(el.firstElementChild, { scale: 1.45 }, { scale: 1, duration: 1.3, ease: "power2.out" }, at);
            at += 0.2;
          } else {
            tl.fromTo(el, FOCUS_FROM, FOCUS_TO, at);
            at += 0.1;
          }
        });
        // La cinta de «medidas» sigue corriendo bajo su marca mientras se baja.
        tl.fromTo(
          p.querySelector(".st-chip-medidas .st-chip-in"),
          { backgroundPosition: "0px 0%, 0px 100%" },
          { backgroundPosition: "-90px 0%, -90px 100%", duration: tl.duration(), ease: "none" },
          0,
        );
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return (
    <p ref={ref} className={className}>
      {tokens(text, keys).map((t, i) => (
        <Fragment key={i}>
          {t.key ? (
            // La cápsula y su palabra no se separan de línea (en el celular la cápsula quedaba sola al final).
            <span className="whitespace-nowrap">
              <Chip kind={t.key} />{" "}
              <span className="st-word">
                <Word t={t} />
              </span>
            </span>
          ) : (
            <span className="st-word">
              <Word t={t} />
            </span>
          )}{" "}
        </Fragment>
      ))}
    </p>
  );
}
