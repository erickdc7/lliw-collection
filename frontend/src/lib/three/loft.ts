/**
 * Superficies "lofteadas": se apilan anillos horizontales y se unen.
 * Con esto se arma cada prenda (el cuerpo con holgura) y, si hace falta, un cuerpo.
 *
 * Un anillo es una elipse (a, b) o, si trae `r`, el contorno real: radio en N direcciones
 * alrededor del centro (0 = frente +z, π/2 = +x), medido del maniquí.
 */
import * as THREE from "three";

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
  /** Contorno real: radio por dirección (opcional). */
  r?: number[];
};

const TAU = Math.PI * 2;
const KEYS = ["y", "a", "b", "x", "z", "gap"] as const;

/** Radio del anillo en la dirección `th` (0 = frente). */
export function radiusAt(ring: Ring, th: number): number {
  const r = ring.r;
  if (!r) {
    const s = Math.sin(th);
    const c = Math.cos(th);
    return 1 / Math.sqrt((s * s) / (ring.a * ring.a) + (c * c) / (ring.b * ring.b));
  }
  const n = r.length;
  const f = ((((th % TAU) + TAU) % TAU) / TAU) * n - 0.5; // centro de cada sector
  const i = Math.floor(f);
  const t = f - i;
  return r[(i + n) % n] * (1 - t) + r[(i + 1) % n] * t;
}

/** Contorno muestreado en n direcciones (para mezclar anillos elípticos y reales). */
const radii = (ring: Ring, n: number) => ring.r ?? Array.from({ length: n }, (_, i) => radiusAt(ring, ((i + 0.5) / n) * TAU));

const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

/** Interpola anillos con Catmull-Rom para que el perfil sea curvo y no facetado. */
export function smooth(rings: Ring[], steps = 6): Ring[] {
  if (rings.length < 3) return rings;
  const n = rings.find((r) => r.r)?.r?.length;
  const out: Ring[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const q = [rings[Math.max(0, i - 1)], rings[i], rings[i + 1], rings[Math.min(rings.length - 1, i + 2)]];
    const qr = n ? q.map((x) => radii(x, n)) : null;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const r = {} as Ring;
      for (const k of KEYS) r[k] = catmull(q[0][k] ?? 0, q[1][k] ?? 0, q[2][k] ?? 0, q[3][k] ?? 0, t);
      r.a = Math.max(0.001, r.a);
      r.b = Math.max(0.001, r.b);
      r.gap = Math.max(0, r.gap ?? 0);
      if (qr) r.r = qr[1].map((_, j) => Math.max(0.001, catmull(qr[0][j], qr[1][j], qr[2][j], qr[3][j], t)));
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
  const n = r1.r?.length ?? r2.r?.length;
  if (n) {
    const a = radii(r1, n);
    const b = radii(r2, n);
    r.r = a.map((v, j) => lerp(v, b[j], t));
  }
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
    return { ...r, a: r.a + d, b: r.b + d, r: r.r?.map((v) => v + d) };
  });

/** Punto más adelantado del anillo (para apoyar botones). */
export const frontOf = (r: Ring) => (r.z ?? 0) + radiusAt(r, 0);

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
      const th = gap / 2 + t * (TAU - gap);
      const rad = radiusAt(r, th);
      pos.push((r.x ?? 0) + rad * Math.sin(th), r.y, (r.z ?? 0) + rad * Math.cos(th));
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
