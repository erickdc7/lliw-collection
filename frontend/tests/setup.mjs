// Se carga antes de las pruebas (`pnpm test`): registra los ganchos de hooks.mjs.
import { register } from "node:module";

register("./hooks.mjs", import.meta.url);
