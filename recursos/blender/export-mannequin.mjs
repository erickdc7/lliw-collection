/**
 * Exporta el maniquí deformado a una silueta (tal cual se ve en Estilo) como OBJ para Blender.
 * Uso (desde la raíz): node recursos/blender/export-mannequin.mjs reloj
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fe = join(here, "..", "..", "frontend");
const pnpm = join(fe, "node_modules", ".pnpm");
const jitiDir = readdirSync(pnpm).find((d) => d.startsWith("jiti@"));
const { createJiti } = await import(pathToFileURL(join(pnpm, jitiDir, "node_modules", "jiti", "lib", "jiti.mjs")).href);
globalThis.self ??= globalThis;
const jiti = createJiti(pathToFileURL(join(fe, "package.json")).href, { alias: { "@": join(fe, "src") }, interopDefault: true });
const THREE = await jiti.import("three");
const { GLTFLoader } = await jiti.import("three/examples/jsm/loaders/GLTFLoader.js");
const M = await jiti.import(join(fe, "src/lib/three/mannequin.ts"));
const D = await jiti.import(join(fe, "src/lib/data.ts"));

const shape = process.argv[2] || "reloj";
const buf = readFileSync(join(fe, "public/models/mannequin.glb"));
const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", res, rej));
let base;
gltf.scene.traverse((o) => { if (o.isMesh && !base) { base = o.geometry.clone(); base.applyMatrix4(o.matrixWorld); } });
const m = { H: 165, ...D.SILHOUETTES[shape].measures };
const parts = M.classifyParts(base);
const g = M.deformMannequin(base, parts, m, shape, false);
const p = g.attributes.position;
const lines = [`# maniquí ${shape} (Y arriba, metros)`];
for (let i = 0; i < p.count; i++) lines.push(`v ${p.getX(i).toFixed(5)} ${p.getY(i).toFixed(5)} ${p.getZ(i).toFixed(5)}`);
const idx = g.index;
for (let i = 0; i < idx.count; i += 3) lines.push(`f ${idx.getX(i) + 1} ${idx.getX(i + 1) + 1} ${idx.getX(i + 2) + 1}`);
mkdirSync(join(here, "out"), { recursive: true });
writeFileSync(join(here, "out", `maniqui-${shape}.obj`), lines.join("\n"));
// Parte de cada vértice (0 torso, 1-2 piernas, 3-4 brazos), en el mismo orden que el OBJ.
writeFileSync(join(here, "out", `maniqui-${shape}.parts.json`), JSON.stringify(Array.from(parts)));
const bb = new THREE.Box3().setFromBufferAttribute(p);
console.log(shape, p.count, "verts", idx.count / 3, "tris", "bbox", bb.min.toArray().map((v) => v.toFixed(3)), bb.max.toArray().map((v) => v.toFixed(3)));
