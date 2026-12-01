"use client";

/**
 * GSAP para los momentos de la web: la entrada de la portada, las apariciones al hacer scroll, el abanico
 * de la paleta, la lectura del rostro, el pespunte del probador y de los pasos, y la cinta métrica. Lo de
 * todos los días (hover, presión) es CSS. Con «reducir movimiento» no se mueve nada y todo queda visible.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Ease-out fuerte (entradas): arranca rápido y se asienta suave. */
export const EASE_OUT = "expo.out";
export const MOTION_OK = "(prefers-reduced-motion: no-preference)";

export { gsap, ScrollTrigger, useGSAP };

/** Aviso de la animación del logo: la cartulina empieza a levantarse y la portada ya se puede ver. */
export const INTRO_EXIT = "lliw:intro-exit";

/**
 * Corre `fn` cuando la página queda a la vista: ya mismo o, si se está viendo la animación del logo, cuando
 * la cartulina empieza a levantarse. Devuelve cómo cancelarlo (para la limpieza del efecto).
 */
export function afterIntro(fn: () => void): () => void {
  if (document.documentElement.dataset.intro !== "on") {
    fn();
    return () => {};
  }
  window.addEventListener(INTRO_EXIT, fn, { once: true });
  return () => window.removeEventListener(INTRO_EXIT, fn);
}
