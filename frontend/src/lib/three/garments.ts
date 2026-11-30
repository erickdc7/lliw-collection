/**
 * Prendas 3D: cada una es el cuerpo con holgura, recortado al largo del diseño,
 * con aberturas (escotes, saco abierto), mangas y botones.
 */
import * as THREE from "three";
import type { CatalogItem, Slot, Swatch } from "../data";
import { findItem } from "../look";
import type { Outfit } from "../store";
import type { BodyModel } from "./body";
import { drape, ease, frontOf, loft, radiusAt, slice, smooth, type Ring } from "./loft";

export type GarmentSpec = {
  slot: Slot;
  design: string;
  color: string;
  pattern?: "rayas";
  sleeve?: "tres-cuartos";
  /** Foto real de la prenda (catálogo): se proyecta sobre el frente. */
  image?: string;
};

export type Piece = {
  key: string;
  geometry: THREE.BufferGeometry;
  color: string;
  pattern?: "rayas";
  kind: "fabric" | "button";
  /** La tela se balancea al girar (faldas, vestidos, faldones del saco). */
  sway?: boolean;
  /** Prenda a la que pertenece (para encuadrar la foto sobre todas sus piezas). */
  slot: Slot;
  image?: string;
};

/** Traduce el look del closet a prendas 3D, en orden de abajo hacia arriba. */
export function resolveOutfit(o: Outfit, catalog: CatalogItem[], palette: Swatch[]): GarmentSpec[] {
  const order: Slot[] = o.mode === "dress" ? ["dr", "bz"] : ["bt", "tp", "bz"];
  return order.flatMap((slot) => {
    const k = o[slot].k;
    if (k === "ninguno") return [];
    const it = findItem(k, catalog);
    if (it) {
      if (!it.model3d) return [];
      return [{ slot, color: it.color ?? "#444", ...it.model3d, image: it.image }];
    }
    return [{ slot, design: k, color: palette[o[slot].c]?.hex ?? "#7B0D26" }];
  });
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Escote o abertura delantera que crece entre `from` y `to`. */
const withGap = (rings: Ring[], from: number, to: number, max: number, below?: { hem: number; max: number }) =>
  rings.map((r) => {
    let gap = r.y >= from ? lerp(0, max, clamp01((r.y - from) / (to - from))) : 0;
    if (below && r.y < from) gap = lerp(0, below.max, clamp01((from - r.y) / (from - below.hem)));
    return { ...r, gap: Math.max(r.gap ?? 0, gap) };
  });

/** Falda/faldón bajo la cadera, que rodea ambas piernas. */
const skirtRings = (b: BodyModel, hem: number, flare: number, e: number, mid?: number): Ring[] => {
  const Y = b.Y;
  const keys: Ring[] = [{ y: hem, a: b.hip.a * flare + e, b: b.hip.b * (0.9 + flare * 0.25) + e, z: -0.008 }];
  if (mid !== undefined)
    keys.push({ y: lerp(hem, Y(0.48), 0.5), a: b.hip.a * mid + e, b: b.hip.b * (0.95 + mid * 0.1) + e, z: -0.009 });
  if (!b.envelope) {
    keys.push({ y: Y(0.485), a: b.hip.a + e, b: b.hip.b + e, z: -0.01 });
    return keys;
  }
  // Arriba empalma con el contorno real de la cadera, para no dejar un escalón.
  keys.push(ease([slice(b.torso, Y(0.485), Y(0.485) + 1e-4)[0]], e)[0]);
  // Con el maniquí real: anillos cada ~3 cm que nunca quedan dentro de las piernas (muslos, rodillas).
  const n = Math.max(3, Math.ceil((keys[keys.length - 1].y - hem) / 0.03));
  const out: Ring[] = [];
  for (let i = 0; i <= n; i++) {
    const y = lerp(hem, keys[keys.length - 1].y, i / n);
    const base = slice(keys, y, y + 1e-4)[0];
    const env = b.envelope(y, base.z ?? 0);
    out.push(
      env
        ? { ...base, r: Array.from({ length: env.length }, (_, j) => Math.max(radiusAt(base, ((j + 0.5) / env.length) * Math.PI * 2), env[j] + e)) }
        : base,
    );
  }
  return out;
};

/**
 * Manga: sigue el brazo (que en el hombro ya envuelve el deltoides) y arriba se cierra en una
 * copa redondeada que entra por debajo del cuerpo del saco, como una manga montada.
 */
const sleeve = (b: BodyModel, side: 0 | 1, endY: number, e: number) => {
  // La cabeza de la manga termina a la altura del hombro (no sube por encima: sin «globos»).
  const sc = b.h / 1.65;
  const tube = ease(slice(b.arms[side], endY, Math.min(b.h * 0.825, b.Y(0.797) - 0.012 * sc)), e);
  const top = tube[tube.length - 1];
  const inward = side === 0 ? 1 : -1; // hacia el cuello
  const cap = [0.45, 0.8, 1].map((t) => {
    const k = Math.cos((t * Math.PI) / 2) * 0.97 + 0.03; // de 1 a casi 0: cúpula cerrada
    return {
      ...top,
      y: top.y + t * 0.024 * sc,
      x: (top.x ?? 0) + inward * t * 0.022,
      a: top.a * k,
      b: top.b * k,
      r: top.r?.map((v) => v * k),
    };
  });
  return smooth(tube.concat(cap), 2);
};

const button = (x: number, y: number, z: number) => {
  const g = new THREE.CylinderGeometry(0.0085, 0.0085, 0.005, 16);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
};

/** Profundidad delantera del perfil a una altura (para apoyar botones). */
const frontZ = (rings: Ring[], y: number) => frontOf(slice(rings, y, y + 0.0001)[0]);

/**
 * `outer`: prenda que va encima (saco). La capa interior se ciñe y no modela lo que queda tapado,
 * así nunca asoma por fuera del saco.
 */
export function garmentPieces(spec: GarmentSpec, b: BodyModel, mult: number, outer?: GarmentSpec): Piece[] {
  const Y = b.Y;
  // Largos sobre el brazo (puños, mangas cortas): en maniquíes de brazos largos la muñeca queda
  // más abajo que la entrepierna, así que van con su propia escala.
  const AY = b.armY ?? Y;
  const s = b.h / 1.65;
  const out: Piece[] = [];
  const base = { color: spec.color, pattern: spec.pattern, kind: "fabric" as const, slot: spec.slot, image: spec.image };
  // Con foto real, botones, lazos y cinturón ya vienen en la imagen: no se modelan aparte.
  const trims = !spec.image;
  const add = (key: string, geometry: THREE.BufferGeometry, extra: Partial<Piece> = {}) =>
    out.push({ key: `${spec.slot}-${key}`, geometry, ...base, ...extra });
  const m = 0.55 + 0.45 * mult; // holgura elegida en la prueba
  // Bajo un saco con mangas: el tronco va ceñido y las mangas solo se ven bajo la manga del saco.
  const covered = outer?.slot === "bz" && outer.design !== "chaleco";
  const outerCuff = outer?.sleeve === "tres-cuartos" ? AY(0.565) : AY(0.493);
  const innerSleeve = (i: 0 | 1, end: number, e: number) => {
    if (!covered) return add(`sleeve${i}`, loft(sleeve(b, i, end, e)));
    if (end >= outerCuff - 0.01) return; // queda tapada por completo
    add(`sleeve${i}`, loft(ease(slice(b.arms[i], end, outerCuff + 0.03), e)));
  };

  if (spec.slot === "bt") {
    const e = 0.009 * m;
    const isPants = spec.design === "recto" || spec.design === "palazzo";
    if (isPants) {
      add("waist", loft(drape(ease(slice(b.torso, Y(0.456), Y(0.635)), e), { drop: 1.5 }), { capBottom: true }));
      b.legs.forEach((leg, i) => {
        const rings = ease(slice(leg, Y(0.04), Y(0.49)), e).map((r) => {
          const below = Y(0.42);
          const min =
            spec.design === "palazzo"
              ? lerp(0.08, 0.135, clamp01((below - r.y) / (below - Y(0.02)))) * s
              : 0.062 * s;
          return {
            ...r,
            a: Math.max(r.a, min),
            b: Math.max(r.b, min * 1.02),
            r: r.r?.map((v) => Math.max(v, min)),
            z: r.z,
          };
        });
        rings.unshift({ ...rings[0], y: Y(0.012) });
        add(`leg${i}`, loft(rings));
      });
    } else {
      const lapiz = spec.design === "lapiz";
      const rings = drape(
        skirtRings(b, Y(0.3), lapiz ? 0.9 : 1.5, e, lapiz ? 0.98 : 1.2).concat(ease(slice(b.torso, Y(0.5), Y(0.635)), e)),
        { drop: 1.2 },
      );
      add("skirt", loft(smooth(rings, 3)), { sway: true });
    }
  }

  if (spec.slot === "tp") {
    const e = covered ? 0.002 : 0.004 * m + 0.002;
    const neck = Y(0.826);
    let rings = drape(ease(slice(b.torso, Y(0.585), neck), e), { drop: 0.45 });
    if (spec.design === "camisera" || spec.design === "lazo") {
      rings = rings.concat([{ y: Y(0.848), a: 0.056 * s + e, b: 0.054 * s + e, z: 0.003, gap: 0 }]);
      rings = withGap(rings, Y(0.795), Y(0.848), spec.design === "camisera" ? 0.9 : 0.4);
    }
    add("body", loft(rings));
    const end = spec.design === "basico" ? AY(0.71) : AY(0.49);
    [0, 1].forEach((i) => innerSleeve(i as 0 | 1, end, e + 0.004));
    if (spec.design === "lazo" && trims) {
      const z = frontZ(rings, Y(0.8)) + 0.012;
      [-1, 1].forEach((side) => {
        const g = new THREE.SphereGeometry(0.026 * s, 20, 14);
        g.scale(1, 0.55, 0.4);
        g.rotateZ(side * 0.35);
        g.translate(side * 0.022 * s, Y(0.8), z);
        add(`bow${side}`, g);
      });
      const tail = new THREE.CylinderGeometry(0.006, 0.009, 0.09 * s, 10);
      tail.translate(0, Y(0.8) - 0.045 * s, z - 0.004);
      add("bowtail", tail);
    }
  }

  if (spec.slot === "dr") {
    const e = 0.007 * m + 0.002;
    const cruzado = spec.design === "cruzado";
    let rings = drape(
      skirtRings(b, Y(0.3), cruzado ? 1.22 : 1.02, e, cruzado ? 1.08 : 1.0).concat(ease(slice(b.torso, Y(0.5), Y(0.826)), e)),
      { drop: cruzado ? 0.6 : 0.5 },
    );
    rings = cruzado ? withGap(rings, Y(0.68), Y(0.826), 1.15) : withGap(rings, Y(0.79), Y(0.826), 1.1);
    add("body", loft(smooth(rings, 2)), { sway: true });
    [0, 1].forEach((i) => innerSleeve(i as 0 | 1, Y(0.735), e + 0.005));
    if (cruzado && trims)
      add(
        "belt",
        loft(ease(slice(b.torso, Y(0.612), Y(0.632)), e + 0.004)),
        { color: new THREE.Color(spec.color).multiplyScalar(0.7).getStyle() },
      );
  }

  if (spec.slot === "bz") {
    const D: Record<string, { hem: number; e: number; btn: number; gap: number; low: number; boxy?: boolean }> = {
      entallado: { hem: 0.5, e: 0.009, btn: 0.6, gap: 1.45, low: 0.32 },
      cruzado: { hem: 0.485, e: 0.013, btn: 0.62, gap: 1.05, low: 0.08 },
      oversize: { hem: 0.465, e: 0.04, btn: 0.62, gap: 1.5, low: 0.35, boxy: true },
      largo: { hem: 0.4, e: 0.013, btn: 0.6, gap: 1.4, low: 0.3 },
      chaleco: { hem: 0.5, e: 0.011, btn: 0.58, gap: 1.75, low: 0.45 },
    };
    const d = D[spec.design] ?? D.entallado;
    const e = d.e * m + 0.003;
    const neck = Y(0.826);
    // El saco va ENCIMA de la blusa: parte de la forma ya caída de una blusa y le suma su holgura,
    // así ninguna capa interior puede asomar por fuera.
    const blouseLayer = drape(ease(slice(b.torso, Y(0.5), neck), 0.009), { drop: 0.45 });
    let upper = ease(blouseLayer, Math.max(0.004, e - 0.006));
    if (d.boxy) upper = upper.map((r) => (r.y < Y(0.76) ? { ...r, a: Math.max(r.a, b.bust.a + e), b: Math.max(r.b, b.bust.b + e * 0.8) } : r));
    const lower =
      d.hem < 0.49
        ? skirtRings(b, Y(d.hem), d.boxy ? 1.08 : 1.05, e, d.hem < 0.45 ? 1.03 : undefined)
        : [];
    // Caída de la tela según el corte: entallado sigue más la cintura; oversize cae casi recto.
    const DROP: Record<string, number> = { entallado: 0.6, cruzado: 0.5, oversize: 0.18, largo: 0.35, chaleco: 0.65 };
    const bodyRings = drape(lower.length ? lower.concat(upper) : ease(slice(b.torso, Y(d.hem), neck), e), {
      drop: DROP[spec.design] ?? 0.5,
      vsmooth: 6,
    });
    const rings = withGap(bodyRings, Y(d.btn), neck, d.gap, {
      hem: Y(d.hem),
      max: d.low,
    });
    add("body", loft(smooth(rings, 2)), { sway: true });
    if (spec.design !== "chaleco") {
      const end = spec.sleeve === "tres-cuartos" ? AY(0.565) : AY(0.493);
      [0, 1].forEach((i) => add(`sleeve${i}`, loft(sleeve(b, i as 0 | 1, end, e * 0.5 + 0.006))));
    }
    const btnColor = new THREE.Color(spec.color).multiplyScalar(0.45).getStyle();
    const ys = spec.design === "cruzado" ? [Y(d.btn) - 0.012, Y(d.btn) - 0.085] : [Y(d.btn) - 0.012, Y(d.btn) - 0.075];
    const xs = spec.design === "cruzado" ? [-0.042 * s, 0.042 * s] : [0];
    if (trims)
      ys.forEach((y, i) =>
      xs.forEach((x, j) =>
        add(`btn${i}${j}`, button(x, y, frontZ(rings, y) + 0.003), { kind: "button", color: btnColor, pattern: undefined, image: undefined }),
      ),
    );
  }

  return out;
}
