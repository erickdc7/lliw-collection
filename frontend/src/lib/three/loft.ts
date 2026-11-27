/**
 * Superficies "lofteadas": se apilan anillos elípticos horizontales y se unen.
 * Con esto se arma el cuerpo del maniquí y cada prenda (que es el cuerpo con holgura).
 */
import * as THREE from "three";

/** Anillo elíptico a una altura. Ángulo 0 = frente (+z). */
export type Ring = {
  y: number;
  /** Semieje horizontal (ancho / 2). */
  a: number;
  /** Semieje de profundidad. */
  b: number;
  x?: number;
  z?: number;
  /** Abertura delantera en radianes (escote en V, saco abierto). */
  gap?: number;
};

const KEYS = ["y", "a", "b", "x", "z", "gap"] as const;

const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

/** Interpola anillos con Catmull-Rom para que el perfil sea curvo y no facetado. */
export function smooth(rings: Ring[], steps = 6): Ring[] {
  if (rings.length < 3) return rings;
  const out: Ring[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[Math.max(0, i - 1)];
    const r1 = rings[i];
    const r2 = rings[i + 1];
    const r3 = rings[Math.min(rings.length - 1, i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const r = {} as Ring;
      for (const k of KEYS) r[k] = catmull(r0[k] ?? 0, r1[k] ?? 0, r2[k] ?? 0, r3[k] ?? 0, t);
      r.a = Math.max(0.001, r.a);
      r.b = Math.max(0.001, r.b);
      r.gap = Math.max(0, r.gap ?? 0);
      out.push(r);
    }
  }
  out.push({ gap: 0, x: 0, z: 0, ...rings[rings.length - 1] });
  return out;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpRing = (r1: Ring, r2: Ring, t: number): Ring => {
  const r = {} as Ring;
  for (const k of KEYS) r[k] = lerp(r1[k] ?? 0, r2[k] ?? 0, t);
  return r;
};

/** Recorta un perfil (ordenado de abajo hacia arriba) al tramo [y0, y1]. */
export function slice(rings: Ring[], y0: number, y1: number): Ring[] {
  const out: Ring[] = [];
  const at = (y: number) => {
    for (let i = 0; i < rings.length - 1; i++) {
      const r1 = rings[i];
      const r2 = rings[i + 1];
      if (y >= r1.y && y <= r2.y) return lerpRing(r1, r2, (y - r1.y) / (r2.y - r1.y || 1));
    }
    return { ...(y < rings[0].y ? rings[0] : rings[rings.length - 1]), y };
  };
  out.push(at(y0));
  for (const r of rings) if (r.y > y0 && r.y < y1) out.push(r);
  out.push(at(y1));
  return out;
}

/** Suma holgura a un perfil. */
export const ease = (rings: Ring[], e: number | ((r: Ring) => number)): Ring[] =>
  rings.map((r) => {
    const d = typeof e === "function" ? e(r) : e;
    return { ...r, a: r.a + d, b: r.b + d };
  });

/** Construye la malla. `capBottom/capTop` cierran los extremos (solo si no hay abertura). */
export function loft(
  rings: Ring[],
  { seg = 56, capTop = false, capBottom = false }: { seg?: number; capTop?: boolean; capBottom?: boolean } = {},
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let len = 0;
  // U por ángulo con un radio fijo: las rayas quedan verticales aunque cambie la abertura.
  const R0 = rings.reduce((s, r) => s + (r.a + r.b) / 2, 0) / rings.length;
  rings.forEach((r, i) => {
    if (i > 0) len += Math.abs(r.y - rings[i - 1].y);
    const gap = Math.min(r.gap ?? 0, Math.PI * 1.9);
    for (let j = 0; j <= seg; j++) {
      const t = j / seg;
      const th = gap / 2 + t * (Math.PI * 2 - gap);
      pos.push((r.x ?? 0) + r.a * Math.sin(th), r.y, (r.z ?? 0) + r.b * Math.cos(th));
      uv.push(th * R0, len);
    }
  });
  const row = seg + 1;
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * row + j;
      const b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const cap = (ri: number, flip: boolean) => {
    const r = rings[ri];
    const c = pos.length / 3;
    pos.push(r.x ?? 0, r.y, r.z ?? 0);
    uv.push(0, 0);
    for (let j = 0; j < seg; j++) {
      const a = ri * row + j;
      if (flip) idx.push(c, a + 1, a);
      else idx.push(c, a, a + 1);
    }
  };
  if (capBottom) cap(0, true);
  if (capTop) cap(rings.length - 1, false);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
