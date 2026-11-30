/** Recomendaciones por reglas: silueta + paleta de color. */
import { toLab } from "./color";
import { SEASONS, SILHOUETTES, type CatalogItem, type SeasonName, type SilhouetteKey } from "./data";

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
