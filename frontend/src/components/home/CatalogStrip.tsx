"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { BASE_CATALOG } from "@/lib/data";
import { catalogKey } from "@/lib/look";
import { useLliw } from "@/lib/store";

/** Prendas confeccionadas por la tienda. Un toque las lleva al closet. */
export function CatalogStrip() {
  const router = useRouter();
  const setOutfit = useLliw((s) => s.setOutfit);
  const items = BASE_CATALOG.filter((c) => !c.cj || c.type === "bz");

  const pick = (id: string) => {
    const it = BASE_CATALOG.find((c) => c.id === id)!;
    setOutfit((o) => {
      const next = { ...o, mode: "sep" as const, [it.type]: { ...o[it.type], k: catalogKey(it.id) } };
      if (it.cj) {
        const pant = BASE_CATALOG.find((c) => c.cj === it.cj && c.type === "bt");
        if (pant) next.bt = { ...o.bt, k: catalogKey(pant.id) };
      }
      return next;
    });
    router.push("/closet");
  };

  return (
    <section className="pt-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="text-[clamp(1.9rem,4vw,2.8rem)]">Del taller</h2>
        <p className="mt-2 max-w-[56ch] text-mute">
          Prendas que ya confeccionamos. Elige una y la verás puesta en el closet virtual.
        </p>
      </div>
      <ul className="mx-auto mt-8 flex max-w-6xl snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:px-6 [scrollbar-width:thin]">
        {items.map((it) => (
          <li key={it.id} className="w-44 shrink-0 snap-start sm:w-52">
            <button
              type="button"
              onClick={() => pick(it.id)}
              className="group block w-full text-left"
              aria-label={`Ver ${it.name} en el closet`}
            >
              <div className="pinked aspect-[4/5] rounded-t-xl bg-card p-4 shadow-[0_10px_24px_-18px_#3a0a14] transition-transform duration-300 ease-out-expo group-hover:-translate-y-1">
                <Image
                  src={it.image}
                  alt=""
                  width={240}
                  height={300}
                  className="h-full w-full object-contain"
                />
              </div>
              <p className="mt-3 text-[0.92rem] leading-snug">{it.cj ? it.name.split(" · ")[0] : it.name}</p>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
