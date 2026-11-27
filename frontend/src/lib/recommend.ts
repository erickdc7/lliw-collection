/** Recomendaciones por reglas: silueta + paleta de color. */
import { SEASONS, SILHOUETTES, type SeasonName, type SilhouetteKey } from "./data";
import type { Outfit } from "./store";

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
