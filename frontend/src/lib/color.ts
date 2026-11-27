/**
 * Colorimetría en el navegador: control de calidad de la foto, tono de piel
 * (mediana de píxeles de piel del rostro) y estación. La foto nunca sale del equipo.
 */
import type { SeasonName } from "./data";
import type { SkinResult } from "./store";

export type Check = { level: 0 | 1 | 2; text: string };
export type Analysis = { checks: Check[]; ok: boolean; skin: { lab: [number, number, number]; hex: string } | null };

export function toLab(r: number, g: number, b: number): [number, number, number] {
  const f = (c: number) => {
    c /= 255;
    return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92;
  };
  const R = f(r);
  const G = f(g);
  const B = f(b);
  const t = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  return [116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z))];
}

/** Dibuja la fuente recortada a 480×640 (cover). */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  w: number,
  h: number,
) {
  const tw = 480;
  const th = 640;
  const r = Math.max(tw / w, th / h);
  ctx.canvas.width = tw;
  ctx.canvas.height = th;
  ctx.drawImage(src, (tw - w * r) / 2, (th - h * r) / 2, w * r, h * r);
}

export function analyzeFace(ctx: CanvasRenderingContext2D): Analysis {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const d = ctx.getImageData(0, 0, W, H).data;
  const gray = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];

  const cX = W * 0.5;
  const cY = H * 0.47;
  const rx = W * 0.24;
  const ry = H * 0.33;
  let n = 0, sy = 0, sl = 0, nl = 0, sr = 0, nr = 0, sk = 0, lap = 0;
  const px: [number[], number[], number[]] = [[], [], []];

  for (let y = 2; y < H - 2; y++)
    for (let x = 2; x < W - 2; x++) {
      const ex = (x - cX) / rx;
      const ey = (y - cY) / ry;
      const e = ex * ex + ey * ey;
      if (e > 1) continue;
      const i = y * W + x;
      const Y = gray[i];
      n++;
      sy += Y;
      if (x < cX) { sl += Y; nl++; } else { sr += Y; nr++; }
      const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
      const cb = 128 - 0.1687 * R - 0.3313 * G + 0.5 * B;
      const cr = 128 + 0.5 * R - 0.4187 * G - 0.0813 * B;
      if (cb > 77 && cb < 127 && cr > 133 && cr < 173 && R > G && R > B) {
        sk++;
        if (e < 0.5 && Y > 50 && Y < 235) { px[0].push(R); px[1].push(G); px[2].push(B); }
      }
      const q = 4 * Y - gray[i - 1] - gray[i + 1] - gray[i - W] - gray[i + W];
      lap += q * q;
    }

  const mean = sy / n;
  const bal = Math.abs(sl / nl - sr / nr) / mean;
  const frac = sk / n;
  const sharp = lap / n;
  const med = (a: number[]) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
  const checks: Check[] = [];
  const add = (level: Check["level"], text: string) => checks.push({ level, text });

  if (frac < 0.3 || px[0].length < 150) add(2, "No se detecta el rostro dentro del óvalo. Céntralo y acércate un poco.");
  else add(0, "Rostro enfocado y centrado en el óvalo.");
  if (mean < 75) add(2, "Muy oscura. Ponte frente a una ventana con luz natural.");
  else if (mean > 205) add(2, "Sobreexpuesta. Evita el sol directo y el flash.");
  else add(0, "Luminosidad adecuada.");
  if (sharp < 18) add(2, "La foto está borrosa. Sostén el celular firme y enfoca el rostro.");
  else if (sharp < 35) add(1, "Nitidez justa; si puedes, repite con más luz.");
  else add(0, "Imagen nítida.");
  if (bal > 0.18) add(1, "La luz es despareja (un lado más claro). Gira hacia la ventana.");
  else add(0, "Iluminación uniforme.");

  const ok = !checks.some((c) => c.level === 2);
  if (!ok) return { checks, ok, skin: null };
  const rgb = [med(px[0]), med(px[1]), med(px[2])] as const;
  return {
    checks,
    ok,
    skin: {
      lab: toLab(rgb[0], rgb[1], rgb[2]),
      hex: "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""),
    },
  };
}

/** Estación a partir del color de piel y las respuestas (venas: -1 frío / 1 cálido; metal igual). */
export function classify(
  skin: { lab: [number, number, number]; hex: string },
  vein: number,
  metal: number,
): { season: SeasonName; result: SkinResult } {
  const [L, a, b] = skin.lab;
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  const score = (hue - 55) / 4 + vein + metal;
  const light = L >= 58;
  const season: SeasonName =
    score >= 1 ? (light ? "Primavera" : "Otoño") : score <= -1 ? (light ? "Verano" : "Invierno") : light ? "Verano" : "Otoño";
  const undertone = score >= 1 ? "cálido" : score <= -1 ? "frío" : "neutro";
  const depth = L >= 72 ? "muy clara" : L >= 64 ? "clara" : L >= 55 ? "media" : L >= 45 ? "media oscura" : "profunda";
  return { season, result: { hex: skin.hex, L, depth, undertone } };
}
