/**
 * MediaPipe (Google) en el navegador: modelos y runtime servidos desde /mediapipe,
 * sin CDN y sin enviar imágenes a ningún servidor.
 */
import type { FaceLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";

const BASE = "/mediapipe";
type Fileset = Awaited<ReturnType<typeof import("@mediapipe/tasks-vision").FilesetResolver.forVisionTasks>>;

let filesetP: Promise<Fileset> | undefined;
let faceP: Promise<FaceLandmarker> | undefined;
let poseP: Promise<PoseLandmarker> | undefined;

/**
 * El runtime de MediaPipe escribe sus mensajes informativos («INFO: Created TensorFlow Lite XNNPACK
 * delegate for CPU.») por console.error; en desarrollo Next.js los muestra como error. Solo esos se
 * descartan; cualquier otro error sigue saliendo.
 */
function muteMediapipeInfo() {
  if (typeof window === "undefined") return;
  const w = window as unknown as { __lliwMpMuted?: boolean };
  if (w.__lliwMpMuted) return;
  w.__lliwMpMuted = true;
  const orig = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith("INFO: ")) return;
    orig(...args);
  };
}

// Al cargar este módulo, antes de importar MediaPipe: su runtime guarda una referencia a
// console.error al evaluarse (y el import dinámico puede evaluarlo en el mismo instante).
muteMediapipeInfo();

const fileset = () =>
  (filesetP ??= import("@mediapipe/tasks-vision").then(({ FilesetResolver }) =>
    FilesetResolver.forVisionTasks(`${BASE}/wasm`),
  ));

/** Prueba con GPU y, si el equipo no la soporta, con CPU. */
async function withDelegate<T>(make: (d: "GPU" | "CPU") => Promise<T>): Promise<T> {
  try {
    return await make("GPU");
  } catch {
    return make("CPU");
  }
}

export function faceLandmarker(): Promise<FaceLandmarker> {
  faceP ??= (async () => {
    const [{ FaceLandmarker }, fs] = await Promise.all([import("@mediapipe/tasks-vision"), fileset()]);
    return withDelegate((delegate) =>
      FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: `${BASE}/models/face_landmarker.task`, delegate },
        runningMode: "IMAGE",
        numFaces: 2,
      }),
    );
  })();
  faceP.catch(() => (faceP = undefined));
  return faceP;
}

export function poseLandmarker(): Promise<PoseLandmarker> {
  poseP ??= (async () => {
    const [{ PoseLandmarker }, fs] = await Promise.all([import("@mediapipe/tasks-vision"), fileset()]);
    return withDelegate((delegate) =>
      PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: `${BASE}/models/pose_landmarker_lite.task`, delegate },
        runningMode: "IMAGE",
        numPoses: 2,
      }),
    );
  })();
  poseP.catch(() => (poseP = undefined));
  return poseP;
}

/* ---------- Revisión de foto de cuerpo entero ---------- */

/** `sameColor`: ropa de arriba y de abajo casi del mismo color (se avisa y se le dice a la IA). */
export type BodyCheck = { ok: boolean; message: string; sameColor?: boolean };
type Img = ImageBitmap | HTMLImageElement | HTMLCanvasElement;
type Pt = { x: number; y: number; visibility?: number };

// Puntos de MediaPipe Pose que se usan.
const NOSE = 0;
const L_SH = 11;
const R_SH = 12;
const L_EL = 13;
const R_EL = 14;
const L_WR = 15;
const R_WR = 16;
const L_HIP = 23;
const R_HIP = 24;
const FEET = [27, 28, 29, 30, 31, 32];

const visible = (p: Pt) => (p.visibility ?? 1) > 0.5 && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1;
const sizeOf = (im: Img) => ("naturalWidth" in im ? [im.naturalWidth, im.naturalHeight] : [im.width, im.height]);

/**
 * De la cabeza a los pies, en fracciones de la foto. La coronilla no es un punto de la pose: se estima
 * sobre la nariz (de la nariz a la coronilla hay unos tres cuartos de lo que hay de la nariz a los hombros).
 */
function bounds(lm: Pt[]) {
  const seen = lm.filter(visible);
  if (!seen.length) return null;
  const ys = seen.map((p) => p.y);
  const shY = (lm[L_SH].y + lm[R_SH].y) / 2;
  const top = visible(lm[NOSE]) ? lm[NOSE].y - 0.75 * Math.max(0, shY - lm[NOSE].y) : Math.min(...ys) - 0.08;
  const feet = FEET.map((i) => lm[i]).filter(visible);
  const bottom = feet.length ? Math.max(...feet.map((p) => p.y)) + 0.01 : Math.max(...ys) + 0.05;
  return {
    x0: Math.min(...seen.map((p) => p.x)),
    x1: Math.max(...seen.map((p) => p.x)),
    y0: Math.max(0, top),
    y1: Math.min(1, bottom),
  };
}

type Area = { x0: number; y0: number; x1: number; y1: number };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Brillo (0 a 255) de cada píxel de una zona de la foto (fracciones), en una copia chica de w×h. */
function lumas(image: Img, b: Area, w: number, h: number): number[] | null {
  const [W, H] = sizeOf(image);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, b.x0 * W, b.y0 * H, Math.max(1, (b.x1 - b.x0) * W), Math.max(1, (b.y1 - b.y0) * H), 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const out: number[] = [];
  for (let i = 0; i < d.length; i += 4) out.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
  return out;
}

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const percentile = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];

/**
 * La luz se mide en la cara (entre los ojos y la boca), no en el cuerpo: con ropa oscura frente a una
 * pared clara, el cuerpo entero se ve «oscuro» aunque la luz esté bien, y la revisión avisaba un contraluz
 * que no había. Devuelve el brillo medio de la cara, su 90 % más claro y el del fondo (el borde de la foto).
 */
function faceLight(image: Img, lm: Pt[]) {
  if (![NOSE, 2, 5, 9, 10].every((i) => visible(lm[i]))) return null;
  const [W, H] = sizeOf(image);
  // Ancho de la cara: de oreja a oreja (o, si no se ven, 2,4 veces la distancia entre los ojos).
  let ear = Math.abs(lm[7].x - lm[8].x) * W;
  if (ear < 4) ear = Math.abs(lm[2].x - lm[5].x) * W * 2.4;
  const cx = lm[NOSE].x * W;
  const eyeY = ((lm[2].y + lm[5].y) / 2) * H;
  const mouthY = ((lm[9].y + lm[10].y) / 2) * H;
  const face = lumas(
    image,
    {
      x0: clamp01((cx - 0.32 * ear) / W),
      x1: clamp01((cx + 0.32 * ear) / W),
      y0: clamp01((eyeY - 0.3 * ear) / H),
      y1: clamp01((mouthY + 0.05 * ear) / H),
    },
    24,
    24,
  );
  const all = lumas(image, { x0: 0, y0: 0, x1: 1, y1: 1 }, 64, 96);
  if (!face || !all) return null;
  // Fondo: el marco exterior de la foto, donde casi nunca está la persona.
  const ring = all.filter((_, i) => {
    const x = i % 64;
    const y = Math.floor(i / 64);
    return y < 6 || y >= 90 || x < 4 || x >= 60;
  });
  return { face: mean(face), bright: percentile(face, 0.9), background: percentile(ring, 0.5) };
}

/**
 * Revisa la foto antes de gastar un intento de IA: una sola persona, de cuerpo entero y de frente, con
 * los brazos a los costados y las manos libres, de tamaño suficiente y con luz. Devuelve el primer
 * problema (el más importante) o que está todo bien.
 */
export async function checkFullBody(image: Img): Promise<BodyCheck> {
  const pose = await poseLandmarker();
  const res = pose.detect(image);
  const people = res.landmarks.length;
  if (people === 0) return { ok: false, message: "No encontramos a una persona en la foto. Sube una foto de cuerpo entero, de frente." };
  if (people > 1) return { ok: false, message: "Hay más de una persona en la foto. Usa una foto donde salgas solo tú." };
  const lm = res.landmarks[0];
  const seen = (i: number) => visible(lm[i]);
  const shoulders = seen(L_SH) && seen(R_SH);
  const hips = seen(L_HIP) && seen(R_HIP);
  const ankles = seen(27) && seen(28);
  if (!shoulders || !hips) return { ok: false, message: "No se ven bien tus hombros y caderas. Ponte de frente, con el cuerpo dentro de la foto." };
  if (!ankles) return { ok: false, message: "No se ven tus pies: para probar pantalones y faldas la foto debe ser de cuerpo entero." };
  const facing = Math.abs(lm[L_SH].x - lm[R_SH].x) > 0.12 * Math.abs(lm[L_SH].y - lm[27].y);
  if (!facing) return { ok: false, message: "Parece que estás de perfil. Para un mejor resultado, ponte de frente." };

  // Brazo en alto (una sombrilla, el celular para la selfie): la mano o el codo por encima del hombro.
  const raised = ([sh, el, wr]: number[]) =>
    (seen(wr) && lm[wr].y < lm[sh].y) || (seen(el) && lm[el].y < lm[sh].y - 0.01);
  if (raised([L_SH, L_EL, L_WR]) || raised([R_SH, R_EL, R_WR]))
    return {
      ok: false,
      message: "Tienes un brazo levantado. Para que la prenda calce bien, ponte con los brazos a los costados y las manos libres.",
    };
  // Manos delante del cuerpo (cruzadas, sosteniendo algo): tapan justo la prenda que se va a poner.
  const shY = (lm[L_SH].y + lm[R_SH].y) / 2;
  const hipY = (lm[L_HIP].y + lm[R_HIP].y) / 2;
  const hipL = Math.min(lm[L_HIP].x, lm[R_HIP].x);
  const hipR = Math.max(lm[L_HIP].x, lm[R_HIP].x);
  const inset = (hipR - hipL) * 0.15;
  const infront = (wr: number) =>
    seen(wr) && lm[wr].y > shY && lm[wr].y < hipY + 0.03 && lm[wr].x > hipL + inset && lm[wr].x < hipR - inset;
  if (infront(L_WR) || infront(R_WR))
    return { ok: false, message: "Tus manos están delante del cuerpo y tapan la prenda. Ponlas a los costados." };

  // Manos en la cintura: el codo sale hacia afuera más de medio ancho de hombros y la muñeca queda a la
  // altura de la cintura. Las mangas del blazer salen deformes. (En las fotos de prueba, con los brazos
  // sueltos o las manos en los bolsillos el codo sale como mucho 0,38; con las manos en la cintura, 0,7.)
  const [W, H] = sizeOf(image);
  const midX = ((lm[L_SH].x + lm[R_SH].x) / 2) * W;
  const shoulderW = Math.abs(lm[L_SH].x - lm[R_SH].x) * W;
  const torso = Math.abs(hipY - shY) * H;
  const akimbo = ([sh, el, wr, hip]: number[]) => {
    if (!seen(el) || !seen(wr) || shoulderW < 1 || torso < 1) return false;
    const out = (Math.abs(lm[el].x * W - midX) - Math.abs(lm[sh].x * W - midX)) / shoulderW;
    const wy = ((lm[wr].y - lm[hip].y) * H) / torso;
    return out > 0.5 && wy > -0.45 && wy < 0.1;
  };
  if (akimbo([L_SH, L_EL, L_WR, L_HIP]) || akimbo([R_SH, R_EL, R_WR, R_HIP]))
    return {
      ok: false,
      message: "Tienes las manos en la cintura. Para que las mangas calcen bien, deja los brazos sueltos a los costados.",
    };

  const b = bounds(lm);
  if (b && b.y1 - b.y0 < 0.5)
    return { ok: false, message: "Sales pequeña en la foto. Acércate a la cámara para que tu cuerpo ocupe casi todo el alto." };
  // Foto chica (p. ej. una vista previa de 400 × 600 px): la IA trabaja a 1024 px de alto y tendría que
  // agrandarla, así que la prenda sale borrosa. Las fotos de celular tienen la persona a más de 1000 px.
  if (b && (b.y1 - b.y0) * H < 800)
    return {
      ok: false,
      message: "La foto tiene poca resolución: la prenda saldría borrosa. Usa una foto más grande, tomada con la cámara del celular.",
    };

  // Luz, medida en la cara. Con fotos reales (también de piel oscura) lo más claro de la cara pasa de 118;
  // a contraluz queda bajo 70. Si la cara está oscura y el fondo mucho más claro, la luz viene de atrás.
  const light = faceLight(image, lm);
  if (light && light.bright < 100)
    return light.background - light.face > 110
      ? { ok: false, message: "Hay contraluz: la luz viene de atrás. Ponte de frente a la ventana o a la luz." }
      : { ok: false, message: "La foto está oscura. Busca más luz, mejor de frente." };

  // Ropa de arriba y de abajo del mismo color (todo negro, un vestido): la IA no encuentra dónde termina
  // la prenda de arriba y la alarga hasta las piernas. Se compara el color del torso con el del muslo, en
  // Lab (como lo ve el ojo). En las fotos de prueba: todo negro o vestido 2 a 4; prendas distintas, 12 o más.
  const tone = clothesContrast(image, lm);
  if (tone !== null && tone < 7)
    return {
      ok: false,
      sameColor: true,
      message:
        "Tu ropa de arriba y de abajo es casi del mismo color: la IA puede no saber dónde termina la prenda y alargarla. Mejor una foto con colores distintos arriba y abajo.",
    };
  return { ok: true, message: "Foto de cuerpo entero, de frente. ¡Perfecta para probarte prendas!" };
}

const L_KNEE = 25;
const R_KNEE = 26;

/** Color medio en Lab (promedio de cada píxel) de una zona de la foto, en una copia de 24 × 24. */
function labMean(image: Img, b: Area): [number, number, number] | null {
  const [W, H] = sizeOf(image);
  const c = document.createElement("canvas");
  c.width = c.height = 24;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, b.x0 * W, b.y0 * H, Math.max(1, (b.x1 - b.x0) * W), Math.max(1, (b.y1 - b.y0) * H), 0, 0, 24, 24);
  const d = ctx.getImageData(0, 0, 24, 24).data;
  const lin = (v: number) => {
    const s = v / 255;
    return s > 0.04045 ? ((s + 0.055) / 1.055) ** 2.4 : s / 12.92;
  };
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, bl] = [lin(d[i]), lin(d[i + 1]), lin(d[i + 2])];
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * bl);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.08883);
    sum[0] += 116 * y - 16;
    sum[1] += 500 * (x - y);
    sum[2] += 200 * (y - z);
  }
  const n = d.length / 4;
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

/**
 * Diferencia de color (ΔE en Lab) entre la ropa del torso (del 30 al 80 % entre hombros y cadera) y la del
 * muslo (del 20 al 60 % entre cadera y rodilla), en el centro del cuerpo. Null si no se ven las rodillas.
 */
function clothesContrast(image: Img, lm: Pt[]) {
  if (![L_SH, R_SH, L_HIP, R_HIP, L_KNEE, R_KNEE].every((i) => visible(lm[i]))) return null;
  const sh = (lm[L_SH].y + lm[R_SH].y) / 2;
  const hip = (lm[L_HIP].y + lm[R_HIP].y) / 2;
  const knee = (lm[L_KNEE].y + lm[R_KNEE].y) / 2;
  const cx = (lm[L_HIP].x + lm[R_HIP].x) / 2;
  const hw = Math.abs(lm[L_HIP].x - lm[R_HIP].x) * 0.4;
  const top = labMean(image, { x0: clamp01(cx - hw), x1: clamp01(cx + hw), y0: sh + (hip - sh) * 0.3, y1: sh + (hip - sh) * 0.8 });
  const leg = labMean(image, { x0: clamp01(cx - hw), x1: clamp01(cx + hw), y0: hip + (knee - hip) * 0.2, y1: hip + (knee - hip) * 0.6 });
  if (!top || !leg) return null;
  return Math.hypot(top[0] - leg[0], top[1] - leg[1], top[2] - leg[2]);
}

/* ---------- Recuadro de la persona (para la IA) ---------- */

export type Box = { x: number; y: number; w: number; h: number };
/** Óvalo de la cara (de la frente al mentón), en px de la foto; más alto hacia la frente que hacia el mentón. */
export type Oval = { cx: number; cy: number; rx: number; top: number; bottom: number };

/** Altura (px de la foto) de la cadera y de las rodillas: de ahí se mide hasta dónde llega una prenda. */
export type Legs = { hip: number; knee: number };

/**
 * Dónde está la persona: el recuadro para la IA, el óvalo de su cara (que se conserva de la foto
 * original al pegar el resultado) y la altura de cadera y rodillas. Cualquiera puede faltar.
 */
export async function personArea(image: ImageBitmap): Promise<{ box: Box | null; face: Oval | null; legs: Legs | null }> {
  const lm = (await poseLandmarker()).detect(image).landmarks[0];
  if (!lm) return { box: null, face: null, legs: null };
  const H = image.height;
  const legs = [L_HIP, R_HIP, L_KNEE, R_KNEE].every((i) => visible(lm[i]))
    ? { hip: ((lm[L_HIP].y + lm[R_HIP].y) / 2) * H, knee: ((lm[L_KNEE].y + lm[R_KNEE].y) / 2) * H }
    : null;
  return { box: personBox(lm, image.width, H), face: faceOval(lm, image.width, H), legs };
}

function faceOval(lm: Pt[], W: number, H: number): Oval | null {
  if (![NOSE, 2, 5, 9, 10].every((i) => visible(lm[i]))) return null;
  let ear = Math.abs(lm[7].x - lm[8].x) * W;
  if (ear < 4) ear = Math.abs(lm[2].x - lm[5].x) * W * 2.4;
  const eyeY = ((lm[2].y + lm[5].y) / 2) * H;
  const mouthY = ((lm[9].y + lm[10].y) / 2) * H;
  return {
    cx: lm[NOSE].x * W,
    cy: eyeY + (mouthY - eyeY) * 0.3,
    rx: 0.62 * ear,
    top: 0.95 * ear,
    bottom: (mouthY - eyeY) * 0.7 + 0.45 * ear,
  };
}

/**
 * Recuadro 3:4 alrededor de la persona, en px de la foto, con holgura para mangas y faldones. Así la IA
 * trabaja con la persona llenando su lienzo y no con el fondo. Null si no se la encuentra o si ya ocupa
 * casi toda la foto (recortar no ganaría nada).
 */
function personBox(lm: Pt[], W: number, H: number): Box | null {
  const b = bounds(lm);
  if (!b) return null;
  const bh = (b.y1 - b.y0) * H;
  // Holgura: arriba, el pelo; abajo más, porque la pose rápida suele poner los pies un poco altos y la basta
  // del pantalón no debe quedar en el borde del recuadro; a los costados, mangas y faldones.
  const top = b.y0 * H - 0.05 * bh;
  const bottom = b.y1 * H + 0.1 * bh;
  const left = b.x0 * W;
  const right = b.x1 * W;
  const need = right - left + 0.24 * bh;
  const h = Math.min(H, Math.max(bottom - top, need / 0.75));
  const w = Math.min(W, Math.max(need, h * 0.75));
  if (w * h > 0.8 * W * H) return null;
  const x = Math.round(Math.min(Math.max(0, (left + right) / 2 - w / 2), W - w));
  const y = Math.round(Math.min(Math.max(0, top - (h - (bottom - top)) / 2), H - h));
  return { x, y, w: Math.min(Math.round(w), W - x), h: Math.min(Math.round(h), H - y) };
}
