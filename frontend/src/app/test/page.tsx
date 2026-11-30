import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { pageMeta } from "@/lib/site";
import { ColorTest } from "./ColorTest";

export const metadata: Metadata = pageMeta(
  "Test de colorimetría gratis",
  "Descubre tu estación y los colores que te favorecen en unos 3 minutos: una foto, tres preguntas y comparación de telas sobre tu rostro. Tu foto no sale de tu celular.",
  "/test",
);

export default function TestPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Test de colorimetría">
        Te tomas una foto, respondes tres preguntas y comparas colores sobre tu rostro. Al final ves tu estación y
        los colores que te favorecen. Toma unos 3 minutos, y también puedes hacerlo sin foto.
      </PageIntro>
      <ColorTest />
    </div>
  );
}
