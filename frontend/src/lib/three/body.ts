/**
 * Forma del cuerpo del maniquí que usan la ropa 3D y el maniquí: todo en metros, pies en y = 0. La arma
 * `mannequinBody` (mannequin.ts) a partir del modelo de cada silueta.
 */
import type { Ring } from "./loft";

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
