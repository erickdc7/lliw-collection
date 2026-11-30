import type { Metadata } from "next";
import { Suspense } from "react";
import { PageIntro } from "@/components/ui";
import { pageMeta } from "@/lib/site";
import { Probador } from "./Probador";

export const metadata: Metadata = pageMeta(
  "Probador virtual",
  "Pruébate en tu foto los blazers y pantalones del taller o míralos en un maniquí 3D de tu silueta, arma tu look y cotízalo por WhatsApp.",
  "/probador",
);

export default function ProbadorPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Probador virtual">
        Pruébate las prendas del taller en tu foto o en un maniquí 3D de tu silueta, arma tu look y cotízalo por
        WhatsApp.
      </PageIntro>
      {/* Probador lee ?vista= de la dirección: se arma en el navegador. */}
      <Suspense fallback={<div className="h-[70vh] rounded-3xl bg-blush/50" aria-busy />}>
        <Probador />
      </Suspense>
    </div>
  );
}
