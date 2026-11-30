import type { Metadata } from "next";
import { MissingTape } from "@/components/MissingTape";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = {
  title: "Página no encontrada",
  description: "Esta página no existe en Lliw Collection. Vuelve al inicio o haz el test de color gratis.",
};

/** La 404: la cinta del taller marca la página que no está (ver MissingTape) y te devuelve al recorrido. */
export default function NotFound() {
  return (
    <section className="@container mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-16">
      <MissingTape />
      <div className="mt-10 sm:mt-14">
        {/* El dicho del sastre: «mide dos veces, corta una». */}
        <h1 className="text-[clamp(2rem,6vw,4.4rem)] leading-[1.05] text-balance text-ink">
          Medimos dos veces…
          <br />y esta página no aparece.
        </h1>
        <p className="mt-4 max-w-[52ch] text-[1.05rem] text-mute sm:mt-5">
          Error 404: el enlace puede estar mal escrito o la página ya no existe. Te llevamos de vuelta al taller.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <ButtonLink href="/">Volver al inicio</ButtonLink>
          <ButtonLink href="/test" variant="line">
            Hacer el test de color
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
