import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { StyleGuide } from "./StyleGuide";

export const metadata: Metadata = { title: "Estilo y cortes" };

export default function EstiloPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Estilo y cortes">
        Elige tu silueta y tu estatura. Verás cómo quedaría el look recomendado sobre una figura con tus
        proporciones.
      </PageIntro>
      <StyleGuide />
    </div>
  );
}
