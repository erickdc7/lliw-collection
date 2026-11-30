"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { useGSAP } from "@gsap/react";
import { FLOW_DHEM, FLOW_DMAX, FLOW_MAIN, FLOW_SEGS } from "@/lib/logo-flow";
import { LOGO_H, LOGO_PARTS, LOGO_W, type LogoPartName } from "@/lib/logo-parts";
import { INTRO_KEY } from "@/lib/site";

if (typeof window !== "undefined") gsap.registerPlugin(DrawSVGPlugin, MotionPathPlugin, useGSAP);

const SRC = (n: LogoPartName) => `/brand/intro/${n}.webp`;

type Pt = [number, number];

/* Punta de la aguja en el logo HD (donde queda clavada al final). */
const TIP = { x: 1825, y: 1270 };

/** Tramos Bézier de la curva suave que pasa por los puntos (Catmull-Rom). */
function beziers(p: Pt[]) {
  const out: [Pt, Pt, Pt, Pt][] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [p0, p1, p2, p3] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    out.push([p1, c1, c2, p2]);
  }
  return out;
}

function smooth(p: Pt[]) {
  const f = (n: number) => +n.toFixed(1);
  return beziers(p).reduce(
    (d, [, c1, c2, p2]) => `${d} C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${p2[0]},${p2[1]}`,
    `M${p[0][0]},${p[0][1]}`,
  );
}

/** Fracción del largo de la curva en la que cae cada punto (para sincronizar la aguja con el dibujo). */
function fractions(p: Pt[]) {
  const acc = [0];
  for (const [a, b, c, d] of beziers(p)) {
    let len = 0;
    let prev = a;
    for (let k = 1; k <= 16; k++) {
      const t = k / 16;
      const u = 1 - t;
      const q: Pt = [
        u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
        u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
      ];
      len += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      prev = q;
    }
    acc.push(acc[acc.length - 1] + len);
  }
  const total = acc[acc.length - 1];
  return acc.map((l) => l / total);
}

/*
 * El recorrido de la punta de la aguja, en coordenadas del logo: entra desde arriba a la derecha hasta la
 * punta del hilo, cose la curva bajo «iw», sube por el vestido y la L, rodea el moño, baja por el rostro y
 * el cuello hasta el brazo (FLOW_MAIN, medido sobre los trazos del logo), salta sobre la l, la i y la w
 * entrando en cada una y se clava en su lugar.
 */
const ENTER: Pt[] = [[2700, -350], [2280, 330], [1930, 860], [1866, 1080]];
const MAIN: Pt[] = FLOW_MAIN.map(([x, y]) => [x, y]);
const LETTERS: Pt[] = [[560, 300], [850, 470], [850, 900], [965, 640], [1140, 620], [1140, 950], [1245, 720], [1520, 800], [1560, 1060], [1705, 820]];
const SETTLE: Pt[] = [[1905, 840], [1868, 1070], [TIP.x, TIP.y]];
const ROUTE = [...ENTER, ...MAIN, ...LETTERS, ...SETTLE];
const TRAIL_D = smooth(ROUTE);
const FR = fractions(ROUTE);
const I_MAIN = ENTER.length;
const I_LETTERS = I_MAIN + MAIN.length;
const I_SETTLE = I_LETTERS + LETTERS.length;

/* Hacia dónde apunta la aguja en el logo (grados, y hacia abajo): con ese giro menos, apunta adonde avanza. */
const NEEDLE_ANGLE = 107;

/*
 * Giro de la aguja: apunta hacia donde avanza y gira con el dibujo, como antes. Antes copiaba la dirección
 * exacta de la curva en cada instante, y el camino (medido sobre el esqueleto del logo, punto a punto) tiene
 * ondulaciones mínimas que la hacían vibrar. Ahora la dirección sale de un tramo corto (unos 70 px del logo
 * a cada lado) y se suaviza un poco más: conserva los giros de verdad y quita el temblor.
 */
function headingAlong(p: Pt[], n = 2048) {
  const pts: Pt[] = [p[0]];
  const acc = [0];
  for (const [a, b, c, d] of beziers(p)) {
    for (let k = 1; k <= 16; k++) {
      const t = k / 16;
      const u = 1 - t;
      const q: Pt = [
        u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
        u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
      ];
      const prev = pts[pts.length - 1];
      acc.push(acc[acc.length - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1]));
      pts.push(q);
    }
  }
  // Puntos a distancias iguales a lo largo del recorrido.
  const total = acc[acc.length - 1];
  const eq: Pt[] = [];
  for (let i = 0, j = 0; i <= n; i++) {
    const L = (total * i) / n;
    while (j < acc.length - 2 && acc[j + 1] < L) j++;
    const t = (L - acc[j]) / (acc[j + 1] - acc[j] || 1);
    eq.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t]);
  }
  // Dirección de avance en cada punto, sin saltos de 360° (así los giros del moño son continuos).
  const step = total / n;
  const W = Math.max(1, Math.round(70 / step));
  let ang = eq.map((_, i) => {
    const a = eq[Math.max(0, i - W)];
    const b = eq[Math.min(n, i + W)];
    return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  });
  for (let i = 1; i < ang.length; i++) {
    while (ang[i] - ang[i - 1] > 180) ang[i] -= 360;
    while (ang[i] - ang[i - 1] < -180) ang[i] += 360;
  }
  const K = Math.max(1, Math.round(50 / step));
  for (let pass = 0; pass < 2; pass++) {
    ang = ang.map((_, i) => {
      let s = 0;
      let c = 0;
      for (let k = -K; k <= K; k++) {
        const v = ang[i + k];
        if (v !== undefined) {
          s += v;
          c++;
        }
      }
      return s / c;
    });
  }
  return (f: number) => {
    const x = Math.min(n, Math.max(0, f * n));
    const i = Math.min(n - 1, Math.floor(x));
    return ang[i] + (ang[i + 1] - ang[i]) * (x - i) - NEEDLE_ANGLE;
  };
}
const NEEDLE_TURN = headingAlong(ROUTE);

/* El hilo pasa por el ojo de la aguja (su máscara cubre el 100 % del lazo). */
const LOOP_D = smooth([[1700, 1094], [1760, 1000], [1830, 900], [1900, 800], [1960, 740], [2030, 728], [2090, 765], [2104, 830], [2065, 890], [1980, 903], [1880, 904], [1800, 932], [1745, 1000]]);

/** Largo visible del hilo detrás de la aguja (en unidades del logo): el resto se va borrando. */
const TAIL_LEN = 620;

/*
 * Tiempo del dibujo: la tinta recorre los trazos a velocidad pareja, más rápida en la curva bajo «iw» y
 * más pausada en la mujer y la L (px del logo HD por segundo), con un paso suave entre las dos.
 */
const T_SEW = 0.65;
const V_CURVE = 1850;
const V_FIGURE = 1550;
const flowSpeed = (d: number) => {
  const t = Math.min(1, Math.max(0, (d - FLOW_DHEM + 260) / 520));
  return V_CURVE + (V_FIGURE - V_CURVE) * t * t * (3 - 2 * t);
};
const STEP = 10;
const FLOW_T = [0];
for (let d = STEP; d <= FLOW_DMAX + STEP; d += STEP) FLOW_T.push(FLOW_T[FLOW_T.length - 1] + STEP / flowSpeed(d - STEP / 2));
/** Segundo de la animación en que la tinta llega a la distancia d. */
const flowAt = (d: number) => {
  const x = d / STEP;
  const i = Math.min(Math.floor(x), FLOW_T.length - 2);
  return T_SEW + FLOW_T[i] + (FLOW_T[i + 1] - FLOW_T[i]) * (x - i);
};

function Part({ name, mask, className }: { name: LogoPartName; mask?: string; className?: string }) {
  const p = LOGO_PARTS[name];
  return (
    <image
      href={SRC(name)}
      x={p.x}
      y={p.y}
      width={p.w}
      height={p.h}
      mask={mask ? `url(#${mask})` : undefined}
      data-part={name}
      className={className}
    />
  );
}

/**
 * Animación de carga de la portada: «la aguja confecciona el logo». La aguja entra jalando el hilo,
 * cose la curva bajo «iw» y dibuja trazo a trazo la L y a la mujer (la tinta corre por cada trazo del logo
 * a la vez que la aguja), entra en la l, la i y la w, se clava en su sitio y el hilo se tensa; COLLECTION
 * aparece como una etiqueta tejida.
 * Al final el logo vuela a su lugar en el menú y la cartulina se levanta como una tela.
 *
 * Solo en la portada, una vez por visita, con «Saltar». Con «reducir movimiento» no aparece. El script
 * del <head> decide antes de pintar (html[data-intro="on"]), así la web no parpadea debajo.
 */
export function LogoIntro() {
  const root = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);

  useGSAP(
    (_context, contextSafe) => {
      // La línea de tiempo se arma después de cargar las piezas (asíncrono): contextSafe la deja dentro del
      // contexto de GSAP para que se limpie al desmontar, y `cancelled` evita armarla si ya se desmontó
      // (en desarrollo React monta dos veces y quedaban dos animaciones a la vez).
      const safe = contextSafe ?? (<T,>(fn: T) => fn);
      let cancelled = false;
      const html = document.documentElement;
      const el = root.current;
      if (!el || html.dataset.intro !== "on") return;
      const q = gsap.utils.selector(el);
      const logo = q("[data-logo]")[0] as HTMLElement;
      const trail = q("#intro-trail")[0] as unknown as SVGPathElement;
      const needle = q("[data-needle]")[0];
      const curtain = q("[data-curtain]")[0];
      let finished = false;

      const finish = () => {
        if (finished) return;
        finished = true;
        try {
          sessionStorage.setItem(INTRO_KEY, "1");
        } catch {}
        delete html.dataset.intro;
        delete html.dataset.introExit;
        window.dispatchEvent(new Event("lliw:intro-done"));
        setGone(true);
      };

      // Salida: el logo vuela al del menú y la cartulina sube como una tela. La portada entra a la vez.
      const exit = safe(() => {
        // Primero se suelta el bloqueo del scroll: si aparece la barra lateral, el menú se acomoda ahora
        // (bajo la cartulina) y el destino que se mide abajo ya es el definitivo.
        html.dataset.introExit = "";
        const target = document.querySelector<HTMLElement>('header a[aria-label="Lliw Collection, inicio"] img');
        const from = logo.getBoundingClientRect();
        const out = gsap.timeline({ onComplete: finish });
        window.dispatchEvent(new Event("lliw:intro-exit"));
        if (target) {
          const to = target.getBoundingClientRect();
          // Se escala desde la esquina superior izquierda: así la esquina viaja a la del logo del menú y el
          // tamaño final es el suyo, en escritorio (logo al centro) y en celular (logo a la izquierda).
          gsap.set(logo, { transformOrigin: "0 0" });
          out.to(
            logo,
            { x: to.left - from.left, y: to.top - from.top, scale: to.width / from.width, duration: 0.85, ease: "power3.inOut" },
            0,
          );
        } else out.to(logo, { autoAlpha: 0, duration: 0.4 }, 0);
        out.to(curtain, { yPercent: -112, duration: 0.85, ease: "power3.inOut" }, 0.05);
        out.to(q("[data-skip]"), { autoAlpha: 0, duration: 0.2 }, 0);
        return out;
      });

      // Las piezas tienen que estar cargadas antes de coser; si la red tarda, se salta la animación.
      const urls = (Object.keys(LOGO_PARTS) as LogoPartName[]).map(SRC);
      const ready = Promise.all(
        urls.map((u) => {
          const im = new Image();
          im.src = u;
          return im.decode().catch(() => undefined);
        }),
      );
      const timeout = new Promise<"slow">((r) => setTimeout(() => r("slow"), 2200));
      let main: gsap.core.Timeline | null = null;

      const skip = safe(() => {
        main?.kill();
        gsap.set(q("[data-part]"), { clearProps: "transform,opacity,visibility" });
        gsap.set(needle, { x: 0, y: 0, rotation: 0, autoAlpha: 1 });
        gsap.set(q("[data-loop], [data-flow]"), { drawSVG: "0% 100%", visibility: "visible" });
        gsap.set(q("[data-wipe]"), { attr: { y: -200 } });
        gsap.set(q("[data-rule]"), { attr: { width: LOGO_W, x: 0 } });
        gsap.set(trail, { autoAlpha: 0 });
        el.dataset.loaded = "true";
        exit();
      });
      const skipBtn = q("[data-skip]")[0] as HTMLButtonElement;
      skipBtn.addEventListener("click", skip);

      const start = safe((r: unknown) => {
        if (finished || cancelled) return;
        if (r === "slow") {
          gsap.to(el, { autoAlpha: 0, duration: 0.3, onComplete: finish });
          return;
        }
        // Fracciones del recorrido: inicio y fin del dibujo, la l, la i y la w (donde la aguja entra) y el final.
        const fMain = FR[I_MAIN];
        const fMainEnd = FR[I_LETTERS - 1];
        const fSettle = FR[I_SETTLE];
        const dips = { l: FR[I_LETTERS + 2], i: FR[I_LETTERS + 5], w: FR[I_LETTERS + 8] };

        // La punta sigue el recorrido (y es el eje de giro); la aguja apunta hacia donde avanza (NEEDLE_TURN).
        const along = (start: number, end: number) => ({
          path: trail,
          align: trail,
          alignOrigin: [0.0046, 0.9939],
          start,
          end,
        });
        // Con un poco de inercia (como un objeto real, no gira de golpe): sigue su dirección con un retraso
        // de ~0,06 s, que redondea las vueltas cerradas al entrar y salir de la l, la i y la w.
        let rot = NEEDLE_TURN(0);
        let last = 0;
        const turn = (f: number) => {
          const now = performance.now();
          const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
          last = now;
          rot += (NEEDLE_TURN(f) - rot) * (1 - Math.exp(-dt / 0.06));
          gsap.set(needle, { rotation: rot });
        };
        const ride = (start: number, end: number, duration: number, ease = "power1.inOut") => {
          const tw: gsap.core.Tween = gsap.to(needle, {
            motionPath: along(start, end),
            duration,
            ease,
            onUpdate: () => turn(start + (end - start) * tw.ratio),
          });
          return tw;
        };
        // El hilo es una cola corta detrás de la aguja: lo ya cosido se va borrando y queda el dibujo.
        const tail = TAIL_LEN / trail.getTotalLength();
        const thr = { head: 0, tail };
        const paint = () =>
          gsap.set(trail, { drawSVG: `${Math.max(0, thr.head - thr.tail) * 100}% ${thr.head * 100}%` });
        const thread = (to: number, duration: number, ease = "power1.inOut") =>
          gsap.to(thr, { head: to, duration, ease, onUpdate: paint });
        // La aguja parte fuera de la pantalla (arriba a la derecha), ya orientada.
        gsap.set(needle, { motionPath: along(0, 0), rotation: NEEDLE_TURN(0) });
        paint();

        const tl = gsap.timeline({ defaults: { ease: "power2.out" } });
        main = tl;
        tl.set([trail, needle], { autoAlpha: 1 }, 0.1)
          // 1. Entra la aguja jalando el hilo hasta la punta del hilo, junto a donde se clavará.
          .add(ride(0, fMain, T_SEW - 0.1, "power2.in"), 0.1)
          .add(thread(fMain, T_SEW - 0.1, "power2.in"), 0.1);

        // 2 y 3. Cose la curva bajo «iw» y dibuja, trazo a trazo, la L y a la mujer: la aguja va por el
        // trazo principal (sube por el vestido y la L, rodea el moño, baja por el rostro y el cuello) y la
        // tinta corre a la vez por cada trazo que sale de él, a la misma velocidad. Nada aparece de golpe.
        const KEY = 6;
        for (let k = 0; k < MAIN.length - 1; k += KEY) {
          const j = Math.min(k + KEY, MAIN.length - 1);
          const t0 = flowAt(FLOW_MAIN[k][2]);
          const dur = flowAt(FLOW_MAIN[j][2]) - t0;
          tl.add(ride(FR[I_MAIN + k], FR[I_MAIN + j], dur, "none"), t0).add(thread(FR[I_MAIN + j], dur, "none"), t0);
        }
        q("[data-flow]").forEach((seg) => {
          const [, d0, d1] = FLOW_SEGS[Number(seg.getAttribute("data-flow"))];
          const t0 = flowAt(d0);
          // Oculto hasta su turno: un trazo de largo 0 con punta redonda igual pinta un círculo.
          tl.set(seg, { visibility: "visible" }, t0).fromTo(
            seg,
            { drawSVG: "0% 0%" },
            { drawSVG: "0% 100%", duration: Math.max(0.02, flowAt(d1) - t0), ease: "none", immediateRender: false },
            t0,
          );
        });

        // 4. Salta sobre la l, la i y la w; cada letra aparece cuando la aguja entra en ella.
        const T_LET = flowAt(FLOW_DMAX);
        const o = T_LET - 2.1; // el resto conserva su ritmo, corrido a cuando termina el dibujo
        tl.add(ride(fMainEnd, fSettle, 0.9, "none"), T_LET).add(thread(fSettle, 0.9, "none"), T_LET);
        const at = (fr: number) => T_LET + (0.9 * (fr - fMainEnd)) / (fSettle - fMainEnd);
        tl.fromTo("#mask-l rect", { attr: { y: LOGO_H } }, { attr: { y: -200 }, duration: 0.4 }, at(dips.l) - 0.12)
          .fromTo("#mask-i rect", { attr: { y: LOGO_H } }, { attr: { y: -200 }, duration: 0.4 }, at(dips.i) - 0.12)
          .fromTo("#mask-w rect", { attr: { y: LOGO_H } }, { attr: { y: -200 }, duration: 0.45 }, at(dips.w) - 0.12)
          // 5. Se clava en su sitio: recta, como en el logo (la vuelta entera más cercana, sin girar de más).
          .add(ride(fSettle, 1, 0.35, "power2.out"), 3.0 + o)
          .add(thread(1, 0.35, "power2.out"), 3.0 + o)
          .to(needle, { rotation: 360 * Math.round(NEEDLE_TURN(1) / 360), duration: 0.3, ease: "power2.out" }, 3.3 + o)
          // El punto de la i cae como la cabeza de un alfiler.
          .fromTo('[data-part="punto"]', { y: -260, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.55, ease: "bounce.out" }, 3.05 + o)
          // El hilo pasa por el ojo y se tensa.
          .fromTo("#mask-loop path", { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 0.45, ease: "power2.inOut" }, 3.3 + o)
          // El último tramo de hilo se jala hacia el ojo de la aguja hasta desaparecer (sin dejar un punto).
          .to(thr, { tail: 0, duration: 0.45, ease: "power2.in", onUpdate: paint }, 3.3 + o)
          .set(trail, { autoAlpha: 0 }, 3.75 + o)
          .to("[data-art]", { scale: 1.014, duration: 0.14, ease: "power2.out", svgOrigin: `${LOGO_W / 2} ${LOGO_H / 2}` }, 3.62 + o)
          .to("[data-art]", { scale: 1, duration: 0.45, ease: "power3.out", svgOrigin: `${LOGO_W / 2} ${LOGO_H / 2}` }, 3.76 + o)
          // 6. COLLECTION: las letras llegan desde afuera y se juntan, como una etiqueta tejida.
          .fromTo(
            '[data-part^="c"]',
            {
              autoAlpha: 0,
              y: 46,
              x: (i: number) => (i - 4.5) * 46,
            },
            { autoAlpha: 1, y: 0, x: 0, duration: 0.7, ease: "power3.out", stagger: { each: 0.045, from: "center" } },
            3.35 + o,
          )
          .fromTo("[data-rule]", { attr: { width: 0, x: LOGO_W / 2 } }, { attr: { width: LOGO_W, x: 0 }, duration: 0.7, ease: "power2.inOut" }, 3.6 + o)
          .add(() => {
            exit();
          }, 4.35 + o);
        // Todo armado y oculto: recién ahora se muestra el lienzo (sin parpadeo de piezas sueltas).
        el.dataset.loaded = "true";
      });
      void Promise.race([ready, timeout]).then(start);

      return () => {
        cancelled = true;
        skipBtn.removeEventListener("click", skip);
      };
    },
    { scope: root },
  );

  if (gone) return null;

  const mask = (id: string, child: React.ReactNode) => (
    <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={LOGO_W} height={LOGO_H}>
      {child}
    </mask>
  );
  const wipe = (id: string) =>
    mask(id, <rect data-wipe x="0" y={LOGO_H} width={LOGO_W} height={LOGO_H + 400} fill="white" />);
  const flowPaths = (layer: 0 | 1) =>
    FLOW_SEGS.map(([l, , , width, d], i) =>
      l === layer ? (
        <path
          key={i}
          data-flow={i}
          d={d}
          fill="none"
          stroke="white"
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
          visibility="hidden"
        />
      ) : null,
    );

  return (
    <div
      id="intro"
      ref={root}
      // Oculta por defecto aquí mismo: si el CSS no cargara, nunca tapa la web. El CSS la muestra
      // (con !important) solo cuando el <head> activó la animación.
      style={{ display: "none" }}
      className="fixed inset-0 z-[100] items-center justify-center overflow-hidden"
    >
      {/* La cartulina; su canto de abajo es de tijera picadora, como una tela que se levanta. */}
      <div data-curtain aria-hidden="true" className="absolute inset-0 bg-paper">
        <span
          aria-hidden
          className="absolute inset-x-0 top-full h-[7px]"
          style={{ background: "conic-gradient(from -45deg at bottom, var(--paper) 90deg, #0000 0) 50% 0 / 14px 100% repeat-x" }}
        />
      </div>

      {/* Ancho limitado también por el alto (celular echado): el logo entero cabe con aire arriba y abajo. */}
      <div data-logo aria-hidden="true" className="relative w-[min(78vw,540px,86svh)]">
        <svg viewBox={`0 0 ${LOGO_W} ${LOGO_H}`} className="block h-auto w-full overflow-visible">
          <defs>
            {/* Trazo a trazo: cada tramo sigue el centro de un trazo del logo con su grosor (logo-flow.ts). */}
            {mask("mask-linea", flowPaths(0))}
            {mask("mask-dress", flowPaths(1))}
            {mask("mask-loop", <path data-loop d={LOOP_D} fill="none" stroke="white" strokeWidth={100} strokeLinecap="round" strokeLinejoin="round" />)}
            {wipe("mask-l")}
            {wipe("mask-i")}
            {wipe("mask-w")}
            {mask("mask-rule", <rect data-rule x={LOGO_W / 2} y="0" width="0" height={LOGO_H} fill="white" />)}
          </defs>

          <g data-art>
            <Part name="vestido" mask="mask-dress" />
            <Part name="linea" mask="mask-linea" />
            <Part name="l" mask="mask-l" />
            <Part name="i" mask="mask-i" />
            <Part name="w" mask="mask-w" />
            <Part name="punto" />
            <Part name="hilo" mask="mask-loop" />
            <Part name="regla" mask="mask-rule" />
            {(["c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"] as const).map((c) => (
              <Part key={c} name={c} />
            ))}
            {/* El hilo que la aguja va jalando (se jala del todo al final). */}
            <path
              id="intro-trail"
              d={TRAIL_D}
              fill="none"
              stroke="var(--wine)"
              strokeWidth={7}
              strokeLinecap="round"
              style={{ opacity: 0 }}
            />
            <g data-needle style={{ opacity: 0 }}>
              <Part name="aguja" />
            </g>
          </g>
        </svg>
      </div>

      <button
        type="button"
        data-skip
        aria-label="Saltar la animación del logo"
        className="press absolute right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] min-h-11 rounded-[3px] px-4 text-sm font-medium text-mute hover:bg-blush hover:text-ink sm:right-6 sm:bottom-6"
      >
        Saltar
      </button>
    </div>
  );
}
