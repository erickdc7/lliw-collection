/**
 * Colorimetría en el navegador: control de calidad de la foto, tono de piel
 * (mediana de píxeles de piel del rostro) y estación. La foto nunca sale del equipo.
 */

export type Check = { level: 0 | 1 | 2; text: string };
export type Lab = [number, number, number];
export type Sample = { lab: Lab; hex: string };
export type Analysis = {
  checks: Check[];
  ok: boolean;
  skin: Sample | null;
  /** Zonas medidas, en píxeles del lienzo 480×640, para dibujarlas sobre la foto. */
  spots?: { x: number; y: number; r: number; hex: string; zone: string }[];
  /** Rostro en píxeles del lienzo: centro, frente, mentón y ancho (para las telas de comparación). */
  face?: Face;
  /** Lo que encontró la malla facial, en píxeles del lienzo: contorno del rostro y una muestra de sus puntos. */
  mesh?: { oval: [number, number][]; pts: [number, number][] };
  /** Corrección de luz con el blanco de los ojos (null: no se pudo medir). */
  light?: { gains: [number, number, number]; cast: "cálida" | "fría" | null; partial?: boolean } | null;
  method: "malla" | "ovalo";
};
export type Face = { cx: number; top: number; chin: number; w: number; chinX?: number };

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

/** Color «#rrggbb» a Lab (lo usan el resultado del test y las recomendaciones de prendas). */
export function hexToLab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return toLab(n >> 16, (n >> 8) & 255, n & 255);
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

/** Rostro más chico que esto (fracción del ancho del lienzo) se vuelve a recortar de la foto original. */
export const ZOOM_BELOW = 0.38;
/** Ancho mínimo del rostro en la foto original (px) para que el recorte tenga detalle suficiente. */
const ZOOM_MIN_PX = 100;

/**
 * Fotos de cuerpo entero o de medio cuerpo: el rostro queda chico en el lienzo de 480×640, pero la
 * foto original suele tener resolución de sobra. Se vuelve a dibujar el lienzo recortando la foto
 * original alrededor del rostro (con cuello y hombros para la comparación de telas).
 * `box`: caja del rostro en coordenadas normalizadas del lienzo actual (dibujado con `drawCover`).
 * Devuelve cuánto se agrandó la foto (px del lienzo por px de la original), o 0 si el rostro es
 * demasiado chico incluso en la original.
 */
export function zoomToFace(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  w: number,
  h: number,
  box: { x0: number; x1: number; y0: number; y1: number },
): number {
  const TW = 480;
  const TH = 640;
  const r = Math.max(TW / w, TH / h);
  const ox = (TW - w * r) / 2;
  const oy = (TH - h * r) / 2;
  const x0 = (box.x0 * TW - ox) / r;
  const x1 = (box.x1 * TW - ox) / r;
  const y0 = (box.y0 * TH - oy) / r;
  const fw = x1 - x0;
  if (fw < ZOOM_MIN_PX) return 0;
  const cw = fw / 0.46;
  const ch = (cw * TH) / TW;
  const sx = (x0 + x1) / 2 - cw / 2;
  const sy = y0 - ch * 0.18;
  // Solo la parte del recorte que cae dentro de la foto; el resto queda de un fondo neutro.
  const ix0 = Math.max(0, sx);
  const iy0 = Math.max(0, sy);
  const ix1 = Math.min(w, sx + cw);
  const iy1 = Math.min(h, sy + ch);
  const k = TW / cw;
  ctx.canvas.width = TW;
  ctx.canvas.height = TH;
  ctx.fillStyle = "#e9e1dd";
  ctx.fillRect(0, 0, TW, TH);
  ctx.drawImage(src, ix0, iy0, ix1 - ix0, iy1 - iy0, (ix0 - sx) * k, (iy0 - sy) * k, (ix1 - ix0) * k, (iy1 - iy0) * k);
  return k;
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
  // Rostro supuesto: el óvalo guía.
  const face = { cx: cX, top: cY - ry, chin: cY + ry * 0.92, w: rx * 1.7 };
  if (!ok) return { checks, ok, skin: null, face, method: "ovalo" };
  add(1, "Sin corrección de luz: no pudimos ubicar tus ojos. El resultado depende más de la luz de la foto.");
  const rgb = [med(px[0]), med(px[1]), med(px[2])] as const;
  return {
    checks,
    ok,
    skin: {
      lab: toLab(rgb[0], rgb[1], rgb[2]),
      hex: "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""),
    },
    face,
    light: null,
    method: "ovalo",
  };
}
