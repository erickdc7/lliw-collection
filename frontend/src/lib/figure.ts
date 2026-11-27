/**
 * Figura 2D (SVG) con prendas vectoriales o fotos del catálogo.
 * Portado del prototipo HTML. Devuelve el marcado interno de un <svg viewBox="0 0 300 510">.
 */
import type { CatalogItem, Measures, Slot, Swatch } from "./data";
import { findItem } from "./look";
import type { Outfit } from "./store";

type Pt = [number, number];
type Geo = { sh: number; bu: number; wa: number; hi: number };
type Ease = { bu: number; wa: number; hi: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const MANNEQUIN = "/brand/mannequin.png";

export function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const m = f < 0 ? 0 : 255;
  const t = Math.abs(f);
  return (
    "#" +
    [n >> 16, (n >> 8) & 255, n & 255]
      .map((v) => Math.round(lerp(v, m, t)).toString(16).padStart(2, "0"))
      .join("")
  );
}

const smooth = (p: Pt[]) => {
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${p[0]}L${mid(p[0], p[1])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${p[i]} ${mid(p[i], p[i + 1])}`;
  return d + `L${p[p.length - 1]}Z`;
};

const geo = (m: Measures): Geo => {
  const k = 500 / m.H;
  return { sh: m.B * 0.18 * k, bu: m.B * 0.15 * k, wa: m.W * 0.13 * k, hi: m.C * 0.15 * k };
};

const halfWidth = (g: Geo, y: number) => {
  const p: Pt[] = [
    [92, g.sh * 0.9],
    [130, g.bu * 1.05],
    [150, g.bu],
    [205, g.wa],
    [262, g.hi],
    [330, g.hi * 0.93],
  ];
  if (y <= 92) return p[0][1];
  for (let i = 1; i < 6; i++)
    if (y <= p[i][0]) {
      const a = p[i - 1];
      const b = p[i];
      return lerp(a[1], b[1], (y - a[0]) / (b[0] - a[0]));
    }
  return p[5][1];
};

const easeAt = (e: Ease, y: number) =>
  y < 150
    ? e.bu
    : y < 205
      ? lerp(e.bu, e.wa, (y - 150) / 55)
      : y < 262
        ? lerp(e.wa, e.hi, (y - 205) / 57)
        : e.hi;

const torso = (g: Geo, e: Ease, top: number, hem: number) => {
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let y = top; y < hem; y += 12) {
    const w = halfWidth(g, y) + easeAt(e, y);
    L.push([-w, y]);
    R.push([w, y]);
  }
  const w = halfWidth(g, hem) + easeAt(e, hem);
  L.push([-w, hem]);
  R.push([w, hem]);
  return smooth(L.concat(R.reverse()));
};

const sleeve = (g: Geo, len: number, e: number, s: number) => {
  const x = g.sh;
  const o: Pt[] = [
    [x, 92],
    [x + 9 + e, 150],
    [x + 13 + e, 215],
    [x + 11 + e, len],
  ];
  const i: Pt[] = [
    [x - 4, len],
    [x - 8, 215],
    [g.bu + 6, 150],
    [g.bu + 4, 110],
  ];
  return smooth(o.concat(i).map((p) => [p[0] * s, p[1]] as Pt));
};

const skirt = (g: Geo, hem: number, hemW: number) =>
  smooth([
    [-halfWidth(g, 205) - 2, 205],
    [-g.hi - 3, 262],
    [-hemW, hem],
    [hemW, hem],
    [g.hi + 3, 262],
    [halfWidth(g, 205) + 2, 205],
  ]);

const pants = (g: Geo, wide: boolean) => {
  const w = g.wa + 3;
  const h = g.hi + 4;
  const ow = g.hi * (wide ? 1.05 : 0.58);
  const iw = g.hi * (wide ? 0.12 : 0.1);
  return `M${-w} 205L${-h} 262L${-ow} 490L${-iw} 490L0 296L${iw} 490L${ow} 490L${h} 262L${w} 205Z`;
};

const BLAZER_EASE: Record<string, [Ease, number]> = {
  entallado: [{ bu: 5, wa: 4, hi: 6 }, 272],
  cruzado: [{ bu: 8, wa: 7, hi: 8 }, 285],
  oversize: [{ bu: 20, wa: 22, hi: 22 }, 300],
  largo: [{ bu: 8, wa: 8, hi: 9 }, 335],
};

export type FigureOptions = {
  outfit: Outfit;
  measures: Measures;
  palette: Swatch[];
  catalog: CatalogItem[];
  /** Ángulo en grados (0 frente, 180 espalda). */
  angle?: number;
  /** Multiplicador de holgura. */
  ease?: number;
  /** Solo el maniquí, sin prendas. */
  bare?: boolean;
};

export function figureMarkup({
  outfit: o,
  measures,
  palette,
  catalog,
  angle = 0,
  ease: mult = 1,
  bare = false,
}: FigureOptions) {
  const g = geo(measures);
  const rad = (angle * Math.PI) / 180;
  const front = Math.cos(rad) >= 0;
  const sx = Math.max(0.3, Math.abs(Math.cos(rad)));
  const ln = "#0004";
  const col = (sl: Slot) => palette[o[sl].c]?.hex ?? "#7B0D26";
  const item = (k: string) => findItem(k, catalog);

  let s = `<g transform="scale(${((g.sh + g.hi) / 93.6).toFixed(3)} 1)"><image href="${MANNEQUIN}" x="-150" y="0" width="300" height="510"/></g>`;
  if (bare) return `<g transform="translate(150 0) scale(${sx} 1)">${s}</g>`;

  const dress = o.mode === "dress";
  const photo = (sl: Slot, x: number, y: number, w: number, h: number) => {
    const it = item(o[sl].k);
    if (!it) return "";
    const src = !front && it.imageBack ? it.imageBack : it.image;
    return `<image href="${src}" x="${x}" y="${it.p ? it.p.y : y}" width="${w}" height="${it.p ? it.p.h : h}" preserveAspectRatio="xMidYMin meet"/>`;
  };
  const pe = (e: Ease): Ease => ({ bu: e.bu * mult, wa: e.wa * mult, hi: e.hi * mult });

  const vec = (sl: Slot) => {
    const k = o[sl].k;
    const c = col(sl);
    const dk = shade(c, -0.25);
    let r = "";
    if (sl === "bt") {
      if (k === "recto" || k === "palazzo")
        r = `<path d="${pants(g, k === "palazzo")}" fill="${c}" stroke="${ln}"/><path d="M${-g.hi * 0.4} 300L${-g.hi * 0.3} 488M${g.hi * 0.4} 300L${g.hi * 0.3} 488" stroke="${dk}" opacity=".5" fill="none"/>`;
      else
        r = `<path d="${skirt(g, k === "lapiz" ? 395 : 420, k === "lapiz" ? g.hi * 0.82 : g.hi * 1.5)}" fill="${c}" stroke="${ln}"/>`;
    } else if (sl === "tp") {
      const e = pe({ bu: 3, wa: 3, hi: 3 });
      r = `<path d="${torso(g, e, 92, 250)}" fill="${c}" stroke="${ln}"/><path d="${sleeve(g, 138, 2, -1)}${sleeve(g, 138, 2, 1)}" fill="${c}" stroke="${ln}"/>`;
      if (front)
        r +=
          k === "camisera"
            ? `<path d="M-14 84L0 106L14 84L10 78L0 92L-10 78Z" fill="${shade(c, 0.25)}" stroke="${ln}"/>`
            : k === "lazo"
              ? `<ellipse cx="-8" cy="100" rx="9" ry="6" fill="${dk}"/><ellipse cx="8" cy="100" rx="9" ry="6" fill="${dk}"/><circle cx="0" cy="100" r="4" fill="${c}"/>`
              : `<path d="M-18 88Q0 110 18 88" stroke="${dk}" fill="none"/>`;
    } else if (sl === "dr") {
      const e = pe({ bu: 3, wa: 4, hi: 6 });
      const L2: Pt[] = [];
      const R2: Pt[] = [];
      for (let y = 92; y <= 205; y += 12) {
        const w = halfWidth(g, y) + easeAt(e, y);
        L2.push([-w, y]);
        R2.push([w, y]);
      }
      const body = L2.concat(
        [
          [-g.hi - 6, 262],
          [-g.hi * 0.85, 395],
          [g.hi * 0.85, 395],
          [g.hi + 6, 262],
        ] as Pt[],
        R2.reverse(),
      );
      r =
        `<path d="${smooth(body)}" fill="${c}" stroke="${ln}"/>` +
        (front ? `<path d="M-14 86Q0 112 14 86" stroke="${dk}" fill="none"/>` : "");
    } else if (sl === "bz" && k !== "ninguno" && BLAZER_EASE[k]) {
      const [e0, hm] = BLAZER_EASE[k];
      const e = pe(e0);
      const under = dress ? col("dr") : col("tp");
      r = `<path d="${sleeve(g, 270, 5 * mult, -1)}${sleeve(g, 270, 5 * mult, 1)}" fill="${c}" stroke="${ln}"/><path d="${torso(g, e, 92, hm)}" fill="${c}" stroke="${ln}"/>`;
      if (front)
        r +=
          k === "cruzado"
            ? `<path d="M-16 88L-10 ${hm}M16 88L10 ${hm}M-4 150L-14 ${hm - 6}" stroke="${dk}" fill="none"/><circle cx="-8" cy="180" r="3" fill="${dk}"/><circle cx="8" cy="180" r="3" fill="${dk}"/><circle cx="-8" cy="215" r="3" fill="${dk}"/><circle cx="8" cy="215" r="3" fill="${dk}"/>`
            : `<path d="M-16 88L0 176L16 88Z" fill="${under}" stroke="${ln}"/><path d="M-16 88L-3 182M16 88L3 182" stroke="${dk}" stroke-width="2" fill="none"/><circle cx="0" cy="206" r="3" fill="${dk}"/><path d="M-16 88L-3 150L-17 162L-25 120ZM16 88L3 150L17 162L25 120Z" fill="${shade(c, 0.14)}" stroke="${ln}"/><path d="M${-g.hi * 0.78} ${hm - 36}h${g.hi * 0.42}v9h${-g.hi * 0.42}zM${g.hi * 0.36} ${hm - 36}h${g.hi * 0.42}v9h${-g.hi * 0.42}z" fill="none" stroke="${dk}"/>`;
      else r += `<path d="M0 90L0 ${hm}" stroke="${dk}" fill="none"/>`;
    }
    return r;
  };

  if (dress) {
    s += item(o.dr.k) ? photo("dr", -g.sh - 30, 86, 2 * (g.sh + 30), 320) : vec("dr");
  } else {
    s += item(o.bt.k) ? photo("bt", -g.hi - 30, 200, 2 * (g.hi + 30), 295) : vec("bt");
    s += item(o.tp.k) ? photo("tp", -g.sh - 20, 86, 2 * (g.sh + 20), 170) : vec("tp");
  }
  s += item(o.bz.k) ? photo("bz", -g.sh - 34, 86, 2 * (g.sh + 34), 195) : vec("bz");
  return `<g transform="translate(150 0) scale(${sx} 1)">${s}</g>`;
}
