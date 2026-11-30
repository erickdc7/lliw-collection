/**
 * Colorimetría con la malla facial de MediaPipe: corrige la luz con el blanco de los ojos, mide la
 * piel en mejillas y frente (sin brillos ni sombras) y clasifica la estación combinando la foto con
 * el cabello, los ojos y la comparación de telas.
 */
import {
  DRAPES,
  EYE_OPTIONS,
  HAIR_OPTIONS,
  SKIN_OPTIONS,
  type DrapeId,
  type EyeId,
  type HairId,
  type SeasonName,
  type SkinId,
} from "./data";
import type { SkinResult } from "./store";
import { toLab, type Analysis, type Check, type Lab, type Sample } from "./color";

type Pt = { x: number; y: number };
type RGB = [number, number, number];

const hexOf = (rgb: number[]) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const sampleOf = (rgb: number[]): Sample => ({ lab: toLab(rgb[0], rgb[1], rgb[2]), hex: hexOf(rgb) });
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};
const medianRGB = (px: number[][]): RGB => [0, 1, 2].map((k) => median(px.map((c) => c[k]))) as RGB;
const luma = (c: number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const hexToLab = (hex: string): Lab => {
  const n = parseInt(hex.slice(1), 16);
  return toLab(n >> 16, (n >> 8) & 255, n & 255);
};

/** Contorno del rostro en la malla de MediaPipe (en orden, desde la frente y alrededor). */
const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150,
  136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

/** Puntos de la malla (478) sobre mejillas y frente: piel sin cejas, labios ni sombras de la nariz. */
const ZONES: Record<string, number[]> = {
  "mejilla izquierda": [50, 101, 118, 117, 123, 205, 187],
  "mejilla derecha": [280, 330, 347, 346, 352, 425, 411],
  frente: [10, 67, 109, 151, 297, 338, 108, 337],
};
/** Iris (centro y borde) y comisuras de cada ojo. */
const IRISES = [
  { c: 468, ring: [469, 470, 471, 472] },
  { c: 473, ring: [474, 475, 476, 477] },
];
/** Comisuras y párpados (arriba, abajo) de cada ojo. */
const EYES = [
  { corners: [33, 133], lids: [159, 145] },
  { corners: [362, 263], lids: [386, 374] },
];
/** Apertura mínima del ojo (párpado a párpado / ancho del ojo) para buscar el blanco. */
const EYE_OPEN_MIN = 0.16;

/**
 * Color del blanco de los ojos bajo una luz neutra (sRGB, relativo al verde). La esclerótica sana es
 * un blanco apenas cálido; a partir de esto se calcula cuánto tiñe la luz de la foto.
 */
const SCLERA_REF = { r: 1.03, b: 0.95 };
/** Cuánto más oscuro (cabello, sombra fuerte) o más claro (fondo, brillo) que la piel puede ser un punto. */
const SPOT_DARKER = 22;
const SPOT_BRIGHTER = 15;
/** Cuánto más oscura que la mejilla más clara puede ser la frente antes de suponer flequillo o sombra. */
const FOREHEAD_DARKER = 12;
/** Cuánto de la corrección se aplica (1 = toda) y su tope, por si la medición del ojo falla. */
const CORR_STRENGTH = 1;
const GAIN_MIN = 0.7;
const GAIN_MAX = 1.45;

/** `faces`: puntos normalizados (0–1) de FaceLandmarker sobre el lienzo `ctx`. */
/**
 * `upscale`: cuánto se agrandó la foto al acercar el rostro (1 = nada). Agrandar suaviza los bordes,
 * así que la exigencia de nitidez baja en la misma proporción.
 */
export function analyzeMesh(ctx: CanvasRenderingContext2D, faces: Pt[][], upscale = 1): Analysis {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const checks: Check[] = [];
  const add = (level: Check["level"], text: string) => checks.push({ level, text });

  if (faces.length === 0) {
    add(2, "No encontramos tu rostro. Mira de frente a la cámara, con buena luz y sin lentes.");
    return { checks, ok: false, skin: null, method: "malla" };
  }
  if (faces.length > 1) add(2, "Hay más de un rostro en la foto. Toma la foto tú sola.");
  const lm = faces[0];
  const xs = lm.map((p) => p.x);
  const ys = lm.map((p) => p.y);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const faceW = box.x1 - box.x0;
  if (faceW < 0.25) add(2, "Tu rostro se ve muy pequeño. Acércate a la cámara.");
  else if (faceW > 0.9) add(1, "Estás muy cerca: aléjate un poco para que entre todo el rostro.");
  else add(0, "Rostro detectado y a buena distancia.");

  // Giro de cabeza: la nariz (1) debe quedar a mitad de camino entre los pómulos (234, 454).
  const yaw = (lm[1].x - (lm[234].x + lm[454].x) / 2) / faceW;
  if (Math.abs(yaw) > 0.12) add(1, "Tienes la cabeza girada. Mira de frente para medir ambas mejillas igual.");

  const face = {
    cx: ((box.x0 + box.x1) / 2) * W,
    top: box.y0 * H,
    chin: (lm[152]?.y ?? box.y1) * H,
    // Punta del mentón: con la cabeza inclinada, el cuello queda bajo el mentón y no bajo el centro de la cara.
    chinX: lm[152] ? lm[152].x * W : undefined,
    w: faceW * W,
  };
  // Para mostrar sobre la foto lo que midió la IA: el contorno del rostro y uno de cada tres puntos.
  const at = (p: Pt): [number, number] => [Math.round(p.x * W * 10) / 10, Math.round(p.y * H * 10) / 10];
  const mesh = {
    oval: FACE_OVAL.filter((i) => lm[i]).map((i) => at(lm[i])),
    pts: lm.filter((_, i) => i < 468 && i % 3 === 0).map(at),
  };

  const d = ctx.getImageData(0, 0, W, H).data;
  const px = (x: number, y: number): RGB => {
    const i = (y * W + x) * 4;
    return [d[i], d[i + 1], d[i + 2]];
  };
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

  // --- Piel (cruda): parches en mejillas y frente ---
  const r = Math.max(3, Math.round(faceW * W * 0.022));
  const raw: { cx: number; cy: number; out: RGB[]; zone: string }[] = [];
  for (const [zone, ids] of Object.entries(ZONES))
    for (const id of ids) {
      const cx = Math.round(lm[id].x * W);
      const cy = Math.round(lm[id].y * H);
      const out: RGB[] = [];
      for (let y = cy - r; y <= cy + r; y++)
        for (let x = cx - r; x <= cx + r; x++) {
          if (!inside(x, y) || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
          const c = px(x, y);
          const Y = luma(c);
          if (Y < 35 || Y > 245) continue; // sombras duras y brillos
          out.push(c);
        }
      raw.push({ cx, cy, out, zone });
    }
  // Puntos que no son piel: cabello o fondo en el borde de una cara girada (mucho más oscuros o más
  // claros que el resto) y la frente entera si el flequillo la tapa (más oscura que las mejillas).
  // Las diferencias moderadas (una mejilla en sombra, rubor) no se descartan: solo se avisan.
  // Referencia: la piel bien iluminada (percentil 70 de las claridades), no la mediana: con flequillo
  // o pelo sobre la mejilla, casi la mitad de los puntos puede caer en el cabello.
  const spotL = raw.map((s) => (s.out.length >= 4 ? sampleOf(medianRGB(s.out)).lab[0] : null));
  const Ls = spotL.filter((l): l is number => l !== null).sort((p, q) => p - q);
  const refL = Ls.length ? Ls[Math.min(Ls.length - 1, Math.floor(Ls.length * 0.7))] : 0;
  let keep = raw.filter(
    (_, i) => spotL[i] !== null && spotL[i]! >= refL - SPOT_DARKER && spotL[i]! <= refL + SPOT_BRIGHTER,
  );
  const zoneL = (zone: string, list: typeof raw) => {
    const v = list.filter((s) => s.zone === zone).map((s) => spotL[raw.indexOf(s)]!);
    return v.length ? median(v) : null;
  };
  const foreL = zoneL("frente", keep);
  const cheekLs = [zoneL("mejilla izquierda", keep), zoneL("mejilla derecha", keep)].filter((v): v is number => v !== null);
  if (foreL !== null && cheekLs.length && foreL < Math.max(...cheekLs) - FOREHEAD_DARKER)
    keep = keep.filter((s) => s.zone !== "frente");
  const used = keep.length >= 8 ? keep : raw;
  const kept = (zone: string) => used.filter((s) => s.zone === zone).length;
  const total = (zone: string) => raw.filter((s) => s.zone === zone).length;
  const rawAll = used.flatMap((s) => s.out);

  // --- Luz: el blanco de los ojos como referencia ---
  const light = rawAll.length ? scleraLight(lm, W, H, px, inside, medianRGB(rawAll)) : null;
  const fix = (c: number[]): RGB => {
    if (!light) return c as RGB;
    const g = light.gains;
    return [clamp(c[0] * g[0], 0, 255), clamp(c[1] * g[1], 0, 255), clamp(c[2] * g[2], 0, 255)];
  };

  // --- Piel con la luz corregida ---
  const spots: NonNullable<Analysis["spots"]> = [];
  const all: number[][] = [];
  const byZone: Record<string, number[][]> = {};
  for (const s of used) {
    const out = s.out.map(fix);
    all.push(...out);
    (byZone[s.zone] ??= []).push(...out);
    if (out.length) spots.push({ x: s.cx, y: s.cy, r, hex: hexOf(medianRGB(out)), zone: s.zone });
  }
  const zoneLab: Record<string, Lab> = {};
  for (const [zone, zr] of Object.entries(byZone)) if (zr.length) zoneLab[zone] = sampleOf(medianRGB(zr)).lab;

  if (all.length < 120) {
    add(2, "No pudimos medir bien la piel. Repite la foto con más luz y el rostro despejado.");
    return { checks, ok: false, skin: null, spots, face, mesh, light, method: "malla" };
  }

  // Sin brillos ni sombras: solo los tonos del medio (entre el 20 % y el 75 % de claridad). Los
  // pómulos y la frente brillan con la luz y aclaran la piel si se los cuenta; las pecas y la
  // sombra del cabello la oscurecen.
  const byY = [...all].sort((p, q) => luma(p) - luma(q));
  const mid = byY.slice(Math.floor(byY.length * 0.2), Math.ceil(byY.length * 0.75));
  const skin = sampleOf(medianRGB(mid));

  const L = skin.lab[0];
  if (L < 30) add(2, "La foto está muy oscura. Ponte frente a una ventana con luz natural.");
  else if (L > 88) add(2, "La foto está sobreexpuesta. Evita el sol directo y el flash.");
  else add(0, "Luz suficiente sobre la piel.");

  if (!light)
    add(
      1,
      "No pudimos ver bien el blanco de tus ojos para corregir la luz (¿ojos cerrados, entrecerrados o con lentes?): el color de la foto cuenta menos. Mira a la cámara con los ojos bien abiertos.",
    );
  else if (light.partial)
    add(
      1,
      `La luz de la foto es muy ${light.cast === "fría" ? "azulada" : "amarillenta"}: la corregimos solo en parte y el color de la foto cuenta menos. Repite junto a una ventana para un resultado más fiable.`,
    );
  else if (light.cast)
    add(
      1,
      `La luz de la foto es ${light.cast === "cálida" ? "amarillenta" : "azulada"}. La corregimos con el blanco de tus ojos, pero con luz de ventana el resultado es más fiable.`,
    );
  else add(0, "Luz corregida con el blanco de tus ojos.");

  if (total("frente") && kept("frente") < total("frente") / 2)
    add(1, "Tu frente está tapada o con sombra (¿flequillo?): medimos tu piel en las mejillas.");
  if (["mejilla izquierda", "mejilla derecha"].some((z) => total(z) && !kept(z)))
    add(1, "El cabello o una sombra tapa una de tus mejillas: medimos la piel donde se ve bien.");

  const left = zoneLab["mejilla izquierda"];
  const right = zoneLab["mejilla derecha"];
  if (left && right && Math.abs(left[0] - right[0]) > 9)
    add(1, "Una mejilla está más iluminada que la otra. Gira hacia la ventana.");
  else add(0, "Iluminación pareja en ambas mejillas.");

  const fore = zoneLab["frente"];
  if (fore && left && Math.hypot(fore[1] - left[1], fore[2] - left[2]) > 10)
    add(1, "La frente y las mejillas tienen tonos muy distintos (¿maquillaje, flequillo o rubor?).");

  // Nitidez dentro de la caja del rostro.
  const gray = (x: number, y: number) => luma(px(x, y));
  let lap = 0;
  let n = 0;
  for (let y = Math.max(1, Math.round(box.y0 * H)); y < Math.min(H - 1, Math.round(box.y1 * H)); y += 2)
    for (let x = Math.max(1, Math.round(box.x0 * W)); x < Math.min(W - 1, Math.round(box.x1 * W)); x += 2) {
      const q = 4 * gray(x, y) - gray(x - 1, y) - gray(x + 1, y) - gray(x, y - 1) - gray(x, y + 1);
      lap += q * q;
      n++;
    }
  const sharp = lap / Math.max(1, n);
  const soft = Math.max(1, upscale) ** 2;
  if (sharp < 25 / soft) add(2, "La foto está borrosa. Sostén el celular firme y enfoca el rostro.");
  else if (sharp < 60 / soft) add(1, "Nitidez justa; si puedes, repite con más luz.");
  else add(0, "Imagen nítida.");

  const ok = !checks.some((c) => c.level === 2);
  return { checks, ok, skin: ok ? skin : null, spots, face, mesh, light, method: "malla" };
}

/**
 * Tinte de la luz medido en el blanco de los ojos: muestras entre el borde del iris y cada comisura
 * (sin llegar al lagrimal, que es rosado), se queda con las que son de verdad blanco de ojo (claras,
 * casi sin color y más claras que la piel: con ojos entrecerrados solo hay párpado) y calcula cuánto
 * hay que subir o bajar rojo y azul para que ese blanco quede como bajo luz neutra.
 */
function scleraLight(
  lm: Pt[],
  W: number,
  H: number,
  px: (x: number, y: number) => RGB,
  inside: (x: number, y: number) => boolean,
  skin: RGB,
): Analysis["light"] {
  const got: RGB[] = [];
  for (const iris of IRISES) {
    const c = lm[iris.c];
    if (!c || iris.ring.some((i) => !lm[i])) continue;
    const cx = c.x * W;
    const cy = c.y * H;
    const ir = iris.ring.reduce((s, i) => s + Math.hypot(lm[i].x * W - cx, lm[i].y * H - cy), 0) / iris.ring.length;
    // Comisuras de este ojo: el par más cercano al iris.
    const e = EYES.reduce((best, p) => {
      const dist = (q: typeof p) =>
        Math.hypot((lm[q.corners[0]].x + lm[q.corners[1]].x) / 2 - c.x, (lm[q.corners[0]].y + lm[q.corners[1]].y) / 2 - c.y);
      return dist(p) < dist(best) ? p : best;
    });
    // Ojo cerrado o muy entrecerrado (sonrisa amplia): no se ve blanco, solo párpado.
    const P = (i: number) => [lm[i].x * W, lm[i].y * H];
    const d2 = (i: number, j: number) => Math.hypot(P(i)[0] - P(j)[0], P(i)[1] - P(j)[1]);
    if (d2(e.lids[0], e.lids[1]) < EYE_OPEN_MIN * d2(e.corners[0], e.corners[1])) continue;
    const pair = e.corners;
    for (const k of pair) {
      const vx = lm[k].x * W - cx;
      const vy = lm[k].y * H - cy;
      const len = Math.hypot(vx, vy);
      if (len < ir * 1.6) continue;
      for (let s = ir * 1.15; s <= Math.min(len * 0.7, ir * 3); s += 0.5)
        for (const dy of [-2, -1, 0, 1, 2]) {
          const x = Math.round(cx + (vx / len) * s);
          const y = Math.round(cy + (vy / len) * s) + dy;
          if (inside(x, y)) got.push(px(x, y));
        }
    }
  }
  if (got.length < 10) return null;
  // El tinte de la luz mueve igual a la piel y al blanco del ojo; lo que los separa es que el blanco
  // es más neutro que la piel: menos rojo y más azul en proporción al verde. Así se distingue del
  // párpado (mismo color que la piel) con cualquier luz y con piel clara u oscura.
  const lc = (p: number[]) => [Math.log((p[0] + 1) / (p[1] + 1)), Math.log((p[2] + 1) / (p[1] + 1))];
  const [sr, sb] = lc(skin);
  const ys = got.map(luma).sort((p, q) => p - q);
  const y90 = ys[Math.floor(ys.length * 0.9)];
  const white = got.filter((p) => {
    const Y = luma(p);
    if (Y < 70 || Y > 250 || Y < 0.7 * y90) return false; // sombras, pestañas y brillos
    const [r, b] = lc(p);
    return r - sr < -0.07 && r - sr > -0.6 && b - sb > 0.03 && b - sb < 0.6;
  });
  if (white.length < 10) return null; // ojos entrecerrados o en sombra: no sirve como referencia
  // Promedio del 60 % central (más estable que la mediana con pocas muestras).
  const trim = (k: number) => {
    const v = white.map((p) => p[k]).sort((p, q) => p - q);
    const part = v.slice(Math.floor(v.length * 0.2), Math.ceil(v.length * 0.8));
    return part.reduce((a, b) => a + b, 0) / part.length;
  };
  const s: RGB = [trim(0), trim(1), trim(2)];
  const rg = s[0] / s[1];
  const bg = s[2] / s[1];
  const gr0 = Math.pow(SCLERA_REF.r / rg, CORR_STRENGTH);
  const gb0 = Math.pow(SCLERA_REF.b / bg, CORR_STRENGTH);
  const gr = clamp(gr0, GAIN_MIN, GAIN_MAX);
  const gb = clamp(gb0, GAIN_MIN, GAIN_MAX);
  // Mantener la claridad: solo se corrige el color de la luz, no la exposición.
  const k = 1 / (0.299 * gr + 0.587 + 0.114 * gb);
  const gains: [number, number, number] = [gr * k, k, gb * k];
  const lb = Math.log(gb);
  const lr = Math.log(gr);
  const cast = lb - lr > 0.14 ? "cálida" : lr - lb > 0.14 ? "fría" : null;
  return { gains, cast, partial: gr !== gr0 || gb !== gb0 };
}

/**
 * Cuánto creerle al tono (cálido/frío) que mide la foto: entero si la luz se corrigió con el blanco
 * de los ojos; menos si la luz era tan teñida que la corrección llegó a su tope, y poco si no hubo
 * referencia (una luz amarilla o azulada cambia el tono de la piel por completo).
 */
export function photoTrust(light: Analysis["light"]): number {
  if (!light) return 0.4;
  return light.partial ? 0.6 : 1;
}

export type Answers = {
  hair: HairId;
  eye: EyeId;
  skin: SkinId;
  drapes: Partial<Record<DrapeId, number>>;
  /** 0–1: confianza en el tono de la foto (ver `photoTrust`). */
  trust?: number;
  /** Test sin foto: temperatura de las preguntas de venas y metal (−2 a +2), en lugar de las telas. */
  self?: number;
};

/** Peso de la respuesta de la clienta en la claridad de la piel (el resto lo pone la foto). */
const SKIN_ANSWER_WEIGHT = 0.8;

/**
 * Estación a partir de la piel (foto con la luz corregida), el cabello y los ojos, y la comparación
 * de telas. Dos ejes, como en la colorimetría de cuatro estaciones:
 *  - temperatura: cálida (Primavera, Otoño) o fría (Verano, Invierno);
 *  - dentro de cada una: clara y viva (Primavera) o profunda y suave (Otoño); con contraste e
 *    intensidad (Invierno) o suave (Verano).
 * Si un cambio chico en cualquiera de los dos ejes da otra estación, se informa como vecina.
 */
export function classifySeason(skin: Sample, ans: Answers): { season: SeasonName; result: SkinResult } {
  const [Lphoto, a, b] = skin.lab;
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  const hair = HAIR_OPTIONS.find((h) => h.id === ans.hair) ?? HAIR_OPTIONS[1];
  const eye = EYE_OPTIONS.find((e) => e.id === ans.eye) ?? EYE_OPTIONS[0];
  const own = SKIN_OPTIONS.find((s) => s.id === ans.skin);
  // Claridad: sobre todo la respuesta (la de la foto cambia con la exposición de la cámara).
  const L = own ? SKIN_ANSWER_WEIGHT * own.L + (1 - SKIN_ANSWER_WEIGHT) * Lphoto : Lphoto;
  const dr = (k: DrapeId) => clamp(ans.drapes[k] ?? 0, -1, 1);
  const tempDrapes = DRAPES.filter((p) => p.id !== "intensidad").reduce((s, p) => s + dr(p.id), 0);

  // Temperatura: piel (tono amarillo vs rosado), cabello, ojos y telas. En pieles muy claras el
  // ángulo del tono se mueve varios grados entre fotos, por eso pesa con un tope.
  const photo = clamp((hue - 55) / 5, -1.5, 1.5) * clamp(ans.trust ?? 1, 0, 1);
  const T = photo + hair.temp + 0.5 * eye.temp + 0.75 * (tempDrapes + clamp(ans.self ?? 0, -2, 2));

  // Contraste: piel contra cabello y ojos (claridad).
  const hairL = hexToLab(hair.hex)[0];
  const contrastV = Math.max(Math.abs(L - hairL), Math.abs(L - eye.L));
  const contrast = contrastV >= 45 ? "alto" : contrastV >= 28 ? "medio" : "bajo";

  // Segundo eje: Primavera (clara, viva) frente a Otoño (profunda, suave); el cabello muy oscuro
  // apunta a Otoño…
  const I = dr("intensidad");
  const spring = (L - 62) / 6 + 0.8 * I + (contrast === "bajo" ? -0.5 : 0) + (hairL < 20 ? -0.8 : 0);
  // …e Invierno (contraste e intensidad) frente a Verano (suave).
  const winter = (contrastV - 40) / 8 + 0.8 * I + (L < 50 ? 1 : 0);

  const warm = (t: number) => t > 0 || (t === 0 && photo >= 0);
  const pick = (t: number, s: number, w: number): SeasonName =>
    warm(t) ? (s >= 0 ? "Primavera" : "Otoño") : w >= 0 ? "Invierno" : "Verano";
  const season = pick(T, spring, winter);

  const votes = new Map<SeasonName, number>();
  for (const dt of [-0.9, 0, 0.9])
    for (const dx of [-0.5, 0, 0.5]) {
      const s2 = pick(T + dt, spring + dx, winter + dx);
      if (s2 !== season) votes.set(s2, (votes.get(s2) ?? 0) + 1);
    }
  const near = [...votes.entries()].sort((p, q) => q[1] - p[1])[0]?.[0];

  const undertone = T >= 1 ? "cálido" : T <= -1 ? "frío" : "neutro";
  const depth = L >= 72 ? "muy clara" : L >= 64 ? "clara" : L >= 55 ? "media" : L >= 45 ? "media oscura" : "profunda";
  return {
    season,
    result: {
      hex: skin.hex,
      L,
      depth,
      undertone,
      contrast,
      ...(undertone === "neutro" ? { lean: warm(T) ? "cálido" : "frío" } : {}),
      ...(near ? { near } : {}),
    },
  };
}
