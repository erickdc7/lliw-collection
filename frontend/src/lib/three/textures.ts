/** Texturas generadas en el navegador (sin descargas): tejido sarga y rayas diplomáticas. */
import * as THREE from "three";

let weave: THREE.DataTexture | null = null;

/** Normal map de sarga (diagonal fina) para que la tela no se vea plástica. */
export function weaveNormal(): THREE.DataTexture {
  if (weave) return weave;
  const N = 128;
  const h = (x: number, y: number) =>
    0.5 * Math.sin(((x + y) / N) * Math.PI * 2 * 16) + 0.25 * Math.sin((x / N) * Math.PI * 2 * 48);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = h(x + 1, y) - h(x - 1, y);
      const dy = h(x, y + 1) - h(x, y - 1);
      const v = new THREE.Vector3(-dx, -dy, 2).normalize();
      const i = (y * N + x) * 4;
      data[i] = (v.x * 0.5 + 0.5) * 255;
      data[i + 1] = (v.y * 0.5 + 0.5) * 255;
      data[i + 2] = (v.z * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  weave = new THREE.DataTexture(data, N, N);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(9, 9); // las UV están en metros: ~9 repeticiones por metro
  // Mipmaps: sin ellos la sarga fina hace moaré (rayas falsas) a distancia.
  weave.generateMipmaps = true;
  weave.minFilter = THREE.LinearMipmapLinearFilter;
  weave.magFilter = THREE.LinearFilter;
  weave.anisotropy = 8;
  weave.needsUpdate = true;
  return weave;
}

const stripeCache = new Map<string, THREE.CanvasTexture>();

/** Rayas diplomáticas sobre el color de la tela. */
export function stripes(color: string): THREE.CanvasTexture {
  const hit = stripeCache.get(color);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 8;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 64, 8);
  const light = new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.45).getStyle();
  ctx.fillStyle = light;
  ctx.fillRect(30, 0, 3, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(22, 1); // una raya cada ~4,5 cm
  t.anisotropy = 4;
  stripeCache.set(color, t);
  return t;
}
