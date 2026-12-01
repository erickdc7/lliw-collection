/* Generado desde recursos/marca/logo-hd.png: piezas del logo para la animación de carga. */
/* Coordenadas en píxeles del logo HD (viewBox de la animación). */
export const LOGO_W = 2129;
export const LOGO_H = 1749;

export type LogoPart = { x: number; y: number; w: number; h: number };

export const LOGO_PARTS = {
  vestido: { x: 57, y: 366, w: 228, h: 959 },
  linea: { x: 24, y: 24, w: 1956, h: 1335 },
  l: { x: 741, y: 428, w: 219, h: 758 },
  i: { x: 1058, y: 750, w: 159, h: 436 },
  punto: { x: 1083, y: 602, w: 95, h: 96 },
  w: { x: 1263, y: 763, w: 584, h: 423 },
  hilo: { x: 1700, y: 723, w: 405, h: 373 },
  aguja: { x: 1824, y: 622, w: 217, h: 652 },
  regla: { x: 414, y: 1642, w: 1194, h: 83 },
  c0: { x: 131, y: 1443, w: 122, h: 143 },
  c1: { x: 329, y: 1443, w: 145, h: 143 },
  c2: { x: 547, y: 1446, w: 94, h: 138 },
  c3: { x: 711, y: 1446, w: 93, h: 138 },
  c4: { x: 874, y: 1446, w: 98, h: 138 },
  c5: { x: 1042, y: 1443, w: 123, h: 143 },
  c6: { x: 1236, y: 1446, w: 116, h: 138 },
  c7: { x: 1423, y: 1446, w: 41, h: 138 },
  c8: { x: 1538, y: 1443, w: 144, h: 143 },
  c9: { x: 1756, y: 1446, w: 135, h: 140 },
} satisfies Record<string, LogoPart>;

export type LogoPartName = keyof typeof LOGO_PARTS;
