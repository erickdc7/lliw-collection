/**
 * Maniquíes de silueta de Lliw (reloj de arena, pera, rectángulo, manzana y triángulo invertido):
 * uno por silueta, adaptados a la estatura y, si se pide, a las medidas de la clienta.
 *
 * - Cada perfil (src/data/siluetas/<clave>.json) son cortes horizontales del modelo: elipses de
 *   torso, piernas y brazos cada 1 cm, generados por scripts/convert-siluetas.mjs junto con el GLB.
 * - `deformer(medidas, silueta)` escala por estatura y, con `fit`, ensancha torso, piernas y brazos
 *   según busto, cintura y cadera. La MISMA función se aplica a la malla del maniquí y a los anillos
 *   sobre los que se arma la ropa, así ropa y cuerpo nunca se desfasan.
 */
import * as THREE from "three";
import relojP from "@/data/siluetas/reloj.json";
import peraP from "@/data/siluetas/pera.json";
import rectP from "@/data/siluetas/rect.json";
import manzP from "@/data/siluetas/manz.json";
import invP from "@/data/siluetas/inv.json";
import type { Measures, SilhouetteKey } from "../data";
import type { BodyModel } from "./body";
import { lerpRing, radiusAt, smooth, type Ring } from "./loft";

type E = { x: number; z: number; a: number; b: number; r?: number[] };
type Slice = { y: number; joined: boolean; torso?: E | null; legs?: (E | null)[]; arms?: (E | null)[] };
type Profile = { height: number; landmarks: Record<string, number>; slices: Slice[] };

const PROFILES: Record<SilhouetteKey, Profile> = {
  reloj: relojP as Profile,
  pera: peraP as Profile,
  rect: rectP as Profile,
  manz: manzP as Profile,
  inv: invP as Profile,
};

/** Silueta del maniquí cuando la clienta todavía no eligió la suya. */
export const DEFAULT_SHAPE: SilhouetteKey = "reloj";
/** Modelo 3D (GLB) de cada silueta. */
export const modelUrl = (k?: SilhouetteKey | null) => `/models/siluetas/${k ?? DEFAULT_SHAPE}.glb`;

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

const toRing = (y: number, e: E): Ring => ({ y, x: e.x, z: e.z, a: e.a, b: e.b, r: e.r });

const at = (rings: Ring[], y: number): Ring => {
  if (y <= rings[0].y) return rings[0];
  for (let i = 1; i < rings.length; i++)
    if (y <= rings[i].y) return { ...lerpRing(rings[i - 1], rings[i], (y - rings[i - 1].y) / (rings[i].y - rings[i - 1].y)), y };
  return rings[rings.length - 1];
};

/** Distancia desde (cx, cz) en la dirección th hasta el borde del polígono (0 si no lo corta). */
const rayHit = (poly: [number, number][], cx: number, cz: number, th: number) => {
  const dx = Math.sin(th);
  const dz = Math.cos(th);
  let best = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    const ex = x2 - x1;
    const ez = z2 - z1;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((x1 - cx) * ez - (z1 - cz) * ex) / den;
    const u = ((x1 - cx) * dz - (z1 - cz) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
  }
  return best;
};

/** Contorno de una elipse (Ramanujan), en cm. */
const circ = (a: number, b: number) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))) * 100;

/* ---------- Modelo de cada silueta (cuerpo base, ~1,65 m) ---------- */

type Model = {
  H0: number;
  /** Alturas clave como fracción de la estatura. */
  F: Record<"ankle" | "knee" | "crotch" | "hip" | "waist" | "bust" | "shoulder" | "neck" | "neckTop" | "wrist" | "hand" | "join", number>;
  TORSO: Ring[];
  LEGS: [Ring[], Ring[]];
  ARMS: [Ring[], Ring[]];
  GARMENT_TORSO: Ring[];
  SLEEVE_ARMS: [Ring[], Ring[]];
  BASE: { bust: number; waist: number; hip: number };
  REMAP: [number, number][];
  ARM_REMAP: [number, number][];
};

function buildModel(p: Profile): Model {
  const H0 = p.height;
  const L = p.landmarks;
  const slices = p.slices;
  const fr = (k: string) => L[k] / H0;
  const neck = fr("neck");
  const join = fr("armJoin"); // axila: de ahí para arriba el corte del torso incluye los brazos
  // Punta del hombro: lo más alto del corte (con brazos) que todavía es casi tan ancho como el máximo.
  const upper = slices.filter((s) => s.torso && s.y > join * H0 && s.y < neck * H0);
  const maxA = Math.max(...upper.map((s) => s.torso!.a));
  const tip = upper.filter((s) => s.torso!.a >= 0.88 * maxA).reduce((m, s) => Math.max(m, s.y), join * H0);
  const F = {
    ankle: fr("ankle"),
    knee: fr("knee"),
    crotch: fr("crotch"),
    hip: fr("crotch") + 0.015,
    waist: fr("waist"),
    bust: fr("bust"),
    shoulder: Math.min(neck - 0.03, Math.max(tip / H0, join + 0.03)),
    neck,
    neckTop: neck + 0.03,
    wrist: fr("wrist"),
    hand: fr("handBottom"),
    join,
  };

  /** Torso de la entrepierna al cuello (en hombros el corte incluye los brazos, como una hombrera). */
  const TORSO: Ring[] = slices
    .filter((s) => s.joined && s.torso && s.y >= F.crotch * H0 && s.y <= F.neckTop * H0)
    .map((s) => toRing(s.y, s.torso!));

  const LEGS = [0, 1].map((side) =>
    slices.filter((s) => s.legs?.[side] && s.y <= F.crotch * H0).map((s) => toRing(s.y, s.legs![side]!)),
  ) as [Ring[], Ring[]];

  const ARMS = [0, 1].map((side) => {
    const measured = slices.filter((s) => s.arms?.[side] && s.y <= (join - 0.003) * H0).map((s) => toRing(s.y, s.arms![side]!));
    const last = measured[measured.length - 1];
    // Sobre la axila el corte junta brazo y torso: el hombro sigue el brazo hacia arriba y adentro.
    const top: Ring[] = [
      [0.022, 0.985, 1.0, 1.0],
      [0.042, 0.96, 0.95, 0.98],
      [0.06, 0.92, 0.72, 0.85],
    ].map(([dy, kx, ka, kb]) => ({ y: last.y + dy * H0, x: (last.x ?? 0) * kx, z: last.z, a: last.a * ka, b: last.b * kb }));
    return measured.concat(top.filter((r) => r.y < (neck - 0.01) * H0));
  }) as [Ring[], Ring[]];

  /**
   * Torso para la ROPA, sin los brazos: el cuerpo de la prenda llega hasta el hombro y la manga sube
   * hasta arriba y se une ahí. En hombros y axilas el corte junta brazos y torso; en los costados el
   * contorno se limita al centro del brazo (la manga cubre el resto).
   */
  const CUT_TORSO: Ring[] = TORSO.map((r) => {
    const fy = r.y / H0;
    if (fy < join - 0.045 || !r.r) return r;
    const N = r.r.length;
    const cx = r.x ?? 0;
    const limit = ARMS.map((arm) => {
      const a = at(arm, Math.min(Math.max(r.y, arm[0].y), arm[arm.length - 1].y));
      return Math.abs((a.x ?? 0) - cx);
    });
    const cz = r.z ?? 0;
    const armRings = ARMS.map((arm) => (r.y >= arm[0].y && r.y <= arm[arm.length - 1].y ? at(arm, r.y) : null));
    const onArm = r.r.map((v, j) => {
      const th = ((j + 0.5) / N) * Math.PI * 2;
      if (Math.abs(Math.sin(th)) < 0.6) return false; // pecho y espalda son cuerpo
      const px = cx + v * Math.sin(th);
      const pz = cz + v * Math.cos(th);
      return armRings.some((a) => !!a && Math.hypot(px - (a.x ?? 0), pz - (a.z ?? 0)) < Math.max(a.a, a.b));
    });
    const base = r.r.map((v, j) => {
      if (!onArm[j]) return v;
      let p = 1;
      let q = 1;
      while (p < N && onArm[(j - p + N) % N]) p++;
      while (q < N && onArm[(j + q) % N]) q++;
      if (p >= N) return v;
      const vp = r.r![(j - p + N) % N];
      const vq = r.r![(j + q) % N];
      return vp + ((vq - vp) * p) / (p + q);
    });
    const rr = base.map((v, j) => {
      const th = ((j + 0.5) / N) * Math.PI * 2;
      const s = Math.sin(th);
      if (Math.abs(s) < 0.35) return v;
      const lim = (s < 0 ? limit[0] : limit[1]) / Math.abs(s);
      return Math.min(v, Math.max(lim, 0.04));
    });
    const side = Math.max(rr[Math.floor(N / 4)], rr[Math.floor((3 * N) / 4)]);
    const depth = Math.max(rr[0], rr[Math.floor(N / 2)]);
    return { ...r, r: rr, a: side, b: Math.max(r.b * 0.9, depth) };
  });

  /** Continuidad bajo la axila: cada corte solo puede abrirse un poco respecto del de abajo. */
  const GARMENT_TORSO: Ring[] = (() => {
    const joined = join * H0 - 0.005;
    const out: Ring[] = [];
    for (const r of CUT_TORSO) {
      const prev = out[out.length - 1];
      if (!prev?.r || !r.r || r.y < joined) {
        out.push(r);
        continue;
      }
      const N = r.r.length;
      const px = prev.x ?? 0;
      const pz = prev.z ?? 0;
      const poly = prev.r!.map((v, j): [number, number] => {
        const th = ((j + 0.5) / N) * Math.PI * 2;
        return [px + v * Math.sin(th), pz + v * Math.cos(th)];
      });
      const cx = r.x ?? 0;
      const cz = r.z ?? 0;
      const grow = 1.4 * (r.y - prev.y);
      const rr = r.r.map((v, j) => {
        const th = ((j + 0.5) / N) * Math.PI * 2;
        if (Math.abs(Math.sin(th)) < 0.35) return v;
        const below = rayHit(poly, cx, cz, th);
        return below > 0 ? Math.min(v, below + grow) : v;
      });
      const side = Math.max(rr[Math.floor(N / 4)], rr[Math.floor((3 * N) / 4)]);
      const depth = Math.max(rr[0], rr[Math.floor(N / 2)]);
      out.push({ ...r, r: rr, a: side, b: Math.max(r.b * 0.9, depth) });
    }
    return out;
  })();

  /** Brazos para las MANGAS: desde la axila cada anillo envuelve lo que se le quitó al torso. */
  const CAP = 1.25;
  const SLEEVE_ARMS = ARMS.map((arm, side) =>
    arm.map((a) => {
      if (a.y / H0 < join - 0.045) return a;
      const raw = at(TORSO, a.y);
      const cut = at(GARMENT_TORSO, a.y);
      if (!raw.r || !cut.r) return a;
      const cx = raw.x ?? 0;
      const cz = raw.z ?? 0;
      const ax = a.x ?? 0;
      const az = a.z ?? 0;
      const pts: [number, number][] = [];
      for (let k = 0; k < 72; k++) {
        const th = ((k + 0.5) / 72) * Math.PI * 2;
        const sn = Math.sin(th);
        if ((side === 0 ? -sn : sn) < 0.3) continue;
        const v = radiusAt(raw, th);
        if (v <= radiusAt(cut, th) + 0.002) continue;
        const pt: [number, number] = [cx + v * sn - ax, cz + v * Math.cos(th) - az];
        if (Math.hypot(pt[0], pt[1]) > 0.08) continue;
        pts.push(pt);
      }
      if (!pts.length) return a;
      let x0 = -a.a, x1 = a.a, z0 = -a.b, z1 = a.b;
      for (const [x, z] of pts) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      let A = (x1 - x0) / 2;
      let B = (z1 - z0) / 2;
      let k = 1;
      for (const [x, z] of pts) k = Math.max(k, Math.hypot((x - mx) / A, (z - mz) / B));
      A = Math.min(A * k, a.a * CAP);
      B = Math.min(B * k, a.b * CAP);
      return { ...a, x: ax + mx, z: az + mz, a: A, b: B, r: undefined };
    }),
  ) as [Ring[], Ring[]];

  const BASE = {
    bust: circ(at(TORSO, F.bust * H0 - 0.003).a, at(TORSO, F.bust * H0 - 0.003).b),
    waist: circ(at(TORSO, F.waist * H0).a, at(TORSO, F.waist * H0).b),
    hip: circ(at(TORSO, F.hip * H0).a, at(TORSO, F.hip * H0).b),
  };

  /** Fracciones del cuerpo paramétrico (body.ts) → alturas de este maniquí (la ropa usa las primeras). */
  const REMAP: [number, number][] = [
    [0, 0],
    [0.045, F.ankle],
    [0.285, F.knee],
    [0.455, F.crotch],
    [0.52, F.hip],
    [0.62, F.waist],
    [0.728, F.bust],
    [0.797, F.shoulder],
    [0.826, F.neck],
    [0.875, F.neckTop],
    [1, 1],
  ];

  /** Largos sobre el brazo: la muñeca del cuerpo paramétrico (0,485) cae en la muñeca de este maniquí. */
  const ARM_REMAP: [number, number][] = [
    [0, 0],
    [0.485, F.wrist],
    [0.797, F.shoulder],
    [1, 1],
  ];

  return { H0, F, TORSO, LEGS, ARMS, GARMENT_TORSO, SLEEVE_ARMS, BASE, REMAP, ARM_REMAP };
}

const MODELS = new Map<SilhouetteKey, Model>();
function model(k?: SilhouetteKey | null): Model {
  const key = k ?? DEFAULT_SHAPE;
  let m = MODELS.get(key);
  if (!m) {
    m = buildModel(PROFILES[key]);
    MODELS.set(key, m);
  }
  return m;
}

/* ---------- Deformación por medidas ---------- */

export type Deformer = {
  s: number;
  h: number;
  /** Deforma un punto del maniquí base (metros, altura del modelo). */
  point: (part: Part, x: number, y: number, z: number) => [number, number, number];
};
/** 0 torso/cabeza, 1-2 pierna izq./der., 3-4 brazo izq./der. */
export type Part = 0 | 1 | 2 | 3 | 4;

/**
 * `fit`: ajustar busto, cintura y cadera exactos a las medidas. Con `false` el maniquí queda con
 * la forma de su silueta tal cual (solo cambia la estatura).
 */
export function deformer(m: Measures, shapeKey?: SilhouetteKey | null, fit = true): Deformer {
  const { H0, F, TORSO, LEGS, ARMS, BASE } = model(shapeKey);
  const s = m.H / (H0 * 100);
  // Ancho relativo: medida de la clienta / medida del maniquí (ya escalado por estatura).
  const hipF = fit ? m.C / (BASE.hip * s) : 1;
  const waistF = fit ? m.W / (BASE.waist * s) : 1;
  const bustF = fit ? m.B / (BASE.bust * s) : 1;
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
  const legK = (fy: number) =>
    piecewise(
      [
        [0, 1 + (hipF - 1) * 0.25],
        [F.ankle, 1 + (hipF - 1) * 0.3],
        [F.knee, 1 + (hipF - 1) * 0.45],
        [F.crotch - 0.08, 1 + (hipF - 1) * 0.8],
        [F.crotch, hipF],
      ],
      fy,
    );
  const spread = (fy: number) => piecewise([[0, 1 + (hipF - 1) * 0.5], [F.knee, 1 + (hipF - 1) * 0.7], [F.crotch, hipF]], fy);

  const point = (part: Part, x: number, y: number, z: number): [number, number, number] => {
    const fy = y / H0;
    let nx = x;
    let nz = z;
    if (part === 0) {
      const c = fy < F.neckTop ? at(TORSO, Math.max(y, TORSO[0].y)) : { x: 0, z: 0 };
      const k = fy < F.crotch ? hipF : g(fy);
      const cx = c.x ?? 0;
      const cz = c.z ?? 0;
      nx = cx + (x - cx) * k;
      nz = cz + (z - cz) * k;
    } else if (part <= 2) {
      const c = at(LEGS[part - 1], y);
      const k = legK(fy);
      nx = (c.x ?? 0) * spread(fy) + (x - (c.x ?? 0)) * k;
      nz = (c.z ?? 0) + (z - (c.z ?? 0)) * k;
    } else {
      const c = at(ARMS[part - 3], y);
      const cx = c.x ?? 0;
      const fyc = Math.max(fy, F.crotch);
      const gy = g(fyc);
      // Abajo el brazo se aparta tanto como crece el costado; arriba (axila) se une al escalado del torso.
      const t = smoothstep(F.join - 0.085, F.join, fy);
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

/** A qué parte del cuerpo pertenece un vértice del maniquí base de una silueta. */
function partOf(M: Model, x: number, y: number): Part {
  const { H0, F, TORSO, LEGS, ARMS } = M;
  const fy = y / H0;
  if (fy >= F.hand - 0.01 && fy <= F.join) {
    const arm = ARMS[x < 0 ? 0 : 1];
    if (y >= arm[0].y - 0.01) {
      const c = at(arm, y);
      const leg = LEGS[x < 0 ? 0 : 1];
      const torsoEdge = fy >= F.crotch ? at(TORSO, y).a : at(leg, y).a + Math.abs(at(leg, y).x ?? 0);
      const split = (torsoEdge + Math.abs(c.x ?? 0) - c.a) / 2;
      if (Math.abs(x) > split) return x < 0 ? 3 : 4;
    }
  }
  if (fy < F.crotch) return x < 0 ? 1 : 2;
  return 0;
}

/* ---------- Cuerpo para la ropa ---------- */

export function mannequinBody(m: Measures, shape?: SilhouetteKey | null, fit = true): BodyModel {
  const M = model(shape);
  const { F, LEGS, GARMENT_TORSO, SLEEVE_ARMS, REMAP, ARM_REMAP } = M;
  const d = deformer(m, shape, fit);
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
  const arms = SLEEVE_ARMS.map((a, i) => smooth(a.map(tf((i + 3) as Part)), 2)) as [Ring[], Ring[]];
  const ringAt = (y: number) => at(torso, y);
  const hip = ringAt(F.hip * d.h);
  const waist = ringAt(F.waist * d.h);
  const bust = ringAt(F.bust * d.h - 0.005);
  return {
    h: d.h,
    Y: (f: number) => piecewise(REMAP, f) * d.h,
    armY: (f: number) => piecewise(ARM_REMAP, f) * d.h,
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
  fit = true,
) {
  const d = deformer(m, shape, fit);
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

export function classifyParts(base: THREE.BufferGeometry, shape?: SilhouetteKey | null) {
  const M = model(shape);
  const p = base.attributes.position;
  const parts = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) parts[i] = partOf(M, p.getX(i), p.getY(i));
  return parts;
}
