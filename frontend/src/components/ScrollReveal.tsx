"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { gsap } from "@/lib/motion";

/**
 * Aparición de cada sección cuando llega a la pantalla, con GSAP y UNA sola vez: lo que ya apareció no se
 * vuelve a animar al subir y bajar. Se marca en el HTML:
 *
 *   data-reveal            texto, botón o bloque: sube 18 px y se aclara.
 *   data-reveal="title"    título: sube y se descubre de arriba abajo, como una etiqueta que se destapa.
 *   data-reveal="unroll"   tela o panel de color: se desenrolla de arriba abajo, como un corte de tela.
 *   data-reveal-items      lista o grilla: cada hijo aparece un instante después del anterior.
 *
 * Lo que entra a la pantalla a la vez aparece en orden de lectura (escalonado). El disparo es un
 * IntersectionObserver (ve dónde está cada cosa aunque la página cambie de alto al cargar fotos o el
 * maniquí) y la animación es de GSAP. Sin JavaScript, con «reducir movimiento» o si esto no llega a
 * correr (respaldo en el <head>), todo se ve quieto y completo.
 */

type Variant = "up" | "title" | "unroll";

const START: Record<Variant, gsap.TweenVars> = {
  up: { y: 18 },
  title: { y: 22, clipPath: "inset(0% 0% 100% 0%)" },
  unroll: { opacity: 1, clipPath: "inset(0% 0% 100% 0%)" },
};
const END: Record<Variant, gsap.TweenVars> = {
  up: { y: 0, opacity: 1, duration: 0.8, ease: "power3.out" },
  title: { y: 0, opacity: 1, clipPath: "inset(0% 0% -20% 0%)", duration: 1, ease: "expo.out" },
  unroll: { clipPath: "inset(0% 0% 0% 0%)", duration: 1.1, ease: "power3.inOut" },
};
const STAGGER = 0.08;
const SELECTOR = "[data-reveal], [data-reveal-items] > *";

/** React ya tomó este nodo (hidratado): recién entonces se le puede poner estilo sin que React avise. */
const hydrated = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));

const variantOf = (el: HTMLElement): Variant => {
  const v = el.dataset.reveal ?? el.parentElement?.dataset.revealItems ?? "";
  return v === "title" || v === "unroll" ? v : "up";
};

export function ScrollReveal() {
  const pathname = usePathname();

  useEffect(() => {
    const html = document.documentElement;
    html.dataset.revealReady = "1";
    if (html.classList.contains("reveal-off") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Terminada su entrada, queda como si nunca se hubiera animado (sin transform ni recorte).
    const settle = (el: HTMLElement) => {
      el.dataset.revealed = "";
      gsap.set(el, { clearProps: "transform,opacity,clipPath" });
    };

    const io = new IntersectionObserver(
      (entries) => {
        const hits = entries
          .filter((e) => e.isIntersecting)
          .map((e) => e.target as HTMLElement)
          .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
        hits.forEach((el, i) => {
          io.unobserve(el);
          const v = variantOf(el);
          // Un panel más alto que media pantalla se desenrolla rápido: a 1,1 s, al bajar rápido se llegaba a
          // su parte de abajo mientras seguía oculta y se veía un hueco vacío.
          const tall = v === "unroll" && el.offsetHeight > window.innerHeight * 0.5;
          gsap.to(el, {
            ...END[v],
            ...(tall && { duration: 0.45, ease: "power2.out" }),
            delay: Math.min(i, 6) * STAGGER,
            onComplete: () => settle(el),
          });
        });
      },
      { rootMargin: "0px 0px -8% 0px" },
    );

    // Registro de lo que ya espera su turno (fuera del DOM: así nada cambia antes de que React hidrate).
    const seen = new WeakSet<HTMLElement>();
    let retry = 0;
    let tries = 0;
    const scan = () => {
      let pending = false;
      document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
        // Solo bloques de la página (no piezas de SVG ni la animación del logo).
        if (!(el instanceof HTMLElement) || el.closest("#intro")) return;
        if (seen.has(el) || "revealed" in el.dataset) return;
        // Lo que React aún no hidrata se deja quieto (el CSS ya lo oculta) y se vuelve a mirar en un rato.
        if (!hydrated(el)) {
          pending = true;
          return;
        }
        seen.add(el);
        // Algo fijo en pantalla (p. ej. un botón flotante) no «llega» al hacer scroll: se muestra tal cual.
        if (getComputedStyle(el).position === "fixed") return settle(el);
        gsap.set(el, START[variantOf(el)]);
        io.observe(el);
      });
      clearTimeout(retry);
      if (pending && tries++ < 80) retry = window.setTimeout(scan, 100);
    };

    // Lo que se agrega después (resultado del test, tarjetas que cargan) también aparece al llegar.
    let frame = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    });

    const start = () => {
      scan();
      mo.observe(document.body, { childList: true, subtree: true });
    };
    // En la portada, con la animación del logo, las secciones esperan a que se levante la cartulina.
    const waiting = html.dataset.intro === "on";
    if (waiting) window.addEventListener("lliw:intro-exit", start, { once: true });
    else start();

    // Lo que quedó esperando y sigue en la página tras cambiar de ruta (p. ej. el pie) se registra de nuevo
    // en la siguiente pasada, que tiene su propio registro.
    return () => {
      window.removeEventListener("lliw:intro-exit", start);
      cancelAnimationFrame(frame);
      clearTimeout(retry);
      mo.disconnect();
      io.disconnect();
    };
  }, [pathname]);

  return null;
}
