/**
 * Prueba sobre foto: llama al backend (FastAPI → OpenAI, o Hugging Face de respaldo) y guarda la foto
 * de la clienta y los resultados en IndexedDB para no repetir generaciones.
 */
import { del, get, keys, set } from "idb-keyval";
import type { CatalogItem } from "./data";
import { personArea, type Box, type Oval } from "./vision";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

const PHOTO_KEY = "lliw-photo";
const RESULT_PREFIX = "lliw-tryon:";

export type StoredPhoto = { id: string; blob: Blob };

/** Ley N.° 29733: la foto y sus pruebas se borran solas a los 30 días (o antes, si la clienta las borra). */
export const PHOTO_MAX_DAYS = 30;

/** El id de la foto es la fecha en que se guardó (ms en base 36). */
const savedAt = (p: StoredPhoto) => parseInt(p.id, 36);

export async function loadPhoto() {
  const photo = (await get<StoredPhoto>(PHOTO_KEY)) ?? null;
  if (photo && !(Date.now() - savedAt(photo) < PHOTO_MAX_DAYS * 864e5)) {
    await clearPhoto();
    return null;
  }
  return photo;
}

/** Día en que la foto se borrará sola, para mostrárselo a la clienta. */
export const photoExpiry = (p: StoredPhoto) => new Date(savedAt(p) + PHOTO_MAX_DAYS * 864e5);

export async function savePhoto(blob: Blob): Promise<StoredPhoto> {
  const photo = { id: Date.now().toString(36), blob };
  await clearPhoto();
  await set(PHOTO_KEY, photo);
  return photo;
}

export async function clearPhoto() {
  await del(PHOTO_KEY);
  const all = await keys();
  await Promise.all(all.filter((k) => String(k).startsWith(RESULT_PREFIX)).map((k) => del(k)));
}

const resultKey = (photoId: string, lookId: string) => `${RESULT_PREFIX}${photoId}:${lookId}`;

export async function loadResults(photoId: string) {
  const all = (await keys()).map(String).filter((k) => k.startsWith(resultKey(photoId, "")));
  const out: { lookId: string; blob: Blob }[] = [];
  for (const k of all) {
    const blob = await get<Blob>(k);
    if (blob) out.push({ lookId: k.slice(resultKey(photoId, "").length), blob });
  }
  return out;
}

/**
 * Reduce la foto de la clienta (máx. 2048 px de alto) antes de guardarla. Se guarda con más detalle del
 * que usa la IA porque a la IA solo va el recuadro de la persona: si sale pequeña en la foto, ese
 * recuadro todavía tiene buena resolución.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const r = Math.min(1, 2048 / bmp.height);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * r);
  c.height = Math.round(bmp.height * r);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; // PNG con transparencia → fondo blanco, no negro
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.9));
}

/** Lo que la web sabe de la foto y del intento, para que el backend arme las instrucciones de la IA. */
export type TryOnHints = {
  /** La revisión de la foto vio la ropa de arriba y de abajo casi del mismo color. */
  sameColor?: boolean;
  /** 0 la primera vez; sube con cada «Otra versión» (el backend cambia el énfasis de las instrucciones). */
  attempt?: number;
};

/**
 * Todo el look en una sola petición: la foto, una foto por prenda y sus datos de catálogo en formato fijo
 * (tipo, nombre, color y largo). El backend arma con eso las instrucciones para la IA; nunca recibe texto
 * libre de la web.
 */
/** Orden en que se le presentan las prendas a la IA: de adentro hacia afuera y de arriba hacia abajo. */
const LAYER = { tp: 0, bz: 1, dr: 2, bt: 3 } as const;

async function callApi(person: Blob, look: CatalogItem[], hints: TryOnHints, signal?: AbortSignal): Promise<Blob> {
  const garments = [...look].sort((a, b) => LAYER[a.type] - LAYER[b.type]);
  const form = new FormData();
  form.append("person", person, "person.jpg");
  for (const g of garments) {
    // La versión preparada para la IA (3:4 sobre blanco); las prendas cargadas por el taller usan su foto.
    const blob = await (await fetch(g.tryon ?? g.image)).blob();
    form.append("garment", blob, "garment.png");
  }
  form.append(
    "spec",
    JSON.stringify({
      garments: garments.map((g) => ({
        type: g.type,
        name: g.name.slice(0, 80),
        color: /^#[0-9a-f]{6}$/i.test(g.color ?? "") ? g.color : null,
        hem: g.hem ?? null,
      })),
      same_color: !!hints.sameColor,
      attempt: hints.attempt ?? 0,
    }),
  );
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/tryon`, { method: "POST", body: form, signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("No pudimos conectar con la prueba en tu foto. Revisa tu conexión e intenta de nuevo en unos minutos.");
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new Error(
      res.status === 429
        ? (detail?.detail ?? "Se agotó por hoy la cuota gratuita de la IA. Intenta mañana.")
        : res.status === 502
          ? "El modelo de IA está ocupado o caído en este momento. Intenta de nuevo en unos minutos."
          : (detail?.detail ?? `Error ${res.status} del servidor.`),
    );
  }
  return res.blob();
}

const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const jpeg = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.92));

/** El recuadro de la persona como imagen aparte, a no más de 1280 px de alto (la IA trabaja a 1024). */
function cut(photo: ImageBitmap, b: Box) {
  const r = Math.min(1, 1280 / b.h);
  const c = canvasOf(Math.round(b.w * r), Math.round(b.h * r));
  c.getContext("2d")!.drawImage(photo, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height);
  return jpeg(c);
}

/** Rampa de transparencia para difuminar un borde (curva suave, no una línea recta). */
function fade(ctx: CanvasRenderingContext2D, horizontal: boolean, len: number, f: number, start: boolean, end: boolean) {
  const g = horizontal ? ctx.createLinearGradient(0, 0, len, 0) : ctx.createLinearGradient(0, 0, 0, len);
  const t = Math.min(0.5, f / len);
  const ease = [0, 0.1, 0.5, 0.9, 1];
  ease.forEach((a, i) => {
    const at = (t * i) / (ease.length - 1);
    g.addColorStop(at, `rgb(0 0 0 / ${start ? a : 1})`);
    g.addColorStop(1 - at, `rgb(0 0 0 / ${end ? a : 1})`);
  });
  return g;
}

/* ---------- Pegado selectivo ---------- */

/*
 * La IA devuelve el recuadro entero redibujado a 768 × 1024: también la cara, el pelo, las piernas y el
 * fondo, que no tenía que tocar. En las pruebas, la cara volvía unas 6 veces menos nítida (y con los
 * dientes, los labios o los aretes cambiados). Por eso de la IA se toma solo lo que cambió de verdad (la
 * prenda) y el resto queda de la foto original, a su resolución. La cara se conserva siempre.
 *
 * Se compara en una copia de 256 px de ancho: ahí el ruido del JPEG no cuenta y es rápido. Valores
 * calibrados con dos pruebas reales (blazer sobre camisa y sobre blusa estampada).
 */
const WORK = 256;
/** Diferencia de color (0 a 255) desde la que un píxel se considera cambiado. Fuera de la prenda la IA cambia ~2. */
const CHANGED = 20;

type Grid = { w: number; h: number; d: Uint8Array };

/**
 * Dilata (agranda) o erosiona (achica) la zona, `times` veces; vecinos en cruz o en cuadrado de 3 × 3.
 * Fuera del lienzo cuenta como vacío (como en scipy, donde se calibró). Escrito con índices y sin
 * funciones internas: corre sobre ~90 000 píxeles varias veces y tiene que ser instantáneo.
 */
function morph(g: Grid, times: number, grow: boolean, square: boolean): Grid {
  const { w, h } = g;
  let d = g.d;
  for (let t = 0; t < times; t++) {
    const out = new Uint8Array(d.length);
    for (let y = 0; y < h; y++) {
      const up = y > 0;
      const down = y < h - 1;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const left = x > 0;
        const right = x < w - 1;
        if (grow) {
          out[i] =
            d[i] ||
            (left && d[i - 1]) ||
            (right && d[i + 1]) ||
            (up && d[i - w]) ||
            (down && d[i + w]) ||
            (square &&
              ((up && left && d[i - w - 1]) ||
                (up && right && d[i - w + 1]) ||
                (down && left && d[i + w - 1]) ||
                (down && right && d[i + w + 1])))
              ? 1
              : 0;
        } else {
          out[i] =
            d[i] &&
            left &&
            right &&
            up &&
            down &&
            d[i - 1] &&
            d[i + 1] &&
            d[i - w] &&
            d[i + w] &&
            (!square || (d[i - w - 1] && d[i - w + 1] && d[i + w - 1] && d[i + w + 1]))
              ? 1
              : 0;
        }
      }
    }
    d = out;
  }
  return { w, h, d };
}

/** Rellena los huecos encerrados (partes de la prenda del mismo color que la ropa de antes). */
function fillHoles(g: Grid): Grid {
  const { w, h, d } = g;
  const outside = new Uint8Array(d.length);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (outside[i] || d[i]) continue;
    outside[i] = 1;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < (h - 1) * w) stack.push(i + w);
  }
  return { w, h, d: outside.map((o) => (o ? 0 : 1)) };
}

/** Quita las manchitas sueltas (menos del 0,2 % del recuadro): ruido, no prenda. */
function dropSpecks(g: Grid): Grid {
  const { w, h, d } = g;
  const seen = new Uint8Array(d.length);
  const out = new Uint8Array(d.length);
  const min = 0.002 * w * h;
  for (let s = 0; s < d.length; s++) {
    if (!d[s] || seen[s]) continue;
    const part: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      part.push(i);
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < d.length && d[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (part.length > min) for (const i of part) out[i] = 1;
  }
  return { w, h, d: out };
}

/** Desenfoque de caja de radio 1 sobre canales intercalados (3 pasadas ≈ desenfoque gaussiano). */
function soften(a: Float32Array, w: number, h: number, ch: number, passes: number) {
  let src = a;
  const row = w * ch;
  for (let p = 0; p < passes; p++) {
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * row + x * ch;
        const l = x > 0 ? i - ch : i;
        const r = x < w - 1 ? i + ch : i;
        for (let c = 0; c < ch; c++) tmp[i + c] = (src[l + c] + src[i + c] + src[r + c]) / 3;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * row + x * ch;
        const u = y > 0 ? i - row : i;
        const d = y < h - 1 ? i + row : i;
        for (let c = 0; c < ch; c++) out[i + c] = (tmp[u + c] + tmp[i + c] + tmp[d + c]) / 3;
      }
    src = out;
  }
  return src;
}

/** Píxeles RGB de una imagen dibujada a w × h, como números (para compararlos). */
function rgbOf(draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number) {
  const c = canvasOf(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  draw(ctx);
  const px = ctx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h * 3);
  for (let i = 0, j = 0; i < px.length; i += 4, j += 3) {
    out[j] = px[i];
    out[j + 1] = px[i + 1];
    out[j + 2] = px[i + 2];
  }
  return out;
}

/**
 * Máscara (en un lienzo chico, en su canal alfa) de lo que la IA cambió: la prenda nueva, sin la cara.
 * Null si no conviene usarla: entonces se pega el recuadro entero, como antes.
 */
function changedMask(photo: ImageBitmap, dressed: HTMLCanvasElement, b: Box, face: Oval | null) {
  const w = WORK;
  const h = Math.max(1, Math.round((b.h * WORK) / b.w));
  const before = soften(rgbOf((ctx) => ctx.drawImage(photo, b.x, b.y, b.w, b.h, 0, 0, w, h), w, h), w, h, 3, 2);
  const after = soften(rgbOf((ctx) => ctx.drawImage(dressed, 0, 0, w, h), w, h), w, h, 3, 2);
  let g: Grid = { w, h, d: new Uint8Array(w * h) };
  for (let i = 0; i < w * h; i++) {
    let s = 0;
    for (let c = 0; c < 3; c++) s += (before[i * 3 + c] - after[i * 3 + c]) ** 2;
    g.d[i] = Math.sqrt(s / 3) > CHANGED ? 1 : 0;
  }
  g = morph(morph(g, 1, false, false), 1, true, false); // quitar puntos sueltos
  g = morph(morph(g, 4, true, true), 4, false, true); // unir la prenda en una sola zona
  g = dropSpecks(fillHoles(g));
  const area = g.d.reduce((s, v) => s + v, 0) / (w * h);
  // Casi nada cambió (la IA falló) o casi todo (el resultado salió corrido): mejor no adivinar.
  if (area < 0.01 || area > 0.6) return null;
  // Margen: el borde difuminado cae donde la foto y el resultado ya coinciden (sin «fantasmas» de la
  // prenda vieja, como una manga más ancha que la nueva).
  g = morph(g, 4, true, false);
  const m = new Float32Array(w * h);
  const k = WORK / b.w;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = g.d[y * w + x];
      if (v && face) {
        const dx = (x - (face.cx - b.x) * k) / (face.rx * k);
        const dy = (y - (face.cy - b.y) * k) / ((y < (face.cy - b.y) * k ? face.top : face.bottom) * k);
        if (dx * dx + dy * dy <= 1) v = 0;
      }
      m[y * w + x] = v;
    }
  }
  const soft = soften(m, w, h, 1, 3);
  const c = canvasOf(w, h);
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) img.data[i * 4 + 3] = Math.round(soft[i] * 255);
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Pone el recuadro ya vestido de vuelta en su lugar de la foto completa: solo la prenda (ver arriba). Donde
 * el recuadro no llega al borde de la foto, su orilla se difumina para que no se note la unión. El
 * resultado tiene el mismo tamaño que la foto original, así el antes y el después coinciden al compararlos.
 */
async function paste(photo: ImageBitmap, part: Blob, b: Box, face: Oval | null, hemY: number | null) {
  const W = photo.width;
  const H = photo.height;
  const dressed = await createImageBitmap(part);
  const layer = canvasOf(b.w, b.h);
  const lx = layer.getContext("2d")!;
  lx.imageSmoothingQuality = "high";
  lx.drawImage(dressed, 0, 0, b.w, b.h);
  dressed.close();
  const mask = changedMask(photo, layer, b, face);
  const f = Math.max(10, Math.round(Math.min(b.w, b.h) * 0.04));
  lx.globalCompositeOperation = "destination-in";
  if (mask) lx.drawImage(mask, 0, 0, b.w, b.h);
  // Bajo el largo de la prenda vuelve la foto original. El corte se hace a resolución completa y casi
  // seco (6 px), como una basta: hecho en la máscara chica, la prenda parecía desvanecerse.
  if (hemY !== null && hemY - b.y < b.h) {
    const at = hemY - b.y;
    const cut = lx.createLinearGradient(0, at - 3, 0, at + 3);
    cut.addColorStop(0, "rgb(0 0 0 / 0)");
    cut.addColorStop(1, "rgb(0 0 0 / 1)");
    lx.globalCompositeOperation = "destination-out";
    lx.fillStyle = cut;
    lx.fillRect(0, Math.max(0, at - 3), b.w, b.h - Math.max(0, at - 3));
    lx.globalCompositeOperation = "destination-in";
  }
  lx.fillStyle = fade(lx, true, b.w, f, b.x > 0, b.x + b.w < W);
  lx.fillRect(0, 0, b.w, b.h);
  lx.fillStyle = fade(lx, false, b.h, f, b.y > 0, b.y + b.h < H);
  lx.fillRect(0, 0, b.w, b.h);
  const out = canvasOf(W, H);
  const ox = out.getContext("2d")!;
  ox.drawImage(photo, 0, 0);
  ox.drawImage(layer, b.x, b.y);
  return jpeg(out);
}

/**
 * Viste la foto con una o varias prendas a la vez (p. ej. el saco y el pantalón de un conjunto).
 * A la IA va solo el recuadro de la persona (más detalle, sin el fondo ni otras personas que la
 * confundan) y al final se pega de vuelta en la foto completa: la clienta ve su foto entera.
 * Usa la caché si ya se generó antes, salvo que se pida otra versión (`attempt` mayor que 0).
 */
export async function tryOn(
  photo: StoredPhoto,
  lookId: string,
  garments: CatalogItem[],
  hints: TryOnHints = {},
  signal?: AbortSignal,
): Promise<Blob> {
  const key = resultKey(photo.id, lookId);
  if (!hints.attempt) {
    const cached = await get<Blob>(key);
    if (cached) return cached;
  }
  const bmp = await createImageBitmap(photo.blob);
  try {
    // Sin MediaPipe (o si la persona ya llena la foto) va la foto entera, igual reducida.
    const area = await personArea(bmp).catch(() => ({ box: null, face: null, legs: null }));
    const box = area.box ?? { x: 0, y: 0, w: bmp.width, h: bmp.height };
    const current = await callApi(await cut(bmp, box), garments, hints, signal);
    // Solo con prendas de arriba: más abajo de su largo (CatalogItem.hem) queda la foto original. Con ropa
    // del mismo color arriba y abajo, la IA alargaba un chaleco hasta las rodillas y llenaba las piernas
    // de una textura inventada. Si el look lleva pantalón, no se limita.
    const tops = garments.every((g) => g.type !== "bt" && g.type !== "dr" && g.hem !== undefined);
    const hem = tops ? Math.max(...garments.map((g) => g.hem ?? 1)) : null;
    const hemY = hem !== null && area.legs ? area.legs.hip + hem * (area.legs.knee - area.legs.hip) : null;
    const out = await paste(bmp, current, box, area.face, hemY);
    await set(key, out);
    return out;
  } finally {
    bmp.close();
  }
}
