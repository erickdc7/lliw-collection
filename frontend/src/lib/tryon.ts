/**
 * Prueba sobre foto: llama al backend (FastAPI → Hugging Face) y guarda la foto
 * de la clienta y los resultados en IndexedDB para no repetir generaciones.
 */
import { del, get, keys, set } from "idb-keyval";
import type { CatalogItem, Slot } from "./data";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

const PHOTO_KEY = "lliw-photo";
const RESULT_PREFIX = "lliw-tryon:";

export type StoredPhoto = { id: string; blob: Blob };
export type Category = "upper" | "lower" | "overall";

export const categoryOf = (type: Slot): Category =>
  type === "bt" ? "lower" : type === "dr" ? "overall" : "upper";

export async function loadPhoto() {
  return (await get<StoredPhoto>(PHOTO_KEY)) ?? null;
}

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

/** Reduce la foto de la clienta (máx. 1280 px de alto) antes de guardarla y enviarla. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const r = Math.min(1, 1280 / bmp.height);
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

async function callApi(person: Blob, garment: CatalogItem, signal?: AbortSignal): Promise<Blob> {
  const garmentBlob = await (await fetch(garment.image)).blob();
  const form = new FormData();
  form.append("person", person, "person.jpg");
  form.append("garment", garmentBlob, "garment.png");
  form.append("category", categoryOf(garment.type));
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/tryon`, { method: "POST", body: form, signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("No se pudo conectar con el servidor de la prueba virtual. Revisa que el backend esté encendido.");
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

/**
 * Viste la foto con una o varias prendas, en orden (p. ej. saco y luego pantalón de un conjunto).
 * Usa la caché si ya se generó antes.
 */
export async function tryOn(
  photo: StoredPhoto,
  lookId: string,
  garments: CatalogItem[],
  onStep?: (i: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const key = resultKey(photo.id, lookId);
  const cached = await get<Blob>(key);
  if (cached) return cached;
  let current = photo.blob;
  for (let i = 0; i < garments.length; i++) {
    onStep?.(i);
    current = await callApi(current, garments[i], signal);
  }
  await set(key, current);
  return current;
}
