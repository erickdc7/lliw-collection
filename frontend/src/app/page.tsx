import { MapPin } from "lucide-react";
import { CatalogStrip } from "@/components/home/CatalogStrip";
import { Hero } from "@/components/home/Hero";
import { Journey } from "@/components/home/Journey";
import { ButtonLink } from "@/components/ui";
import { STORE } from "@/lib/data";

export default function Home() {
  return (
    <>
      <Hero />
      <Journey />
      <CatalogStrip />
      <section className="mx-auto max-w-6xl px-4 pt-24 sm:px-6">
        <div className="grid gap-6 rounded-3xl bg-blush px-6 py-10 sm:px-10 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <h2 className="text-[clamp(1.8rem,3.6vw,2.5rem)]">La talla final se toma en el taller</h2>
            <p className="mt-3 max-w-[58ch] text-mute">
              Lo que ves aquí es una referencia. Confirmamos tus medidas en la prueba de calce, y un segundo ajuste
              no tiene costo.
            </p>
            <p className="mt-4 inline-flex items-center gap-2 text-sm text-ink">
              <MapPin aria-hidden size={16} className="text-wine" /> {STORE.place}
            </p>
          </div>
          <ButtonLink href="/closet">Armar mi look</ButtonLink>
        </div>
      </section>
    </>
  );
}
