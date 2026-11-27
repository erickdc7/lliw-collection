/**
 * Maniquí real (modelo de minusdegree-cho, CGTrader) adaptado a las medidas de la clienta.
 *
 * - El perfil (mannequin-profile.json) son cortes horizontales del modelo: elipses de torso,
 *   piernas y brazos cada ~8 mm, generados por scripts/convert-mannequin.mjs.
 * - `deformer(medidas)` ensancha torso, piernas y brazos según busto, cintura y cadera, y
 *   escala por estatura. La MISMA función se aplica a la malla del maniquí y a los anillos
 *   sobre los que se arma la ropa, así ropa y cuerpo nunca se desfasan.
 */
import * as THREE from "three";
import profile from "@/data/mannequin-profile.json";
import relojRef from "@/data/silhouettes/reloj.json";
import type { Measures, SilhouetteKey } from "../data";
import type { BodyModel } from "./body";
import { lerpRing, radiusAt, smooth, type Ring } from "./loft";

type E = { x: number; z: number; a: number; b: number; r?: number[] };
type Slice = { y: number; joined: boolean; torso?: E | null; legs?: (E | null)[]; arms?: (E | null)[] };

const H0 = profile.height; // 1,65 m: altura del modelo convertido
const slices = profile.slices as Slice[];
/** Alturas clave del maniquí, como fracción de la estatura. */
const F = {
  ankle: 0.1,
  knee: 0.295,
  crotch: 0.53,
  hip: 0.55,
  waist: 0.67,
  bust: 0.745,
  shoulder: 0.8,
  neck: 0.855,
  neckTop: 0.885,
  wrist: 0.53,
  hand: 0.435,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Interpolación lineal por tramos: puntos [x, y] ordenados por x. */
const piecewise = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (x <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
};

/* ---------- Perfil base (en metros, maniquí a 1,65 m) ---------- */

const toRing = (y: number, e: E): Ring => ({ y, x: e.x, z: e.z, a: e.a, b: e.b, r: e.r });

/** Torso de la entrepierna al cuello (en hombros el corte incluye los brazos, como una hombrera). */
const TORSO: Ring[] = slices
  .filter((s) => s.joined && s.torso && s.y >= F.crotch * H0 && s.y <= F.neckTop * H0)
  .filter((_, i) => i % 2 === 0)
  .map((s) => toRing(s.y, s.torso!));

const LEGS: [Ring[], Ring[]] = [0, 1].map((side) =>
  slices
    .filter((s) => s.legs?.[side] && s.y <= F.crotch * H0)
    .filter((_, i) => i % 2 === 0)
    .map((s) => toRing(s.y, s.legs![side]!)),
) as [Ring[], Ring[]];

const ARMS: [Ring[], Ring[]] = [0, 1].map((side) => {
  const sign = side === 0 ? -1 : 1;
  const measured = slices
    .filter((s) => s.arms?.[side] && s.y <= 0.742 * H0)
    .filter((_, i) => i % 2 === 0)
    .map((s) => toRing(s.y, s.arms![side]!));
  const last = measured[measured.length - 1];
  const top: Ring[] = [
    { y: 0.775 * H0, x: sign * 0.142, z: -0.045, a: 0.034, b: 0.042 },
    { y: 0.8 * H0, x: sign * 0.136, z: -0.036, a: 0.038, b: 0.05 },
    { y: 0.825 * H0, x: sign * 0.128, z: -0.034, a: 0.028, b: 0.04 },
  ];
  return measured.concat(top.filter((r) => r.y > last.y));
}) as [Ring[], Ring[]];

const at = (rings: Ring[], y: number): Ring => {
  if (y <= rings[0].y) return rings[0];
  for (let i = 1; i < rings.length; i++)
    if (y <= rings[i].y) return { ...lerpRing(rings[i - 1], rings[i], (y - rings[i - 1].y) / (rings[i].y - rings[i - 1].y)), y };
  return rings[rings.length - 1];
};

/**
 * Torso para la ROPA. Bajo la axila el corte separa brazos y torso; arriba los junta (hombrera).
 * Ese cambio de golpe dejaba un escalón en hombros y espalda: aquí el contorno pasa de a poco
 * (62 % → 74,5 % de la altura) de «solo torso» a «torso + brazos».
 */
const GARMENT_TORSO: Ring[] = TORSO.map((r) => {
  const fy = r.y / H0;
  const t = smoothstep(0.62, 0.745, fy);
  if (t <= 0 || fy >= 0.745 || !r.r) return r;
  const N = r.r.length;
  const cx = r.x ?? 0;
  const cz = r.z ?? 0;
  const env = r.r.slice();
  for (const arm of ARMS) {
    if (r.y < arm[0].y || r.y > arm[arm.length - 1].y) continue;
    const a = at(arm, r.y);
    for (let k = 0; k < 72; k++) {
      const th = (k / 72) * Math.PI * 2;
      const rad = radiusAt(a, th);
      const px = (a.x ?? 0) + rad * Math.sin(th) - cx;
      const pz = (a.z ?? 0) + rad * Math.cos(th) - cz;
      let ang = Math.atan2(px, pz);
      if (ang < 0) ang += Math.PI * 2;
      const i = Math.floor((ang / (Math.PI * 2)) * N) % N;
      env[i] = Math.max(env[i], Math.hypot(px, pz));
    }
  }
  // Entre torso y brazo el contorno se cierra con la curva más suave (sin muescas).
  // Tres pasadas: rellena la hendidura entre espalda y brazo como lo haría la tela (sin arrugas).
  let filled = env;
  for (let pass = 0; pass < 3; pass++)
    filled = filled.map((v, i) => Math.max(v, (filled[(i + N - 1) % N] + filled[(i + 1) % N]) / 2));
  const rr = r.r.map((v, i) => v + (filled[i] - v) * t);
  // Semiejes coherentes con el nuevo contorno (ancho a los lados, profundidad adelante/atrás).
  const side = Math.max(rr[Math.floor(N / 4)], rr[Math.floor((3 * N) / 4)]);
  const depth = Math.max(rr[0], rr[Math.floor(N / 2)]);
  return { ...r, r: rr, a: Math.max(r.a, side), b: Math.max(r.b, depth) };
});

/** Contorno de una elipse (Ramanujan), en cm. */
const circ = (a: number, b: number) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))) * 100;
const BASE = {
  bust: circ(at(TORSO, F.bust * H0 - 0.003).a, at(TORSO, F.bust * H0 - 0.003).b),
  waist: circ(at(TORSO, F.waist * H0).a, at(TORSO, F.waist * H0).b),
  hip: circ(at(TORSO, F.crotch * H0 + 0.01).a, at(TORSO, F.crotch * H0 + 0.01).b),
};

/* ---------- Siluetas desde imágenes de referencia ---------- */

/**
 * Perfiles medidos de hojas de referencia (frente y perfil) con scripts/extract-silhouette.py.
 * De cada altura salen tres curvas respecto del maniquí: ancho (kx), profundidad delantera (kzF) y
 * trasera (kzB), más el grosor de las piernas (kLeg). Se suavizan para que el cuerpo no tenga
 * escalones y luego se ajustan a las medidas exactas de la silueta.
 */
type RefRow = { f: number; a?: number; front?: number; back?: number; legA?: number };
const REF_ROWS: Partial<Record<SilhouetteKey, RefRow[]>> = { reloj: relojRef.rows as RefRow[] };
const AXIS_Z = at(TORSO, F.waist * H0).z ?? 0;
const GRID = 0.01;
const NG = Math.round(1 / GRID) + 1;

type RefCurves = { kx: number[]; kzF: number[]; kzB: number[]; kLeg: number[] };

function buildCurves(rows: RefRow[]): RefCurves {
  const avg = (f: number, key: keyof RefRow) => {
    let sum = 0;
    let n = 0;
    for (const r of rows) {
      const v = r[key];
      if (v !== undefined && Math.abs(r.f - f) <= GRID * 0.6) {
        sum += v;
        n++;
      }
    }
    return n ? sum / n : null;
  };
  const kx: (number | null)[] = [];
  const kzF: (number | null)[] = [];
  const kzB: (number | null)[] = [];
  const kLeg: (number | null)[] = [];
  for (let i = 0; i < NG; i++) {
    const f = i * GRID;
    const y = f * H0;
    if (f >= F.crotch && f <= 0.87) {
      const r = at(TORSO, y);
      const front = (r.z ?? 0) + radiusAt(r, 0) - AXIS_Z;
      const back = AXIS_Z - ((r.z ?? 0) - radiusAt(r, Math.PI));
      const a = avg(f, "a");
      const fr = avg(f, "front");
      const bk = avg(f, "back");
      kx.push(a !== null ? a / r.a : null);
      kzF.push(fr !== null && front > 0.02 ? fr / front : null);
      kzB.push(bk !== null && back > 0.02 ? bk / back : null);
      kLeg.push(null);
    } else if (f < F.crotch && f > 0.04) {
      const l = at(LEGS[1], y);
      const la = avg(f, "legA");
      kLeg.push(la !== null ? la / l.a : null);
      kx.push(null);
      kzF.push(null);
      kzB.push(null);
    } else {
      kx.push(null);
      kzF.push(null);
      kzB.push(null);
      kLeg.push(null);
    }
  }
  /** Rellena huecos, acota extremos, suaviza (gaussiana) y vuelve a 1 hacia el cuello. */
  const finish = (arr: (number | null)[], lo: number, hi: number, radius: number) => {
    const out = arr.map((v) => (v === null ? null : Math.min(hi, Math.max(lo, v))));
    for (let i = 0; i < out.length; i++)
      if (out[i] === null) {
        let a = i - 1;
        let b = i + 1;
        while (a >= 0 && out[a] === null) a--;
        while (b < out.length && out[b] === null) b++;
        const va = a >= 0 ? out[a] : null;
        const vb = b < out.length ? out[b] : null;
        out[i] = va !== null && vb !== null ? va + ((vb - va) * (i - a)) / (b - a) : (va ?? vb ?? 1);
      }
    const v = out as number[];
    const sm = v.map((_, i) => {
      let sum = 0;
      let wsum = 0;
      for (let k = -radius * 2; k <= radius * 2; k++) {
        const j = Math.min(v.length - 1, Math.max(0, i + k));
        const w = Math.exp(-(k * k) / (2 * radius * radius));
        sum += v[j] * w;
        wsum += w;
      }
      return sum / wsum;
    });
    return sm.map((x, i) => {
      const t = smoothstep(0.845, 0.88, i * GRID);
      return x + (1 - x) * t;
    });
  };
  return {
    kx: finish(kx, 0.6, 1.8, 4),
    kzF: finish(kzF, 0.5, 2.2, 4),
    kzB: finish(kzB, 0.5, 2.2, 4),
    kLeg: finish(kLeg, 0.6, 1.8, 4),
  };
}

const CURVES: Partial<Record<SilhouetteKey, RefCurves>> = Object.fromEntries(
  Object.entries(REF_ROWS).map(([k, rows]) => [k, buildCurves(rows!)]),
);
const sample = (arr: number[], f: number) => {
  const x = Math.min(NG - 1, Math.max(0, f / GRID));
  const i = Math.floor(x);
  const t = x - i;
  return arr[i] * (1 - t) + arr[Math.min(NG - 1, i + 1)] * t;
};

/** Contorno de torso (semiancho, semiprofundidad) a una altura con las curvas aplicadas, en m (1,65). */
const refTorsoAt = (c: RefCurves, f: number) => {
  const r = at(TORSO, f * H0);
  const front = (r.z ?? 0) + radiusAt(r, 0) - AXIS_Z;
  const back = AXIS_Z - ((r.z ?? 0) - radiusAt(r, Math.PI));
  return { a: r.a * sample(c.kx, f), b: (front * sample(c.kzF, f) + back * sample(c.kzB, f)) / 2 };
};

/* ---------- Deformación por medidas ---------- */

export type Deformer = {
  s: number;
  h: number;
  /** Deforma un punto del maniquí base (metros, altura 1,65). */
  point: (part: Part, x: number, y: number, z: number) => [number, number, number];
};
/** 0 torso/cabeza, 1-2 pierna izq./der., 3-4 brazo izq./der. */
export type Part = 0 | 1 | 2 | 3 | 4;

/**
 * Rasgos de forma de cada silueta, además de las medidas.
 * shoulder: ancho de hombros · belly: volumen del abdomen hacia adelante ·
 * waistSide: ancho lateral de la cintura · thigh: muslos.
 */
export type Shape = { shoulder: number; belly: number; waistSide: number; thigh: number };
export const SHAPES: Record<SilhouetteKey, Shape> = {
  reloj: { shoulder: 1.02, belly: 0, waistSide: 0.95, thigh: 1.02 },
  pera: { shoulder: 0.9, belly: 0, waistSide: 1, thigh: 1.14 },
  rect: { shoulder: 1, belly: 0.08, waistSide: 1.04, thigh: 0.97 },
  manz: { shoulder: 0.98, belly: 0.3, waistSide: 0.88, thigh: 0.9 },
  inv: { shoulder: 1.2, belly: 0, waistSide: 1, thigh: 0.9 },
};
const NEUTRAL: Shape = { shoulder: 1, belly: 0, waistSide: 1, thigh: 1 };

/** Joroba suave entre a y c, máxima en b. */
const bump = (a: number, b: number, c: number, x: number) =>
  x <= a || x >= c ? 0 : x < b ? smoothstep(a, b, x) : 1 - smoothstep(b, c, x);

export function deformer(m: Measures, shapeKey?: SilhouetteKey | null): Deformer {
  const curves = shapeKey ? CURVES[shapeKey] : undefined;
  if (curves) return refDeformer(m, curves);
  const sh = shapeKey ? SHAPES[shapeKey] : NEUTRAL;
  const s = m.H / 165;
  // Ancho relativo: medida de la clienta / medida del maniquí (ya escalado por estatura).
  const hipF = m.C / (BASE.hip * s);
  const waistF = m.W / (BASE.waist * s);
  const bustF = m.B / (BASE.bust * s);
  const armF = 1 + (bustF - 1) * 0.45;

  const g = (fy: number) =>
    piecewise(
      [
        [F.crotch, hipF],
        [F.hip, hipF],
        [F.waist, waistF],
        [F.bust, bustF],
        [F.shoulder, 1 + (bustF - 1) * 0.55],
        [F.neck, 1 + (bustF - 1) * 0.2],
        [F.neckTop, 1],
      ],
      fy,
    );
  /** Factor extra de ancho (x) en hombros y en la cintura según la silueta. */
  const kxExtra = (fy: number) =>
    (1 + (sh.shoulder - 1) * bump(0.7, F.shoulder, F.neck, fy)) * (1 + (sh.waistSide - 1) * bump(0.57, F.waist, 0.73, fy));
  /** Volumen del abdomen hacia adelante (solo la mitad delantera). */
  const bellyAt = (fy: number) => sh.belly * bump(0.5, 0.64, 0.76, fy);
  const legK = (fy: number) =>
    piecewise(
      [
        [0, 1 + (hipF - 1) * 0.25],
        [F.ankle, 1 + (hipF - 1) * 0.3],
        [F.knee, 1 + (hipF - 1) * 0.45],
        [0.42, 1 + (hipF - 1) * 0.8],
        [F.crotch, hipF],
      ],
      fy,
    ) * (1 + (sh.thigh - 1) * bump(F.knee, 0.45, F.crotch + 0.01, fy));
  const spread = (fy: number) =>
    piecewise([[0, 1 + (hipF - 1) * 0.5], [F.knee, 1 + (hipF - 1) * 0.7], [F.crotch, hipF]], fy) *
    (1 + (sh.thigh - 1) * 0.6 * bump(F.knee - 0.1, 0.45, F.crotch + 0.01, fy));

  const point = (part: Part, x: number, y: number, z: number): [number, number, number] => {
    const fy = y / H0;
    let nx = x;
    let nz = z;
    if (part === 0) {
      const c = fy < 0.885 ? at(TORSO, y) : { x: 0, z: 0, b: 0.05 };
      const k = fy < F.crotch ? hipF : g(fy);
      const cx = c.x ?? 0;
      const cz = c.z ?? 0;
      nx = cx + (x - cx) * k * kxExtra(fy);
      // El abdomen crece hacia adelante, más cuanto más al frente está el punto.
      const front = smoothstep(0, 1, (z - cz) / Math.max(0.02, c.b ?? 0.05));
      nz = cz + (z - cz) * k * (1 + bellyAt(fy) * front);
    } else if (part <= 2) {
      const c = at(LEGS[part - 1], y);
      const k = legK(fy);
      nx = (c.x ?? 0) * spread(fy) + (x - (c.x ?? 0)) * k;
      nz = (c.z ?? 0) + (z - (c.z ?? 0)) * k;
    } else {
      const c = at(ARMS[part - 3], y);
      const cx = c.x ?? 0;
      const fyc = Math.max(fy, F.crotch);
      const gy = g(fyc) * kxExtra(fyc);
      // Abajo el brazo se aparta tanto como crece el costado; arriba (axila) se une al escalado del torso.
      const t = smoothstep(0.66, 0.745, fy);
      const inner = Math.abs(cx) - c.a;
      const shift = Math.sign(cx) * (gy - 1) * lerp(Math.max(inner, at(TORSO, Math.max(y, F.crotch * H0)).a), Math.abs(cx), t);
      const k = lerp(armF, gy, t);
      nx = cx + shift + (x - cx) * k;
      nz = (c.z ?? 0) + (z - (c.z ?? 0)) * k;
    }
    return [nx * s, y * s, nz * s];
  };

  return { s, h: H0 * s, point };
}

/** Deformador con la forma de una hoja de referencia, ajustado a las medidas exactas. */
function refDeformer(m: Measures, c: RefCurves): Deformer {
  const s = m.H / 165;
  // Corrección para que busto, cintura y cadera midan exactamente lo pedido.
  const corrAt = (f: number, target: number) => {
    const t = refTorsoAt(c, f);
    return target / (circ(t.a, t.b) * s);
  };
  const cHip = corrAt(F.crotch + 0.006, m.C);
  const cWaist = corrAt(F.waist, m.W);
  const cBust = corrAt(F.bust - 0.002, m.B);
  const corr = (fy: number) =>
    piecewise(
      [
        [F.crotch, cHip],
        [F.hip, cHip],
        [F.waist, cWaist],
        [F.bust, cBust],
        [0.8, 1 + (cBust - 1) * 0.6],
        [F.neck, 1 + (cBust - 1) * 0.2],
        [F.neckTop, 1],
      ],
      fy,
    );
  const kxT = (fy: number) => sample(c.kx, Math.max(fy, F.crotch)) * corr(Math.max(fy, F.crotch));
  const hipGrowth = kxT(F.crotch + 0.005);
  const legK = (fy: number) => {
    const base = piecewise(
      [
        [0, 1 + (cHip - 1) * 0.3],
        [F.knee, 1 + (cHip - 1) * 0.5],
        [F.crotch, cHip],
      ],
      fy,
    );
    // Arriba empalma con la cadera; abajo toma el grosor de pierna de la referencia.
    return lerp(base * sample(c.kLeg, fy), hipGrowth, smoothstep(F.crotch - 0.06, F.crotch, fy));
  };
  const spread = (fy: number) => piecewise([[0, 1 + (hipGrowth - 1) * 0.5], [F.knee, 1 + (hipGrowth - 1) * 0.7], [F.crotch, hipGrowth]], fy);
  const armF = 1 + (cBust * sample(c.kx, F.bust) - 1) * 0.4;

  const point = (part: Part, x: number, y: number, z: number): [number, number, number] => {
    const fy = y / H0;
    let nx = x;
    let nz = z;
    if (part === 0) {
      const ring = fy < 0.885 ? at(TORSO, Math.max(y, F.crotch * H0)) : { x: 0 };
      const cx = ring.x ?? 0;
      const k = kxT(fy);
      const fc = Math.max(fy, F.crotch);
      const cr = corr(fc);
      // Por delante y por detrás crece distinto (busto/abdomen vs. glúteos), con transición suave.
      const zRel = z - AXIS_Z;
      const kz = lerp(sample(c.kzB, fc), sample(c.kzF, fc), smoothstep(-0.04, 0.04, zRel)) * cr;
      nx = cx + (x - cx) * k;
      nz = AXIS_Z + zRel * kz;
    } else if (part <= 2) {
      const l = at(LEGS[part - 1], y);
      const k = legK(fy);
      const lx = (l.x ?? 0) * spread(fy) + (x - (l.x ?? 0)) * k;
      const lz = (l.z ?? 0) + (z - (l.z ?? 0)) * k;
      // Junto a la entrepierna la pierna toma la misma deformación que la cadera (sin grietas).
      const w = smoothstep(F.crotch - 0.13, F.crotch, fy);
      const zRel = z - AXIS_Z;
      const cr = corr(F.crotch);
      const tz = AXIS_Z + zRel * lerp(sample(c.kzB, F.crotch), sample(c.kzF, F.crotch), smoothstep(-0.04, 0.04, zRel)) * cr;
      nx = lerp(lx, x * kxT(F.crotch), w);
      nz = lerp(lz, tz, w);
    } else {
      const a = at(ARMS[part - 3], y);
      const cx = a.x ?? 0;
      const fyc = Math.max(fy, F.crotch);
      const gy = kxT(fyc);
      const t = smoothstep(0.66, 0.745, fy);
      const inner = Math.abs(cx) - a.a;
      const shift = Math.sign(cx) * (gy - 1) * lerp(Math.max(inner, at(TORSO, Math.max(y, F.crotch * H0)).a), Math.abs(cx), t);
      const k = lerp(armF, gy, t);
      nx = cx + shift + (x - cx) * k;
      nz = (a.z ?? 0) + (z - (a.z ?? 0)) * k;
    }
    return [nx * s, y * s, nz * s];
  };
  return { s, h: H0 * s, point };
}

/** A qué parte del cuerpo pertenece un vértice del maniquí base. */
export function partOf(x: number, y: number): Part {
  const fy = y / H0;
  if (fy >= F.hand - 0.01 && fy <= 0.745) {
    const arm = ARMS[x < 0 ? 0 : 1];
    if (y >= arm[0].y - 0.01) {
      const c = at(arm, y);
      const torsoEdge = fy >= F.crotch ? at(TORSO, y).a : at(LEGS[x < 0 ? 0 : 1], y).a + Math.abs(at(LEGS[x < 0 ? 0 : 1], y).x ?? 0);
      const split = (torsoEdge + Math.abs(c.x ?? 0) - c.a) / 2;
      if (Math.abs(x) > split) return x < 0 ? 3 : 4;
    }
  }
  if (fy < F.crotch) return x < 0 ? 1 : 2;
  return 0;
}

/* ---------- Cuerpo para la ropa ---------- */

/** Fracciones del cuerpo paramétrico anterior → alturas de este maniquí (la ropa usa las primeras). */
const REMAP: [number, number][] = [
  [0, 0],
  [0.045, F.ankle],
  [0.285, F.knee],
  [0.455, F.crotch],
  [0.485, F.wrist],
  [0.52, F.hip],
  [0.62, F.waist],
  [0.728, F.bust],
  [0.797, F.shoulder],
  [0.826, F.neck],
  [0.875, F.neckTop],
  [1, 1],
];

export function mannequinBody(m: Measures, shape?: SilhouetteKey | null): BodyModel {
  const d = deformer(m, shape);
  /** Deforma un anillo con la MISMA función que la malla: se deforma su contorno y se vuelve a medir. */
  const tf = (part: Part) => (r: Ring): Ring => {
    const [cx, cy, cz] = d.point(part, r.x ?? 0, r.y, r.z ?? 0);
    const N = 36;
    const SAMPLES = 72;
    const rad = new Array(N).fill(0);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < SAMPLES; k++) {
      const th = ((k + 0.5) / SAMPLES) * Math.PI * 2;
      const rr = radiusAt(r, th);
      const [px, , pz] = d.point(part, (r.x ?? 0) + rr * Math.sin(th), r.y, (r.z ?? 0) + rr * Math.cos(th));
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz);
      let a = Math.atan2(px - cx, pz - cz);
      if (a < 0) a += Math.PI * 2;
      const i = Math.floor((a / (Math.PI * 2)) * N) % N;
      rad[i] = Math.max(rad[i], Math.hypot(px - cx, pz - cz));
    }
    for (let i = 0; i < N; i++) if (!rad[i]) rad[i] = (rad[(i + N - 1) % N] + rad[(i + 1) % N]) / 2 || Math.max(...rad);
    return { y: cy, x: cx, z: cz, a: Math.max(x1 - cx, cx - x0), b: Math.max(z1 - cz, cz - z0), r: rad };
  };
  const torso = smooth(GARMENT_TORSO.map(tf(0)), 2);
  const legs = LEGS.map((l, i) => smooth(l.map(tf((i + 1) as Part)), 2)) as [Ring[], Ring[]];
  const arms = ARMS.map((a, i) => smooth(a.map(tf((i + 3) as Part)), 2)) as [Ring[], Ring[]];
  const ringAt = (y: number) => at(torso, y);
  const hip = ringAt(F.hip * d.h);
  const waist = ringAt(F.waist * d.h);
  const bust = ringAt(F.bust * d.h - 0.005);
  return {
    h: d.h,
    Y: (f: number) => piecewise(REMAP, f) * d.h,
    hip: { a: hip.a, b: hip.b },
    waist: { a: waist.a, b: waist.b },
    bust: { a: bust.a, b: bust.b },
    shoulder: ringAt(F.shoulder * d.h).a,
    torso,
    legs,
    arms,
    envelope: (y, zc) => {
      if (y < legs[0][0].y || y > legs[0][legs[0].length - 1].y) return null;
      const N = 36;
      const out = new Array(N).fill(0);
      for (const leg of legs) {
        const r = at(leg, y);
        for (let k = 0; k < 72; k++) {
          const th = (k / 72) * Math.PI * 2;
          const rad = radiusAt(r, th);
          const px = (r.x ?? 0) + rad * Math.sin(th);
          const pz = (r.z ?? 0) + rad * Math.cos(th) - zc;
          let a = Math.atan2(px, pz);
          if (a < 0) a += Math.PI * 2;
          const i = Math.floor((a / (Math.PI * 2)) * N) % N;
          out[i] = Math.max(out[i], Math.hypot(px, pz));
        }
      }
      // Entre piernas (adelante y atrás) no hay puntos: se rellena con los vecinos.
      for (let i = 0; i < N; i++) if (!out[i]) out[i] = Math.max(out[(i + N - 1) % N], out[(i + 1) % N]);
      return out;
    },
    head: { y: 0.94 * d.h, r: 0.07 * d.s },
    feet: [],
  };
}

/** Malla del maniquí deformada a las medidas (posiciones nuevas + normales recalculadas). */
export function deformMannequin(
  base: THREE.BufferGeometry,
  parts: Uint8Array,
  m: Measures,
  shape?: SilhouetteKey | null,
) {
  const d = deformer(m, shape);
  const src = base.attributes.position;
  const out = new Float32Array(src.count * 3);
  for (let i = 0; i < src.count; i++) {
    const p = d.point(parts[i] as Part, src.getX(i), src.getY(i), src.getZ(i));
    out[i * 3] = p[0];
    out[i * 3 + 1] = p[1];
    out[i * 3 + 2] = p[2];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(out, 3));
  if (base.index) g.setIndex(base.index);
  g.computeVertexNormals();
  return g;
}

export function classifyParts(base: THREE.BufferGeometry) {
  const p = base.attributes.position;
  const parts = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) parts[i] = partOf(p.getX(i), p.getY(i));
  return parts;
}
