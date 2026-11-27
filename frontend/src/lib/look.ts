import { BASE_CATALOG, DESIGNS, STORE, type CatalogItem, type Slot } from "./data";
import type { Outfit } from "./store";

export const catalogKey = (id: string) => `cat:${id}`;

export function findItem(key: string, catalog: CatalogItem[]): CatalogItem | null {
  return key.startsWith("cat:") ? (catalog.find((c) => c.id === key.slice(4)) ?? null) : null;
}

export const fullCatalog = (custom: CatalogItem[]) => BASE_CATALOG.concat(custom);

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
