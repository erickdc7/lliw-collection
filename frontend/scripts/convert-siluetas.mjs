/**
 * Convierte los 5 maniquíes de silueta (modelos propios, exportados de Blender) a GLB livianos para
 * la web y genera el perfil de cada uno (cortes horizontales) sobre el que se arma la ropa 3D.
 *
 *   recursos/blender/out/<archivo>-156.obj         → public/models/siluetas/<clave>.glb (malla completa)
 *   recursos/blender/out/<archivo>-156-cuerpo.obj  ┐ (recursos/blender/exportar_partes.py: torso/piernas
 *   recursos/blender/out/<archivo>-156-brazos.obj  ┘  y brazos separados por etiquetas) → src/data/siluetas/<clave>.json
 *
 * Uso:  node scripts/convert-siluetas.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

globalThis.self ??= globalThis;
globalThis.window ??= globalThis;
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((r) => {
      this.result = r;
      this.onload?.({ target: this });
      this.onloadend?.({ target: this });
    });
  }
};

const THREE = await import("three");
const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
const { mergeGeometries, mergeVertices } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");
const { MeshoptSimplifier } = await import("meshoptimizer");
await MeshoptSimplifier.ready;

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SILUETAS = { reloj: "reloj6", pera: "pera6", rect: "rect6", manz: "manz18", inv: "inv19" };
const H = 1.65; // estatura de referencia de la web

/** Une las mallas de un OBJ en una geometría indexada (solo posiciones). */
function loadObj(path) {
  // Sin aristas sueltas («l»): con ellas OBJLoader convierte el objeto entero en líneas.
  const text = readFileSync(path, "utf8")
    .split(/\r?\n/)
    .filter((l) => !l.startsWith("l "))
    .join("\n");
  const group = new OBJLoader().parse(text);
  group.updateMatrixWorld(true);
  const gs = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", o.geometry.attributes.position.clone().applyMatrix4(o.matrixWorld));
    gs.push(g);
  });
  return mergeVertices(mergeGeometries(gs), 1e-5);
}

for (const [key, file] of Object.entries(SILUETAS)) {
  console.log(`\n== ${key} (${file}) ==`);
  const out = join(root, "frontend", "public", "models", "siluetas", `${key}.glb`);
  const blend = join(root, "recursos", "blender", "out");
  let full = loadObj(join(blend, `${file}-156.obj`));
  const body = loadObj(join(blend, `${file}-156-cuerpo.obj`));
  const arms = loadObj(join(blend, `${file}-156-brazos.obj`));

  // Simplificar la malla de la web: ~40 mil triángulos conservan la forma y cargan rápido.
  {
    const idx = new Uint32Array(full.index.array);
    const [simplified] = MeshoptSimplifier.simplify(idx, full.attributes.position.array, 3, Math.min(idx.length, 40000 * 3), 0.01);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", full.attributes.position);
    g.setIndex(new THREE.BufferAttribute(simplified, 1));
    full = mergeVertices(g.toNonIndexed(), 1e-6);
  }

  // La misma transformación para las tres: altura en Y, pies en y = 0, centrado, 1,65 m, frente +z.
  full.computeBoundingBox();
  const size = full.boundingBox.getSize(new THREE.Vector3());
  const up = ["x", "y", "z"].reduce((a, k) => (size[k] > size[a] ? k : a), "y");
  const all = [full, body, arms];
  if (up === "z") all.forEach((g) => g.rotateX(-Math.PI / 2));
  if (up === "x") all.forEach((g) => g.rotateZ(Math.PI / 2));
  full.computeBoundingBox();
  const s = H / (full.boundingBox.max.y - full.boundingBox.min.y);
  all.forEach((g) => g.scale(s, s, s));
  full.computeBoundingBox();
  const c = full.boundingBox.getCenter(new THREE.Vector3());
  const y0 = full.boundingBox.min.y;
  all.forEach((g) => g.translate(-c.x, -y0, -c.z));
  {
    // Los pies apuntan hacia adelante respecto de los tobillos.
    const p = full.attributes.position;
    const zAt = (yy) => {
      let sum = 0, n = 0;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - yy) < 0.012) { sum += p.getZ(i); n++; }
      return n ? sum / n : 0;
    };
    if (zAt(0.015) < zAt(0.15)) {
      all.forEach((g) => g.rotateY(Math.PI));
      console.log("(girado 180° para que mire a +z)");
    }
  }
  full.computeVertexNormals();
  full.computeBoundingBox();

  const mesh = new THREE.Mesh(full, new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
  mesh.name = `maniqui-${key}`;
  const glb = await new GLTFExporter().parseAsync(mesh, { binary: true });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(glb));
  console.log(`GLB: ${out} · ${(glb.byteLength / 1024).toFixed(0)} KB · ${full.attributes.position.count} vértices`);

  // --- Perfil: cortes horizontales del cuerpo y de los brazos (exactos, con los triángulos) ---
  const section = (geo, y) => {
    const pos = geo.attributes.position;
    const idx = geo.index.array;
    const pts = [];
    for (let t = 0; t < idx.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = idx[t + e];
        const b = idx[t + ((e + 1) % 3)];
        const ay = pos.getY(a);
        const by = pos.getY(b);
        if ((ay - y) * (by - y) < 0) {
          const k = (y - ay) / (by - ay);
          pts.push([pos.getX(a) + (pos.getX(b) - pos.getX(a)) * k, pos.getZ(a) + (pos.getZ(b) - pos.getZ(a)) * k]);
        }
      }
    }
    return pts;
  };
  const RADIAL = 36; // direcciones alrededor del centro (0 = frente +z, π/2 = +x)
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const ellipse = (pts) => {
    if (pts.length < 6) return null;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const rad = new Array(RADIAL).fill(0);
    for (const [x, z] of pts) {
      let th = Math.atan2(x - cx, z - cz);
      if (th < 0) th += Math.PI * 2;
      const i = Math.floor((th / (Math.PI * 2)) * RADIAL) % RADIAL;
      rad[i] = Math.max(rad[i], Math.hypot(x - cx, z - cz));
    }
    for (let i = 0; i < RADIAL; i++)
      if (!rad[i]) {
        let a = 1, b = 1;
        while (!rad[(i - a + RADIAL) % RADIAL] && a < RADIAL) a++;
        while (!rad[(i + b) % RADIAL] && b < RADIAL) b++;
        rad[i] = (rad[(i - a + RADIAL) % RADIAL] * b + rad[(i + b) % RADIAL] * a) / (a + b);
      }
    const smoothR = rad.map((v, i) => Math.max(v, (rad[(i + RADIAL - 1) % RADIAL] + rad[(i + 1) % RADIAL]) / 2));
    return { x: r4(cx), z: r4(cz), a: r4((x1 - x0) / 2), b: r4((z1 - z0) / 2), r: smoothR.map((v) => Math.round(v * 1000) / 1000) };
  };

  // Axila: primera altura (sobre el 60 %) donde el brazo queda pegado al cuerpo (a menos de 6 mm).
  let armJoin = 0.85;
  for (let f = 0.6; f < 0.85; f += 0.0025) {
    const bp = section(body, f * H);
    const ap = section(arms, f * H);
    const touch = [-1, 1].every((side) => {
      const bx = Math.max(0, ...bp.filter(([x]) => x * side > 0).map(([x]) => Math.abs(x)));
      const ax = ap.filter(([x]) => x * side > 0).map(([x]) => Math.abs(x));
      return ax.length && Math.min(...ax) - bx < 0.006;
    });
    if (touch) {
      armJoin = f;
      break;
    }
  }
  armJoin = Math.round(armJoin * 1000) / 1000;
  console.log("Axila (fracción de la altura):", armJoin);

  const slices = [];
  for (let f = 0.01; f < 0.995; f += 0.01) {
    const y = f * H;
    const bp = section(body, y);
    const ap = section(arms, y);
    const joined = bp.some(([x]) => Math.abs(x) < 0.004);
    const sl = { y: r4(y), joined };
    if (f > 0.3 && f < armJoin && ap.length) sl.arms = [-1, 1].map((side) => ellipse(ap.filter(([x]) => x * side > 0)));
    // En hombros el torso incluye los brazos: la ropa los cubre como una hombrera.
    if (joined || f > 0.6) sl.torso = ellipse(f >= armJoin && f <= 0.85 ? bp.concat(ap) : bp);
    else sl.legs = [ellipse(bp.filter(([x]) => x < 0)), ellipse(bp.filter(([x]) => x > 0))];
    slices.push(sl);
  }

  // Alturas clave.
  const torsoS = slices.filter((x) => x.torso && x.joined);
  const crotch = torsoS.filter((x) => x.y > 0.35 * H)[0].y;
  const inRange = (a, b, list = slices) => list.filter((x) => x.y >= a && x.y <= b);
  const argmax = (list, fn) => list.reduce((m, x) => (fn(x) > fn(m) ? x : m)).y;
  const argmin = (list, fn) => list.reduce((m, x) => (fn(x) < fn(m) ? x : m)).y;
  const hip = argmax(inRange(crotch, crotch + 0.1 * H, torsoS), (x) => x.torso.a);
  const waist = argmin(inRange(hip + 0.03 * H, 0.72 * H, torsoS), (x) => x.torso.a);
  const bust = argmax(inRange(waist, 0.8 * H, torsoS), (x) => x.torso.z + x.torso.b);
  const neck = argmin(inRange(0.8 * H, 0.9 * H, torsoS), (x) => x.torso.a);
  const shoulder = argmax(inRange(bust, neck, torsoS), (x) => x.torso.a + (x.y > bust + 0.02 * H ? 0 : -1));
  const legS = slices.filter((x) => x.legs && x.legs[1]);
  const knee = argmin(inRange(0.22 * H, 0.38 * H, legS), (x) => x.legs[1].a + x.legs[1].b);
  const ankle = argmin(inRange(0.03 * H, 0.12 * H, legS), (x) => x.legs[1].a + x.legs[1].b);
  const armS = slices.filter((x) => x.arms && x.arms[1]);
  const handBottom = Math.min(...armS.map((x) => x.y));
  const wrist = argmin(inRange(handBottom + 0.03 * H, handBottom + 0.12 * H, armS), (x) => x.arms[1].a + x.arms[1].b);
  const landmarks = { ankle, knee, crotch, hip, waist, bust, shoulder, neck, wrist, handBottom, armJoin: r4(armJoin * H), top: H };
  console.log("Alturas (fracción):", Object.fromEntries(Object.entries(landmarks).map(([k, v]) => [k, +(v / H).toFixed(3)])));

  const profOut = join(root, "frontend", "src", "data", "siluetas", `${key}.json`);
  mkdirSync(dirname(profOut), { recursive: true });
  writeFileSync(profOut, JSON.stringify({ source: `Maniquí de silueta ${key} (Lliw Collection)`, height: H, landmarks, slices }));
  console.log(`Perfil: ${profOut} · ${slices.length} cortes`);
}
