/**
 * Fotos reales de las prendas como textura del 3D.
 * Se detecta el recuadro de la prenda dentro de la foto (píxeles no transparentes, o no blancos si la
 * foto no tiene transparencia) para que ese recuadro se estire exactamente sobre la prenda 3D.
 */
import * as THREE from "three";

export type GarmentPhoto = {
  texture: THREE.Texture;
  /** Recuadro de la prenda dentro de la foto, en UV (u0, v0, u1, v1), v hacia arriba. */
  box: THREE.Vector4;
};

const cache = new Map<string, Promise<GarmentPhoto>>();

export function loadGarmentPhoto(url: string): Promise<GarmentPhoto> {
  const hit = cache.get(url);
  if (hit) return hit;
  const p = new Promise<GarmentPhoto>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const W = img.naturalWidth;
      const H = img.naturalHeight;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, W, H);
      const d = data.data;
      // ¿Tiene transparencia? Si no, el fondo blanco se vuelve transparente.
      let transparent = 0;
      for (let i = 3; i < d.length; i += 16) if (d[i] < 200) transparent++;
      const opaque = transparent < (d.length / 16) * 0.02;
      // Prenda oscura: los blancos que quedan (p. ej. el hueco entre las piernas mal recortado) son fondo.
      const lums: number[] = [];
      for (let i = 0; i < d.length; i += 40) if (d[i + 3] > 200) lums.push((d[i] + d[i + 1] + d[i + 2]) / 3);
      lums.sort((x, y) => x - y);
      const dark = (lums[lums.length >> 1] ?? 255) < 140;
      if (opaque || dark) {
        const [hi, lo] = dark ? [205, 175] : [238, 225];
        for (let i = 0; i < d.length; i += 4) {
          const m = Math.min(d[i], d[i + 1], d[i + 2]);
          if (m > hi) d[i + 3] = 0;
          else if (m > lo) d[i + 3] = Math.min(d[i + 3], Math.round(((hi - m) / (hi - lo)) * 255));
        }
        ctx.putImageData(data, 0, 0);
      }
      let x0 = W, x1 = 0, y0 = H, y1 = 0;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (d[(y * W + x) * 4 + 3] > 40) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
      if (x1 <= x0 || y1 <= y0) [x0, x1, y0, y1] = [0, W - 1, 0, H - 1];
      const texture = new THREE.CanvasTexture(c);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
      // flipY: v = 0 es la parte de abajo de la foto.
      resolve({ texture, box: new THREE.Vector4(x0 / W, 1 - y1 / H, (x1 + 1) / W, 1 - y0 / H) });
    };
    img.onerror = reject;
    img.src = url;
  });
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  return p;
}
