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
