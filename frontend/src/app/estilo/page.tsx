import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { pageMeta } from "@/lib/site";
import { StyleGuide } from "./StyleGuide";

export const metadata: Metadata = pageMeta(
  "Estilo y cortes según tu silueta",
  "Elige tu silueta y mira qué blazer y qué pantalón favorecen tus proporciones, en un maniquí 3D, con prendas del taller que te quedan bien.",
  "/estilo",
);

export default function EstiloPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Estilo y cortes">
        Elige tu silueta y te mostramos qué blazer y qué pantalón favorecen tus proporciones, cómo se ven en un
        maniquí 3D y qué prendas del taller te quedan bien.
      </PageIntro>
      <StyleGuide />
    </div>
  );
}
