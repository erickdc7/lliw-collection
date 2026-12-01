"use client";

import dynamic from "next/dynamic";

/*
 * La cartulina de la animación del logo (portada, primera vez de la visita). Esta parte es mínima y va en
 * la página desde el primer momento: el script del <head> la muestra (html[data-intro="on"]) antes de
 * pintar, así la web no parpadea debajo. Lo pesado (GSAP con sus complementos, el trazo del logo y la
 * aguja) está en LogoIntroStage.tsx y se descarga solo si la animación se va a ver: en las demás páginas
 * y en las visitas siguientes no se baja.
 */
const Stage = dynamic(
  () =>
    document.documentElement.dataset.intro === "on"
      ? import("./LogoIntroStage")
      : Promise.resolve({ default: () => null }),
  { ssr: false },
);

export function LogoIntro() {
  return (
    <div
      id="intro"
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
      <Stage />
    </div>
  );
}
