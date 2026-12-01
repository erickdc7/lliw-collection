/*
 * Pruebas de las reglas que la web usa por dentro (sin navegador): `pnpm test`.
 * Corren con el ejecutor de pruebas de Node, que entiende TypeScript sin instalar nada.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { invitation, nameProblem } from "@/lib/amigas";
import { luminance, printOn } from "@/lib/color/contrast";
import { BASE_CATALOG, SEASONS, type SeasonName } from "@/lib/data";
import { rankCatalog } from "@/lib/recommend";

const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

test("cada nombre impreso sobre una tela llega al contraste AA (4,5:1)", () => {
  for (const s of Object.values(SEASONS)) {
    for (const c of s.colors) {
      const ink = printOn(c.hex) === "text-print-dark" ? luminance("#000000") : luminance("#ffffff");
      const r = ratio(ink, luminance(c.hex));
      assert.ok(r >= 4.5, `${c.name} (${c.hex}): ${r.toFixed(2)}:1`);
    }
  }
});

test("Amigas Lliw: pide nombre y apellido", () => {
  assert.match(nameProblem(""), /nombre y apellido/);
  assert.match(nameProblem("   "), /nombre y apellido/);
  assert.match(nameProblem("Andrea"), /apellido/);
  assert.match(nameProblem("A R"), /nombre y apellido/); // letras sueltas no cuentan
  assert.equal(nameProblem("Andrea Ríos"), "");
  assert.equal(nameProblem("  María José   Pérez "), "");
});

test("Amigas Lliw: la invitación lleva el test y el nombre de quien recomienda", () => {
  const text = invitation("  Andrea   Ríos ");
  assert.match(text, /\/test/);
  assert.match(text, /de parte de Andrea Ríos \(Amigas Lliw\)/);
});

test("«Va con tu paleta»: sin test no marca nada; con test, solo colores de la paleta", () => {
  const none = rankCatalog(BASE_CATALOG, null, null);
  assert.equal(none.filter((r) => r.reasons.some((x) => x.startsWith("color de tu paleta"))).length, 0);
  for (const season of Object.keys(SEASONS) as SeasonName[]) {
    const ranked = rankCatalog(BASE_CATALOG, season, null);
    assert.equal(ranked.length, BASE_CATALOG.length);
    const ok = ranked.filter((r) => r.reasons.some((x) => x.startsWith("color de tu paleta")));
    for (const r of ok) assert.ok(r.item.color, `${r.item.id} no tiene color y quedó marcada`);
    // Las que van con la paleta van primero.
    const firstMiss = ranked.findIndex((r) => !ok.includes(r));
    if (firstMiss >= 0) assert.ok(ranked.slice(firstMiss).every((r) => !ok.includes(r)), season);
  }
});
