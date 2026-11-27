/** Recomendaciones por reglas: silueta + paleta de color. */
import { toLab } from "./color";
import { SEASONS, SILHOUETTES, type CatalogItem, type SeasonName, type SilhouetteKey } from "./data";
import type { Outfit } from "./store";

const labOf = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return toLab(n >> 16, (n >> 8) & 255, n & 255);
};
const deltaE = (a: string, b: string) => {
  const [l1, a1, b1] = labOf(a);
  const [l2, a2, b2] = labOf(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
};

/** Neutros que cada estación lleva bien aunque no estén en su paleta de 8 colores. */
const NEUTRALS: Record<SeasonName, string[]> = {
  Primavera: ["#F4F2EE", "#CDBB9C", "#1E2A4A"],
  Verano: ["#A9AEB5", "#7E8086", "#1E2A4A", "#E6E1D8"],
  Otoño: ["#CDBB9C", "#16130F", "#E6E1D8"],
  Invierno: ["#16130F", "#F4F2EE", "#6D7076", "#1E2A4A", "#A9AEB5"],
};

export type Ranked = { item: CatalogItem; score: number; reasons: string[] };

/** Ordena prendas del catálogo: primero las que van con su paleta y su silueta. */
export function rankCatalog(
  items: CatalogItem[],
  season: SeasonName | null,
  silhouette: SilhouetteKey | null,
): Ranked[] {
  return items
    .map((item) => {
      let score = 0;
      const reasons: string[] = [];
      if (season && item.color) {
        const pal = SEASONS[season].colors.map((c) => c.hex).concat(NEUTRALS[season]);
        const best = Math.min(...pal.map((h) => deltaE(h, item.color!)));
        if (best < 12) {
          score += 2;
          reasons.push(`color de tu paleta ${season}`);
        } else if (best < 22) {
          score += 1;
          reasons.push(`tono cercano a tu paleta`);
        } else score -= 1;
      }
      if (silhouette && item.fits) {
        if (item.fits.includes(silhouette)) {
          score += 2;
          reasons.push(`corte para silueta ${SILHOUETTES[silhouette].name.toLowerCase()}`);
        } else score -= 1;
      }
      return { item, score, reasons };
    })
    .sort((a, b) => b.score - a.score);
}

export type Suggestion = { title: string; why: string; outfit: Outfit };

export function suggestions(season: SeasonName | null, silhouette: SilhouetteKey | null): Suggestion[] {
  const pal = SEASONS[season ?? "Invierno"].colors;
  const sil = silhouette ? SILHOUETTES[silhouette] : null;
  const bz = sil?.bz ?? "entallado";
  const bt = sil?.bt ?? "recto";
  const why = (base: string) =>
    [sil ? `corte para silueta ${sil.name.toLowerCase()}` : null, season ? `colores de tu paleta ${season}` : null, base]
      .filter(Boolean)
      .join(" · ");

  return [
    {
      title: `Sastre clásico en ${pal[0].name.toLowerCase()}`,
      why: why("para oficina y reuniones"),
      outfit: { mode: "sep", bz: { k: bz, c: 0 }, tp: { k: "camisera", c: 7 }, bt: { k: bt, c: 6 }, dr: { k: "recto", c: 0 } },
    },
    {
      title: `Contraste ${pal[6].name.toLowerCase()} y ${pal[3].name.toLowerCase()}`,
      why: why("blusa con lazo para eventos"),
      outfit: { mode: "sep", bz: { k: bz, c: 6 }, tp: { k: "lazo", c: 3 }, bt: { k: "lapiz", c: 6 }, dr: { k: "recto", c: 0 } },
    },
    {
      title: `Vestido ${pal[4].name.toLowerCase()} con saco`,
      why: why("una sola pieza, lista para el día"),
      outfit: { mode: "dress", bz: { k: silhouette === "manz" || silhouette === "pera" ? "largo" : "entallado", c: 6 }, tp: { k: "camisera", c: 7 }, bt: { k: bt, c: 6 }, dr: { k: silhouette === "reloj" ? "cruzado" : "recto", c: 4 } },
    },
  ];
}
