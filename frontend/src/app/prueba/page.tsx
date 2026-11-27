import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { TryOnModes } from "./TryOnModes";

export const metadata: Metadata = { title: "Prueba virtual" };

export default function PruebaPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Prueba virtual">
        Gira el maniquí con tus medidas para ver tu look de frente, de perfil y de espalda, o súbete una foto y
        pruébate las prendas del taller encima.
      </PageIntro>
      <TryOnModes />
    </div>
  );
}
