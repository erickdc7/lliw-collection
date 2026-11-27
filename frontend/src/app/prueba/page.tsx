import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { Fitting } from "./Fitting";

export const metadata: Metadata = { title: "Prueba virtual" };

export default function PruebaPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Prueba virtual">
        Ingresa tus medidas y gira la figura para ver tu look de frente, de perfil y de espalda.
      </PageIntro>
      <Fitting />
    </div>
  );
}
