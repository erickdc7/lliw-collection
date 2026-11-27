import type { SilhouetteKey } from "@/lib/data";

/**
 * Ilustración de línea de cada tipo de cuerpo, de frente.
 * Anchos relativos de hombros, busto, cintura y cadera exagerados lo justo para leerse a simple vista,
 * con la figura geométrica de la silueta (reloj, triángulo…) de fondo.
 */
const SHAPES: Record<SilhouetteKey, { sh: number; bu: number; wa: number; hi: number; guide: string }> = {
  reloj: { sh: 1, bu: 1, wa: 0.66, hi: 1.02, guide: "M24 34 L76 34 L50 70 L76 106 L24 106 L50 70 Z" },
  pera: { sh: 0.82, bu: 0.84, wa: 0.7, hi: 1.18, guide: "M38 34 L62 34 L82 106 L18 106 Z" },
  rect: { sh: 0.94, bu: 0.94, wa: 0.88, hi: 0.94, guide: "M27 34 L73 34 L73 106 L27 106 Z" },
  manz: { sh: 0.92, bu: 1.06, wa: 1.08, hi: 0.94, guide: "M50 30 C82 30 84 70 78 106 L22 106 C16 70 18 30 50 30 Z" },
  inv: { sh: 1.18, bu: 1.04, wa: 0.82, hi: 0.82, guide: "M18 34 L82 34 L62 106 L38 106 Z" },
};

export function SilhouetteIcon({ shape, className = "" }: { shape: SilhouetteKey; className?: string }) {
  const s = SHAPES[shape];
  const W = 24; // medio ancho base
  const x = (k: number) => W * k;
  // Contorno derecho de arriba (cuello) hacia abajo (pie); el izquierdo es su espejo.
  const right: [number, number][] = [
    [7, 26],
    [x(s.sh) * 0.62, 31],
    [x(s.sh), 37],
    [x(s.bu) * 0.96, 52],
    [x(s.wa), 70],
    [x(s.hi), 92],
    [x(s.hi) * 0.86, 108],
    [x(s.hi) * 0.5 + 4, 140],
    [x(s.hi) * 0.28 + 4, 170],
    [6, 172],
  ];
  const pt = ([px, py]: [number, number], side: 1 | -1) => `${50 + side * px} ${py}`;
  const curve = (pts: [number, number][], side: 1 | -1) => {
    let d = "";
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const my = (y0 + y1) / 2;
      d += ` C ${pt([x0, my], side)} ${pt([x1, my], side)} ${pt([x1, y1], side)}`;
    }
    return d;
  };
  const body =
    `M ${pt(right[0], 1)}` +
    curve(right, 1) +
    ` L 50 126 L ${pt(right[right.length - 1], -1)}` +
    curve([...right].reverse(), -1) +
    " Z";
  // Brazos: caen desde el hombro, separados del torso.
  const arm = (side: 1 | -1) => {
    const sx = x(s.sh);
    return `M ${50 + side * (sx - 1)} 38 C ${50 + side * (sx + 5)} 60 ${50 + side * (Math.max(sx, x(s.hi)) + 5)} 84 ${50 + side * (Math.max(sx, x(s.hi)) + 6)} 104`;
  };

  return (
    <svg viewBox="0 0 100 180" className={className} aria-hidden fill="none">
      <path d={s.guide} className="fill-wine/[0.07] stroke-wine/25" strokeWidth={1} strokeDasharray="3 3" />
      <ellipse cx={50} cy={14} rx={8} ry={10} className="fill-card stroke-current" strokeWidth={1.6} />
      <path d={body} className="fill-card stroke-current" strokeWidth={1.6} strokeLinejoin="round" />
      <path d={`${arm(1)} ${arm(-1)}`} className="stroke-current" strokeWidth={1.6} strokeLinecap="round" />
      {/* Línea de cintura para leer la proporción. */}
      <path d={`M ${50 - x(s.wa) + 2} 70 L ${50 + x(s.wa) - 2} 70`} className="stroke-current opacity-35" strokeWidth={1} strokeDasharray="2 2" />
    </svg>
  );
}
