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

/**
 * Caída de tela sobre un perfil del cuerpo (anillos de abajo hacia arriba).
 * La ropa no copia cada curva del cuerpo:
 * - puentea los huecos del contorno (entre los pechos, columna) como una tela tensa;
 * - suaviza el contorno alrededor y en vertical (sin ondas);
 * - desde arriba hacia abajo el radio solo puede achicarse `drop` metros por metro de altura:
 *   bajo el busto la tela cae, no se mete (más bajo = más suelto).
 * Nunca devuelve un radio menor que el de entrada: la tela no atraviesa el cuerpo.
 */
export function drape(rings: Ring[], { drop = 0.5, bridge = 3, vsmooth = 2 } = {}): Ring[] {
  if (rings.length < 2) return rings;
  const N = rings.find((r) => r.r)?.r?.length ?? 36;
  const R = rings.map((r) => radii(r, N).slice());
  const base = R.map((row) => row.slice());
  // 1) Puentes horizontales y suavizado alrededor (solo hacia afuera).
  for (const row of R) {
    for (let p = 0; p < bridge; p++)
      for (let j = 0; j < N; j++) row[j] = Math.max(row[j], (row[(j + N - 1) % N] + row[(j + 1) % N]) / 2);
    const blur = row.map((_, j) => (row[(j + N - 1) % N] + 2 * row[j] + row[(j + 1) % N]) / 4);
    for (let j = 0; j < N; j++) row[j] = Math.max(row[j], blur[j]);
  }
  // 2) Caída: de arriba hacia abajo.
  for (let i = R.length - 2; i >= 0; i--) {
    const dy = Math.max(0, rings[i + 1].y - rings[i].y);
    for (let j = 0; j < N; j++) {
      // Adelante y atrás la tela cuelga (busto, omóplatos); en los costados se ciñe al cuerpo.
      const th = ((j + 0.5) / N) * TAU;
      const sinT = Math.sin(th);
      const cosT = Math.cos(th);
      // Por detrás cae desde los omóplatos pero sigue algo más la espalda (sin joroba).
      const backExtra = cosT < 0 ? 0.35 * cosT * cosT : 0;
      R[i][j] = Math.max(R[i][j], R[i + 1][j] - (drop + 4 * sinT * sinT + backExtra) * dy);
    }
  }
  // 3) Suavizado vertical (promedio de vecinos), sin quedar por dentro del cuerpo.
  const V = R.map((row, i) =>
    row.map((_, j) => {
      let s = 0;
      let n = 0;
      for (let k = -vsmooth; k <= vsmooth; k++) {
        const q = R[Math.min(R.length - 1, Math.max(0, i + k))];
        s += q[j];
        n++;
      }
      return Math.max(s / n, base[i][j] + 0.006);
    }),
  );
  // Centros también suavizados en vertical (evita que la prenda serpentee).
  // (El centro se suaviza poco: moverlo mucho haría que la tela atraviese el cuerpo.)
  const cs = rings.map((_, i) => {
    let x = 0;
    let z = 0;
    let n = 0;
    for (let k = -1; k <= 1; k++) {
      const q = rings[Math.min(rings.length - 1, Math.max(0, i + k))];
      x += q.x ?? 0;
      z += q.z ?? 0;
      n++;
    }
    return { x: x / n, z: z / n };
  });
  return rings.map((r, i) => {
    // Recentrar: el contorno se expresa respecto del centro suavizado.
    const dx = (r.x ?? 0) - cs[i].x;
    const dz = (r.z ?? 0) - cs[i].z;
    const row = Array.from({ length: N }, (_, j) => {
      const th = ((j + 0.5) / N) * TAU;
      // Punto del contorno original en esa dirección, medido desde el nuevo centro (aprox.).
      const px = dx + V[i][j] * Math.sin(th);
      const pz = dz + V[i][j] * Math.cos(th);
      // Desigualdad triangular: así el punto queda por fuera del contorno de entrada aunque el
      // centro se haya movido un poco.
      return Math.max(Math.hypot(px, pz), base[i][j] + Math.hypot(dx, dz) + 0.006);
    });
    const side = Math.max(row[Math.floor(N / 4)], row[Math.floor((3 * N) / 4)]);
    const depth = Math.max(row[0], row[Math.floor(N / 2)]);
    return { ...r, x: cs[i].x, z: cs[i].z, r: row, a: side, b: depth };
  });
}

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
