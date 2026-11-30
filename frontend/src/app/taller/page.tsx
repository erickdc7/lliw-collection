import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/ui";
import { StaffUpload } from "@/components/StaffUpload";

// Página interna del personal: no aparece en el menú ni en buscadores.
export const metadata: Metadata = { title: "Taller", robots: { index: false, follow: false } };

export default function TallerPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-10 sm:px-6 sm:pt-14">
      <PageIntro title="Taller">
        Herramientas internas del personal de Lliw. Las prendas que subas aquí aparecen en el{" "}
        <Link href="/probador" className="text-wine underline">
          Probador virtual
        </Link>{" "}
        de este navegador.
      </PageIntro>
      <StaffUpload />
    </div>
  );
}
