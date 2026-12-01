/** Luminancia relativa (WCAG 2) de un color #rrggbb. */
export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/**
 * Clase de color para un nombre impreso sobre una tela: negro o blanco, el que más contraste da. Con negro y
 * blanco puros cualquier tela llega al menos a 4,58:1 (WCAG AA para texto chico). Con la tinta de la marca o
 * con el blanco hueso, las telas de tono medio (frambuesa, terracota, oliva, fucsia, calabaza) quedaban
 * por debajo de 4,5.
 */
export function printOn(hex: string) {
  const l = luminance(hex);
  // Contraste con negro: (l + 0.05) / 0.05; con blanco: 1.05 / (l + 0.05).
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? "text-print-dark" : "text-print-light";
}
