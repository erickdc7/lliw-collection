// Ganchos de carga para correr las pruebas con Node (sin instalar nada): resuelven el alias «@/» y las
// importaciones sin extensión como lo hace Next, y convierten los .json en módulos.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve as resolvePath } from "node:path";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const EXTS = ["", ".ts", ".tsx", "/index.ts"];

function local(base) {
  for (const ext of EXTS) {
    const p = base + ext;
    if (existsSync(p) && !p.endsWith("/") && (ext || /\.\w+$/.test(p))) return pathToFileURL(p).href;
  }
  return null;
}

export async function resolve(specifier, context, next) {
  let base = null;
  if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:"))
    base = resolvePath(dirname(fileURLToPath(context.parentURL)), specifier);
  if (base) {
    const url = local(base);
    if (url) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.endsWith(".json")) {
    const { source } = await next(url, { ...context, format: "json", importAttributes: { type: "json" } });
    return { format: "module", source: `export default ${source};`, shortCircuit: true };
  }
  // Los .ts de la web son módulos ES (como los ve Next): se le dice a Node para que no tenga que adivinarlo.
  if (/\.tsx?$/.test(url)) return next(url, { ...context, format: "module-typescript" });
  return next(url, context);
}
