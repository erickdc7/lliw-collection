/**
 * Convierte el maniquí FBX (assets-src/maniqui) a un GLB liviano para la web:
 * une las mallas, lo pone de pie con los pies en y = 0, lo centra, lo escala a metros
 * y guarda solo posiciones y normales (el material lo pone la web).
 *
 * Uso:  node scripts/convert-mannequin.mjs [--info]
 * Autor del modelo: minusdegree-cho (CGTrader), licencia Royalty Free.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Polyfills mínimos para usar los loaders/exporters de three.js en Node.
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
  readAsDataURL(blob) {
    blob.arrayBuffer().then((r) => {
      this.result = `data:${blob.type};base64,` + Buffer.from(r).toString("base64");
      this.onload?.({ target: this });
      this.onloadend?.({ target: this });
    });
  }
};

const THREE = await import("three");
const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
const { mergeGeometries, mergeVertices } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = join(root, "assets-src", "maniqui", "Mannequin_female.FBX");
const out = join(root, "frontend", "public", "models", "mannequin.glb");
const info = process.argv.includes("--info");

// FBXLoader intenta cargar texturas por URL: se desactivan (el material lo pone la web).
THREE.TextureLoader.prototype.load = () => new THREE.Texture();

const buf = readFileSync(src);
const group = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
group.updateMatrixWorld(true);

const parts = [];
group.traverse((o) => {
  if (!o.isMesh) return;
  // Solo el maniquí: el FBX trae además un plano de fondo del estudio.
  if (!/mannequin/i.test(o.name)) return console.log(`(se ignora la malla ${o.name})`);
  const g = o.geometry.clone();
  g.applyMatrix4(o.matrixWorld);
  const bb = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
  parts.push({ name: o.name, verts: g.attributes.position.count, tris: (g.index ? g.index.count : g.attributes.position.count) / 3, bb, g });
});

const all = new THREE.Box3();
parts.forEach((p) => all.union(p.bb));
const size = all.getSize(new THREE.Vector3());
console.log("Mallas:", parts.length);
for (const p of parts)
  console.log(` - ${p.name || "(sin nombre)"}: ${p.verts} vértices, ${Math.round(p.tris)} triángulos`);
console.log("Caja total:", all.min.toArray().map((v) => v.toFixed(2)), all.max.toArray().map((v) => v.toFixed(2)));
console.log("Tamaño:", size.toArray().map((v) => v.toFixed(2)));
if (info) process.exit(0);

// Unir, quedarnos con posición y normal, y soldar vértices duplicados.
const merged = mergeGeometries(
  parts.map((p) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", p.g.attributes.position);
    if (p.g.attributes.normal) g.setAttribute("normal", p.g.attributes.normal);
    if (p.g.index) g.setIndex(p.g.index);
    return g.index ? g.toNonIndexed() : g;
  }),
);
let geo = mergeVertices(merged, 1e-3);

// Simplificar con meshoptimizer: ~40 mil triángulos conservan la forma y cargan rápido en el celular.
const { MeshoptSimplifier } = await import("meshoptimizer");
await MeshoptSimplifier.ready;
{
  const pos = geo.attributes.position.array;
  const idx = new Uint32Array(geo.index.array);
  const target = Math.min(idx.length, 40000 * 3);
  const [simplified, err] = MeshoptSimplifier.simplify(idx, pos, 3, target, 0.01);
  console.log(`Simplificado: ${idx.length / 3} → ${simplified.length / 3} triángulos (error ${err.toFixed(4)})`);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", geo.attributes.position);
  g.setIndex(new THREE.BufferAttribute(simplified, 1));
  // Quitar vértices que ya no se usan.
  geo = mergeVertices(g.toNonIndexed(), 1e-6);
}

// El eje más largo es la altura: se lleva a Y.
const up = ["x", "y", "z"].reduce((a, k) => (size[k] > size[a] ? k : a), "y");
if (up === "z") geo.rotateX(-Math.PI / 2);
if (up === "x") geo.rotateZ(Math.PI / 2);
geo.computeBoundingBox();
let bb = geo.boundingBox;
const height = bb.max.y - bb.min.y;
const s = 1.65 / height; // estatura de referencia 1,65 m
geo.scale(s, s, s);
geo.computeBoundingBox();
bb = geo.boundingBox;
const c = bb.getCenter(new THREE.Vector3());
geo.translate(-c.x, -bb.min.y, -c.z);
geo.computeVertexNormals();
geo.computeBoundingBox();

const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
mesh.name = "mannequin";
const glb = await new GLTFExporter().parseAsync(mesh, { binary: true });
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(glb));
console.log(`GLB: ${out} · ${(glb.byteLength / 1024).toFixed(0)} KB · ${geo.attributes.position.count} vértices`);
console.log("Caja final:", geo.boundingBox.min.toArray().map((v) => v.toFixed(3)), geo.boundingBox.max.toArray().map((v) => v.toFixed(3)));

// --- Perfil del cuerpo ---------------------------------------------------------------
// Corta el maniquí con planos horizontales (intersección exacta con los triángulos) y guarda,
// cada ~8 mm, la elipse del torso (o de cada pierna) y de cada brazo. La ropa 3D se construye
// sobre este perfil, así calza con el maniquí; las alturas clave salen de los mismos cortes.
{
  const H = 1.65;
  const pos = geo.attributes.position;
  const idx = geo.index.array;
  const P = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)];
  const section = (y) => {
    const pts = [];
    for (let t = 0; t < idx.length; t += 3) {
      const v = [P(idx[t]), P(idx[t + 1]), P(idx[t + 2])];
      for (let e = 0; e < 3; e++) {
        const a = v[e];
        const b = v[(e + 1) % 3];
        if ((a[1] - y) * (b[1] - y) < 0) {
          const k = (y - a[1]) / (b[1] - a[1]);
          pts.push([a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k]);
        }
      }
    }
    return pts;
  };
  const RADIAL = 36; // direcciones alrededor del centro (0 = frente +z, π/2 = +x)
  const ellipse = (pts) => {
    if (pts.length < 6) return null;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const r = (v) => Math.round(v * 10000) / 10000;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    // Contorno real: radio máximo en cada dirección (el cuerpo no es una elipse: busto, cadera…).
    const rad = new Array(RADIAL).fill(0);
    for (const [x, z] of pts) {
      let th = Math.atan2(x - cx, z - cz);
      if (th < 0) th += Math.PI * 2;
      const i = Math.floor((th / (Math.PI * 2)) * RADIAL) % RADIAL;
      rad[i] = Math.max(rad[i], Math.hypot(x - cx, z - cz));
    }
    // Direcciones sin puntos: se interpolan con las vecinas.
    for (let i = 0; i < RADIAL; i++)
      if (!rad[i]) {
        let a = 1, b = 1;
        while (!rad[(i - a + RADIAL) % RADIAL] && a < RADIAL) a++;
        while (!rad[(i + b) % RADIAL] && b < RADIAL) b++;
        rad[i] = (rad[(i - a + RADIAL) % RADIAL] * b + rad[(i + b) % RADIAL] * a) / (a + b);
      }
    const smoothR = rad.map((v, i) => Math.max(v, (rad[(i + RADIAL - 1) % RADIAL] + rad[(i + 1) % RADIAL]) / 2));
    return { x: r(cx), z: r(cz), a: r((x1 - x0) / 2), b: r((z1 - z0) / 2), r: smoothR.map(r) };
  };
  /** Separa brazo de torso en un lado: el hueco más externo (>6 mm) más allá de 6 cm del centro. */
  const armSplit = (pts, side) => {
    const xs = pts.filter(([x]) => x * side > 0).map(([x]) => Math.abs(x)).sort((a, b) => a - b);
    let split = null;
    for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 0.006 && xs[i - 1] > 0.06) split = (xs[i] + xs[i - 1]) / 2;
    return split;
  };

  const slices = [];
  for (let f = 0.005; f < 0.995; f += 0.005) {
    const y = f * H;
    const pts = section(y);
    const joined = pts.some(([x]) => Math.abs(x) < 0.004);
    const sl = { y: Math.round(y * 10000) / 10000, joined };
    let core = pts;
    if (f > 0.38 && f < 0.84) {
      const arms = [];
      for (const side of [-1, 1]) {
        const sp = armSplit(pts, side);
        arms.push(sp === null ? null : ellipse(pts.filter(([x]) => x * side > sp)));
        if (sp !== null) core = core.filter(([x]) => !(x * side > sp));
      }
      sl.arms = arms;
    }
    // En hombros (74–85 %) el torso incluye los brazos: la ropa los cubre como una hombrera.
    if (joined || f > 0.6) sl.torso = ellipse(f >= 0.743 && f <= 0.85 ? pts : core);
    else sl.legs = [ellipse(core.filter(([x]) => x < 0)), ellipse(core.filter(([x]) => x > 0))];
    slices.push(sl);
  }

  // Alturas clave.
  const torsoS = slices.filter((s) => s.torso && s.joined);
  const crotch = torsoS.filter((s) => s.y > 0.35 * H)[0].y;
  const inRange = (a, b, list = slices) => list.filter((s) => s.y >= a && s.y <= b);
  const argmax = (list, f) => list.reduce((m, s) => (f(s) > f(m) ? s : m)).y;
  const argmin = (list, f) => list.reduce((m, s) => (f(s) < f(m) ? s : m)).y;
  const hip = argmax(inRange(crotch, crotch + 0.1 * H, torsoS), (s) => s.torso.a);
  const waist = argmin(inRange(hip + 0.03 * H, 0.72 * H, torsoS), (s) => s.torso.a);
  const bust = argmax(inRange(waist, 0.8 * H, torsoS), (s) => s.torso.z + s.torso.b);
  const neck = argmin(inRange(0.8 * H, 0.9 * H, torsoS), (s) => s.torso.a);
  const shoulder = argmax(inRange(bust, neck, torsoS), (s) => s.torso.a + (s.y > bust + 0.02 * H ? 0 : -1));
  const legS = slices.filter((s) => s.legs && s.legs[1]);
  const knee = argmin(inRange(0.22 * H, 0.38 * H, legS), (s) => s.legs[1].a + s.legs[1].b);
  const ankle = argmin(inRange(0.03 * H, 0.12 * H, legS), (s) => s.legs[1].a + s.legs[1].b);
  const armS = slices.filter((s) => s.arms && s.arms[1]);
  const handBottom = Math.min(...armS.map((s) => s.y));
  const wrist = argmin(inRange(handBottom + 0.03 * H, handBottom + 0.12 * H, armS), (s) => s.arms[1].a + s.arms[1].b);
  const landmarks = { ankle, knee, crotch, hip, waist, bust, shoulder, neck, wrist, handBottom, top: H };
  console.log("Alturas (m):", Object.fromEntries(Object.entries(landmarks).map(([k, v]) => [k, +v.toFixed(3)])));
  const at = (y) => slices.reduce((m, s) => (Math.abs(s.y - y) < Math.abs(m.y - y) ? s : m));
  console.log("Torso en cadera/cintura/busto:", at(hip).torso, at(waist).torso, at(bust).torso);

  const profOut = join(root, "frontend", "src", "data", "mannequin-profile.json");
  writeFileSync(profOut, JSON.stringify({ source: "Female mannequin (minusdegree-cho, CGTrader)", height: H, landmarks, slices }));
  console.log(`Perfil: ${profOut} · ${slices.length} cortes`);
}
