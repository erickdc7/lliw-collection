/**
 * Cuerpo paramétrico del maniquí. Todo en metros, pies en y = 0.
 * Las alturas son fracciones de la estatura; los anchos salen de busto, cintura y cadera.
 */
import type { Measures } from "../data";
import { smooth, type Ring } from "./loft";

/** Semieje mayor de una elipse con contorno `cm` y relación profundidad/ancho `k`. */
const semi = (cm: number, k: number) => cm / 100 / (2 * Math.PI * Math.sqrt((1 + k * k) / 2));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type BodyModel = {
  h: number;
  /** Altura de un punto del cuerpo, dada como fracción del cuerpo paramétrico (0 pies, 1 cabeza). */
  Y: (f: number) => number;
  /** Como Y, pero para largos sobre el brazo (puños): si falta, se usa Y. */
  armY?: (f: number) => number;
  hip: { a: number; b: number };
  waist: { a: number; b: number };
  bust: { a: number; b: number };
  shoulder: number;
  /** Perfil del torso de abajo (entrepierna) hacia arriba (cuello). */
  torso: Ring[];
  legs: [Ring[], Ring[]];
  arms: [Ring[], Ring[]];
  /** Contorno exterior de ambas piernas a la altura y (radios desde el centro (0, zc)), si se conoce. */
  envelope?: (y: number, zc: number) => number[] | null;
  head: { y: number; r: number };
  feet: { x: number; y: number; z: number }[];
};

export function bodyModel(m: Measures): BodyModel {
  const h = m.H / 100;
  const s = h / 1.65; // escala por estatura
  const hip = { a: semi(m.C, 0.7), b: 0 };
  hip.b = hip.a * 0.7;
  const waist = { a: semi(m.W, 0.76), b: 0 };
  waist.b = waist.a * 0.76;
  const bust = { a: semi(m.B, 0.72) * 0.98, b: 0 };
  bust.b = bust.a * 0.78;
  const shoulder = Math.max(bust.a * 1.1, 0.172 * s);
  const Y = (f: number) => f * h;

  const torso = smooth([
    { y: Y(0.455), a: hip.a * 0.5, b: hip.b * 0.55, z: -0.005 },
    { y: Y(0.48), a: hip.a * 0.88, b: hip.b * 0.9, z: -0.008 },
    { y: Y(0.52), a: hip.a, b: hip.b, z: -0.01 },
    { y: Y(0.575), a: lerp(hip.a, waist.a, 0.55), b: lerp(hip.b, waist.b, 0.55), z: -0.004 },
    { y: Y(0.62), a: waist.a, b: waist.b },
    { y: Y(0.665), a: lerp(waist.a, bust.a, 0.55), b: lerp(waist.b, bust.b, 0.4) },
    { y: Y(0.705), a: bust.a * 0.98, b: bust.b * 1.02, z: 0.012 },
    { y: Y(0.728), a: bust.a, b: bust.b, z: 0.014 },
    { y: Y(0.765), a: lerp(bust.a, shoulder, 0.5), b: bust.b * 0.88, z: 0.004 },
    { y: Y(0.797), a: shoulder, b: bust.b * 0.74 },
    { y: Y(0.814), a: shoulder * 0.8, b: bust.b * 0.64 },
    { y: Y(0.826), a: 0.075 * s, b: 0.062 * s },
    { y: Y(0.836), a: 0.052 * s, b: 0.05 * s },
    { y: Y(0.875), a: 0.047 * s, b: 0.046 * s, z: 0.004 },
  ]);

  const thigh = hip.a * 0.5;
  const legX = hip.a * 0.42;
  const leg = (side: 1 | -1): Ring[] =>
    smooth([
      { y: Y(0.03), a: 0.026 * s, b: 0.03 * s, x: side * legX * 0.55 },
      { y: Y(0.05), a: 0.025 * s, b: 0.028 * s, x: side * legX * 0.56 },
      { y: Y(0.11), a: 0.033 * s, b: 0.036 * s, x: side * legX * 0.6, z: -0.004 },
      { y: Y(0.2), a: 0.047 * s, b: 0.05 * s, x: side * legX * 0.66, z: -0.008 },
      { y: Y(0.285), a: 0.042 * s, b: 0.044 * s, x: side * legX * 0.72 },
      { y: Y(0.38), a: thigh * 0.8, b: thigh * 0.82, x: side * legX * 0.86 },
      { y: Y(0.47), a: thigh, b: thigh * 0.95, x: side * legX * 0.98 },
      { y: Y(0.53), a: thigh * 1.02, b: hip.b * 0.8, x: side * legX },
    ]);

  const arm = (side: 1 | -1): Ring[] => {
    const x0 = shoulder - 0.028 * s;
    return smooth([
      { y: Y(0.388), a: 0.006, b: 0.006, x: side * (x0 + 0.045 * s) },
      { y: Y(0.405), a: 0.02 * s, b: 0.011 * s, x: side * (x0 + 0.046 * s) },
      { y: Y(0.445), a: 0.027 * s, b: 0.013 * s, x: side * (x0 + 0.045 * s) },
      { y: Y(0.485), a: 0.022 * s, b: 0.02 * s, x: side * (x0 + 0.043 * s) },
      { y: Y(0.57), a: 0.027 * s, b: 0.026 * s, x: side * (x0 + 0.034 * s) },
      { y: Y(0.65), a: 0.032 * s, b: 0.031 * s, x: side * (x0 + 0.022 * s) },
      { y: Y(0.73), a: 0.04 * s, b: 0.042 * s, x: side * (x0 + 0.008 * s) },
      { y: Y(0.785), a: 0.045 * s, b: 0.048 * s, x: side * x0 },
      { y: Y(0.806), a: 0.03 * s, b: 0.04 * s, x: side * (x0 - 0.01 * s) },
    ]);
  };

  return {
    h,
    Y,
    hip,
    waist,
    bust,
    shoulder,
    torso,
    legs: [leg(-1), leg(1)],
    arms: [arm(-1), arm(1)],
    head: { y: Y(0.935), r: 0.088 * s },
    feet: [-1, 1].map((side) => ({ x: side * legX * 0.55, y: Y(0.018), z: 0.04 * s })),
  };
}
