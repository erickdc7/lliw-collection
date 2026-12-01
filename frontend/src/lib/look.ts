import { BASE_CATALOG, DESIGNS, SILHOUETTES, STORE, type CatalogItem, type SilhouetteKey, type Slot } from "./data";
import type { Outfit } from "./store";

export const catalogKey = (id: string) => `cat:${id}`;

/**
 * Las prendas del catálogo se llaman «Modelo · color» (o «Conjunto … · saco»): devuelve las dos partes. Sin
 * « · » (prendas que carga el taller), la segunda va vacía.
 */
export function nameParts(name: string): [string, string] {
  const [base, part = ""] = name.split(" · ");
  return [base, part];
}

/** Probador en el maniquí 3D, con la pestaña de diseños a medida abierta. */
export const PROBADOR_3D_MEDIDA = "/probador?vista=3d&prendas=medida";

/**
 * Conjunto sastre a medida con colores de la paleta (blazer en el 1.º color, blusa en el 8.º y pantalón
 * en el 7.º): blazer y pantalón según la silueta, o entallado y recto si no la eligió.
 */
export function designLook(silhouette: SilhouetteKey | null): Outfit {
  const s = silhouette ? SILHOUETTES[silhouette] : null;
  return {
    mode: "sep",
    bz: { k: s?.bz ?? "entallado", c: 0 },
    tp: { k: "camisera", c: 7 },
    bt: { k: s?.bt ?? "recto", c: 6 },
    dr: { k: "ninguno", c: 0 },
  };
}

export function findItem(key: string, catalog: CatalogItem[]): CatalogItem | null {
  return key.startsWith("cat:") ? (catalog.find((c) => c.id === key.slice(4)) ?? null) : null;
}

export const fullCatalog = (custom: CatalogItem[]) => BASE_CATALOG.concat(custom);

/**
 * Pone una prenda del taller en el look (desde el inicio o Estilo y cortes); si es parte de un conjunto,
 * también la otra pieza. Se quitan las piezas a medida del look anterior: el probador abre en la foto,
 * donde solo se ven prendas del taller.
 */
export function wear(o: Outfit, it: CatalogItem, catalog: CatalogItem[]): Outfit {
  const keep = (s: Outfit[Slot]) => ({ ...s, k: findItem(s.k, catalog) ? s.k : "ninguno" });
  const next: Outfit = {
    mode: "sep",
    bz: keep(o.bz),
    tp: keep(o.tp),
    bt: keep(o.bt),
    dr: keep(o.dr),
    [it.type]: { ...o[it.type], k: catalogKey(it.id) },
  };
  if (it.cj)
    for (const p of catalog) if (p.cj === it.cj && p.id !== it.id) next[p.type] = { ...o[p.type], k: catalogKey(p.id) };
  return next;
}

export const activeSlots = (o: Outfit): Slot[] =>
  o.mode === "dress" ? ["dr", "bz"] : ["bz", "tp", "bt"];

export type LookLine = { slot: Slot; name: string; price: number | null };

/** Prendas del look. Precio `null` = prenda de tienda sin precio publicado (a cotizar). */
export function lookLines(o: Outfit, catalog: CatalogItem[]): LookLine[] {
  return activeSlots(o).flatMap((slot) => {
    const k = o[slot].k;
    if (k === "ninguno") return [];
    const it = findItem(k, catalog);
    if (it) return [{ slot, name: it.name, price: it.price > 0 ? it.price : null }];
    const d = DESIGNS[slot][k];
    return d ? [{ slot, name: d.name, price: d.price }] : [];
  });
}

export function lookTotals(lines: LookLine[], code: string | null) {
  const subtotal = lines.reduce((a, l) => a + (l.price ?? 0), 0);
  const pending = lines.some((l) => l.price === null);
  const discount = code ? Math.round(subtotal * STORE.discount) : 0;
  return { subtotal, discount, total: subtotal - discount, pending };
}

export function whatsappLink(text: string) {
  const n = STORE.whatsapp.replace(/\D/g, "");
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

export const soles = (n: number) => `S/ ${n.toLocaleString("es-PE")}`;
