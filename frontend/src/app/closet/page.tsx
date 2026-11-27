import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { Closet } from "./Closet";

export const metadata: Metadata = { title: "Closet virtual" };

export default function ClosetPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Closet virtual">
        Combina prendas del taller o diséñalas a medida: cambia el corte de cada prenda, no solo el color. Con tu
        test de color verás tu propia paleta.
      </PageIntro>
      <Closet />
    </div>
  );
}
