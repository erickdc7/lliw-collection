import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { ColorTest } from "./ColorTest";

export const metadata: Metadata = { title: "Test de colorimetría" };

export default function TestPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Test de colorimetría">
        La colorimetría mide el subtono de tu piel (cálido, frío o neutro) y su profundidad para ubicarte en una de
        las cuatro estaciones: Primavera, Verano, Otoño o Invierno.
      </PageIntro>
      <ColorTest />
    </div>
  );
}
