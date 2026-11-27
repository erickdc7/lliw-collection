/**
 * Ajusta una prenda 3D generada por IA (p. ej. TRELLIS a partir de una foto) al maniquí:
 * 1) la escala y la ubica sobre el recuadro que ocuparía la prenda en el cuerpo,
 * 2) lleva cada manga hacia su brazo (más cuanto más abajo, para que el puño caiga en la muñeca),
 * 3) empuja hacia afuera lo que quede dentro del torso, con el contorno real medido.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BodyModel } from "./body";
import { radiusAt, slice, type Ring } from "./loft";

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ringAt = (rings: Ring[], y: number) => slice(rings, y, y + 1e-4)[0];

/** Une todas las mallas de una escena GLB en una geometría (conserva UV y material del primero). */
export function mergeScene(scene: THREE.Object3D) {
  const geos: THREE.BufferGeometry[] = [];
  let material: THREE.Material | null = null;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    geos.push(g.index ? g.toNonIndexed() : g);
    if (!material) material = Array.isArray(m.material) ? m.material[0] : m.material;
  });
  return { geometry: mergeGeometries(geos), material };
}

export type FitTarget = { x0: number; x1: number; y0: number; y1: number };

export function fitGarment(src: THREE.BufferGeometry, body: BodyModel, target: FitTarget, ease = 0.012, alignSleeves = true) {
  const g = src.clone();
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const sx = (target.x1 - target.x0) / (bb.max.x - bb.min.x);
  const sy = (target.y1 - target.y0) / (bb.max.y - bb.min.y);
  const chest = ringAt(body.torso, body.Y(0.7));
  const pos = g.attributes.position as THREE.BufferAttribute;

  // 1) Escala y posición.
  const cz = (bb.min.z + bb.max.z) / 2;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      (target.x0 + target.x1) / 2 + (pos.getX(i) - (bb.min.x + bb.max.x) / 2) * sx,
      target.y0 + (pos.getY(i) - bb.min.y) * sy,
      (chest.z ?? 0) + (pos.getZ(i) - cz) * sx * 0.95,
    );
  }

  // 2) Mangas hacia los brazos. El peso es gradual (torso → manga) para no rasgar la tela, y el
  //    desplazamiento por altura se suaviza entre franjas vecinas.
  const shoulderY = body.Y(0.78);
  const sleeveW = (x: number, y: number) => {
    if (y > shoulderY + 0.02) return 0;
    const t = ringAt(body.torso, Math.max(y, body.torso[0].y));
    const half = radiusAt(t, Math.PI / 2);
    return smoothstep(half * 0.9, half * 1.3, Math.abs(x - (t.x ?? 0))) * smoothstep(shoulderY + 0.02, shoulderY - 0.06, y);
  };
  const BIN = 0.02;
  const nb = Math.ceil((target.y1 - target.y0) / BIN) + 2;
  const acc = [0, 1].map(() => Array.from({ length: nb }, () => ({ x: 0, z: 0, n: 0 })));
  const binOf = (y: number) => Math.min(nb - 1, Math.max(0, Math.floor((y - target.y0) / BIN)));
  const wts = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const w = sleeveW(pos.getX(i), pos.getY(i));
    wts[i] = w;
    if (w < 0.5) continue;
    const e = acc[pos.getX(i) < 0 ? 0 : 1][binOf(pos.getY(i))];
    e.x += pos.getX(i);
    e.z += pos.getZ(i);
    e.n++;
  }
  // Desplazamiento por franja (brazo − centro de manga), suavizado con las vecinas.
  const off = [0, 1].map((side) => {
    const raw = acc[side].map((e, b) => {
      const y = target.y0 + (b + 0.5) * BIN;
      const arm = body.arms[side];
      if (!e.n || y < arm[0].y || y > shoulderY) return null;
      const a = ringAt(arm, y);
      return { dx: (a.x ?? 0) - e.x / e.n, dz: (a.z ?? 0) - e.z / e.n };
    });
    return raw.map((_, b) => {
      let dx = 0, dz = 0, n = 0;
      for (let k = -2; k <= 2; k++) {
        const r = raw[b + k];
        if (r) { dx += r.dx; dz += r.dz; n++; }
      }
      return n ? { dx: dx / n, dz: dz / n } : { dx: 0, dz: 0 };
    });
  });
  if (alignSleeves)
    for (let i = 0; i < pos.count; i++) {
      const w = wts[i];
      if (!w) continue;
      const y = pos.getY(i);
      const o = off[pos.getX(i) < 0 ? 0 : 1][binOf(y)];
      // Arriba la manga queda unida al torso como la hizo la IA; solo el antebrazo va a la muñeca.
      const down = smoothstep(shoulderY - 0.1, body.Y(0.49) + 0.06, y);
      pos.setX(i, pos.getX(i) + o.dx * w * down);
      pos.setZ(i, pos.getZ(i) + o.dz * w * down);
    }

  // 3) Nada dentro del torso: se empuja hacia afuera siguiendo el contorno real.
  for (let i = 0; i < pos.count; i++) {
    if (wts[i] > 0.95) continue;
    const y = pos.getY(i);
    if (y < body.torso[0].y || y > body.torso[body.torso.length - 1].y) continue;
    const r = ringAt(body.torso, y);
    const dx = pos.getX(i) - (r.x ?? 0);
    const dz = pos.getZ(i) - (r.z ?? 0);
    const th = Math.atan2(dx, dz);
    const rv = Math.hypot(dx, dz);
    const rb = radiusAt(r, th) + ease;
    if (rv < rb) {
      const k = rb / Math.max(rv, 1e-4);
      pos.setX(i, (r.x ?? 0) + dx * k);
      pos.setZ(i, (r.z ?? 0) + dz * k);
    }
  }
  // 4) Cuánto «mira hacia adelante» cada punto (1 frente, 0 espalda), por su posición respecto del
  //    centro del torso o del brazo. Las normales del modelo de IA no son confiables para esto.
  const front = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    let cz: number;
    let depth: number;
    if (wts[i] > 0.5) {
      const arm = body.arms[x < 0 ? 0 : 1];
      const a = ringAt(arm, Math.min(Math.max(y, arm[0].y), arm[arm.length - 1].y));
      cz = a.z ?? 0;
      depth = a.b + 0.02;
    } else {
      const t = ringAt(body.torso, Math.min(Math.max(y, body.torso[0].y), body.torso[body.torso.length - 1].y));
      cz = t.z ?? 0;
      depth = t.b + 0.02;
    }
    front[i] = smoothstep(-0.25, 0.35, (pos.getZ(i) - cz) / depth);
  }
  g.setAttribute("front", new THREE.BufferAttribute(front, 1));
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}
