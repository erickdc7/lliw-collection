/**
 * Exporta las piezas base de las prendas (las de la web) como OBJ: en Blender se usan como
 * molde inicial y la simulación de tela les da la caída real.
 * Uso: node recursos/blender/export-garments.mjs reloj
 */
import { readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fe = join(here, "..", "..", "frontend");
const pnpm = join(fe, "node_modules", ".pnpm");
const jitiDir = readdirSync(pnpm).find((d) => d.startsWith("jiti@"));
const { createJiti } = await import(pathToFileURL(join(pnpm, jitiDir, "node_modules", "jiti", "lib", "jiti.mjs")).href);
globalThis.self ??= globalThis;
const jiti = createJiti(pathToFileURL(join(fe, "package.json")).href, { alias: { "@": join(fe, "src") }, interopDefault: true });
const M = await jiti.import(join(fe, "src/lib/three/mannequin.ts"));
const G = await jiti.import(join(fe, "src/lib/three/garments.ts"));
const D = await jiti.import(join(fe, "src/lib/data.ts"));

const shape = process.argv[2] || "reloj";
const b = M.mannequinBody({ H: 165, ...D.SILHOUETTES[shape].measures }, shape, false);
const blazer = { slot: "bz", design: "entallado", color: "#7B0D26" };
const specs = [
  { file: "pantalon", spec: { slot: "bt", design: "recto", color: "#3a3d44" } },
  { file: "blusa", spec: { slot: "tp", design: "camisera", color: "#f2efe9" }, outer: undefined },
  { file: "saco", spec: blazer },
];
mkdirSync(join(here, "out"), { recursive: true });
for (const { file, spec, outer } of specs) {
  const pieces = G.garmentPieces(spec, b, 0.5, outer).filter((p) => p.kind === "fabric");
  const lines = [];
  let off = 1;
  for (const p of pieces) {
    const g = p.geometry.index ? p.geometry : p.geometry;
    const pos = g.attributes.position;
    lines.push(`o ${p.key}`);
    for (let i = 0; i < pos.count; i++) lines.push(`v ${pos.getX(i).toFixed(5)} ${pos.getY(i).toFixed(5)} ${pos.getZ(i).toFixed(5)}`);
    const idx = g.index;
    for (let i = 0; i < idx.count; i += 3) lines.push(`f ${idx.getX(i) + off} ${idx.getX(i + 1) + off} ${idx.getX(i + 2) + off}`);
    off += pos.count;
  }
  writeFileSync(join(here, "out", `${file}-${shape}.obj`), lines.join("\n"));
  console.log(file, pieces.map((p) => `${p.key}:${p.geometry.attributes.position.count}`).join(" "));
}
