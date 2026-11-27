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

export type BodyCheck = { ok: boolean; message: string };

/** Comprueba que la foto muestre una sola persona de cuerpo entero (hombros a tobillos). */
export async function checkFullBody(image: ImageBitmap | HTMLImageElement | HTMLCanvasElement): Promise<BodyCheck> {
  const pose = await poseLandmarker();
  const res = pose.detect(image);
  const people = res.landmarks.length;
  if (people === 0) return { ok: false, message: "No encontramos a una persona en la foto. Sube una foto de cuerpo entero, de frente." };
  if (people > 1) return { ok: false, message: "Hay más de una persona en la foto. Usa una foto donde salgas solo tú." };
  const lm = res.landmarks[0];
  const seen = (i: number) => (lm[i].visibility ?? 1) > 0.5 && lm[i].y > 0 && lm[i].y < 1 && lm[i].x > 0 && lm[i].x < 1;
  const shoulders = seen(11) && seen(12);
  const hips = seen(23) && seen(24);
  const ankles = seen(27) && seen(28);
  if (!shoulders || !hips) return { ok: false, message: "No se ven bien tus hombros y caderas. Ponte de frente, con el cuerpo dentro de la foto." };
  if (!ankles) return { ok: false, message: "No se ven tus pies: para probar pantalones y faldas la foto debe ser de cuerpo entero." };
  const facing = Math.abs(lm[11].x - lm[12].x) > 0.12 * Math.abs(lm[11].y - lm[27].y);
  if (!facing) return { ok: false, message: "Parece que estás de perfil. Para un mejor resultado, ponte de frente." };
  return { ok: true, message: "Foto de cuerpo entero, de frente. ¡Perfecta para probarte prendas!" };
}
