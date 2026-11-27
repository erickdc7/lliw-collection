/**
 * Colorimetría con la malla facial de MediaPipe: mide la piel en mejillas y frente,
 * el iris para el contraste, y clasifica la estación.
 */
import type { SeasonName } from "./data";
import type { SkinResult } from "./store";
import { toLab, type Analysis, type Check, type Lab, type Sample } from "./color";

type Pt = { x: number; y: number };

const hexOf = (rgb: number[]) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const sampleOf = (rgb: number[]): Sample => ({ lab: toLab(rgb[0], rgb[1], rgb[2]), hex: hexOf(rgb) });
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};
export const hexToLab = (hex: string): Lab => {
  const n = parseInt(hex.slice(1), 16);
  return toLab(n >> 16, (n >> 8) & 255, n & 255);
};

/** Puntos de la malla (478) sobre mejillas y frente: piel sin cejas, labios ni sombras de la nariz. */
const ZONES: Record<string, number[]> = {
  "mejilla izquierda": [50, 101, 118, 117, 123, 205, 187],
  "mejilla derecha": [280, 330, 347, 346, 352, 425, 411],
  frente: [10, 67, 109, 151, 297, 338, 108, 337],
};
const IRIS = [468, 473];

/** `faces`: puntos normalizados (0–1) de FaceLandmarker sobre el lienzo `ctx`. */
export function analyzeMesh(ctx: CanvasRenderingContext2D, faces: Pt[][]): Analysis {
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

  const d = ctx.getImageData(0, 0, W, H).data;
  const r = Math.max(3, Math.round(faceW * W * 0.022));
  const spots: NonNullable<Analysis["spots"]> = [];
  const all: [number[], number[], number[]] = [[], [], []];
  const zoneLab: Record<string, Lab> = {};

  const patch = (p: Pt, rad: number) => {
    const cx = Math.round(p.x * W);
    const cy = Math.round(p.y * H);
    const out: number[][] = [];
    for (let y = cy - rad; y <= cy + rad; y++)
      for (let x = cx - rad; x <= cx + rad; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H || (x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
        const i = (y * W + x) * 4;
        const Y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (Y < 35 || Y > 245) continue; // sombras duras y brillos
        out.push([d[i], d[i + 1], d[i + 2]]);
      }
    return { cx, cy, out };
  };

  for (const [zone, ids] of Object.entries(ZONES)) {
    const zr: [number[], number[], number[]] = [[], [], []];
    for (const id of ids) {
      const { cx, cy, out } = patch(lm[id], r);
      for (const c of out)
        for (let k = 0; k < 3; k++) {
          zr[k].push(c[k]);
          all[k].push(c[k]);
        }
      if (out.length) spots.push({ x: cx, y: cy, r, hex: hexOf([0, 1, 2].map((k) => median(out.map((c) => c[k])))), zone });
    }
    if (zr[0].length) zoneLab[zone] = sampleOf(zr.map(median)).lab;
  }

  if (all[0].length < 120) {
    add(2, "No pudimos medir bien la piel. Repite la foto con más luz y el rostro despejado.");
    return { checks, ok: false, skin: null, spots, method: "malla" };
  }

  const skin = sampleOf(all.map(median));
  const L = skin.lab[0];
  if (L < 30) add(2, "La foto está muy oscura. Ponte frente a una ventana con luz natural.");
  else if (L > 88) add(2, "La foto está sobreexpuesta. Evita el sol directo y el flash.");
  else add(0, "Luz suficiente sobre la piel.");

  const left = zoneLab["mejilla izquierda"];
  const right = zoneLab["mejilla derecha"];
  if (left && right && Math.abs(left[0] - right[0]) > 9)
    add(1, "Una mejilla está más iluminada que la otra. Gira hacia la ventana.");
  else add(0, "Iluminación pareja en ambas mejillas.");

  const fore = zoneLab["frente"];
  if (fore && left && Math.hypot(fore[1] - left[1], fore[2] - left[2]) > 10)
    add(1, "La frente y las mejillas tienen tonos muy distintos (¿maquillaje, flequillo o rubor?).");

  // Nitidez dentro de la caja del rostro.
  const gray = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  };
  let lap = 0;
  let n = 0;
  for (let y = Math.max(1, Math.round(box.y0 * H)); y < Math.min(H - 1, Math.round(box.y1 * H)); y += 2)
    for (let x = Math.max(1, Math.round(box.x0 * W)); x < Math.min(W - 1, Math.round(box.x1 * W)); x += 2) {
      const q = 4 * gray(x, y) - gray(x - 1, y) - gray(x + 1, y) - gray(x, y - 1) - gray(x, y + 1);
      lap += q * q;
      n++;
    }
  const sharp = lap / Math.max(1, n);
  if (sharp < 25) add(2, "La foto está borrosa. Sostén el celular firme y enfoca el rostro.");
  else if (sharp < 60) add(1, "Nitidez justa; si puedes, repite con más luz.");
  else add(0, "Imagen nítida.");

  // Iris: ayuda a medir el contraste del rostro.
  const iris: number[][] = [];
  for (const id of IRIS) if (lm[id]) iris.push(...patch(lm[id], Math.max(2, Math.round(r * 0.5))).out);
  const eye = iris.length > 6 ? sampleOf([0, 1, 2].map((k) => median(iris.map((c) => c[k])))) : null;

  const ok = !checks.some((c) => c.level === 2);
  return { checks, ok, skin: ok ? skin : null, eye, spots, method: "malla" };
}

/**
 * Estación a partir de la piel, el contraste con cabello y ojos, y las respuestas
 * (venas y metal: -1 frío, 1 cálido).
 */
export function classifySeason(
  skin: Sample,
  vein: number,
  metal: number,
  hairHex?: string,
  eye?: Sample | null,
): { season: SeasonName; result: SkinResult } {
  const [L, a, b] = skin.lab;
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  const score = (hue - 55) / 4 + vein + metal;
  const undertone = score >= 1 ? "cálido" : score <= -1 ? "frío" : "neutro";
  const hairL = hairHex ? hexToLab(hairHex)[0] : L - 40;
  const contrastV = Math.max(Math.abs(L - hairL), eye ? Math.abs(L - eye.lab[0]) : 0);
  const contrast = contrastV >= 45 ? "alto" : contrastV >= 28 ? "medio" : "bajo";
  let season: SeasonName;
  if (undertone === "cálido") season = L >= 66 || (L >= 58 && contrast !== "bajo") ? "Primavera" : "Otoño";
  else if (undertone === "frío") season = contrast === "alto" || L < 50 ? "Invierno" : "Verano";
  else season = contrast === "alto" ? "Invierno" : L >= 62 ? "Verano" : "Otoño";
  const depth = L >= 72 ? "muy clara" : L >= 64 ? "clara" : L >= 55 ? "media" : L >= 45 ? "media oscura" : "profunda";
  return { season, result: { hex: skin.hex, L, depth, undertone, contrast } };
}
