"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BASE_CATALOG, type CatalogItem } from "@/lib/data";
import { wear } from "@/lib/look";
import { useLliw } from "@/lib/store";

/** Un modelo del taller con sus telas: Valentina en perla, plomo, azul y plata es una sola card. */
type Model = { key: string; name: string; kind: string; variants: { item: CatalogItem; color: string }[] };

const KIND: Record<string, string> = { bz: "Blazer", bt: "Pantalón" };

function models(): Model[] {
  const out: Model[] = [];
  const byKey = new Map<string, Model>();
  for (const it of BASE_CATALOG) {
    if (it.cj && it.type !== "bz") continue; // el conjunto se muestra por su saco
    const [base, color = ""] = it.name.split(" · ");
    const key = it.cj ?? base;
    let m = byKey.get(key);
    if (!m) {
      m = { key, name: base, kind: it.cj ? "Conjunto" : it.name.startsWith("Chaleco") ? "Chaleco" : KIND[it.type], variants: [] };
      byKey.set(key, m);
      out.push(m);
    }
    m.variants.push({ item: it, color: it.cj ? "" : color });
  }
  return out;
}

/** El catálogo base no cambia: los modelos se arman una sola vez. */
const MODELS = models();

/** Prendas del taller: cada card es un modelo; sus muestras de tela cambian la foto. */
export function CatalogStrip() {
  const router = useRouter();
  const setOutfit = useLliw((s) => s.setOutfit);

  const pick = (it: CatalogItem) => {
    setOutfit((o) => wear(o, it, BASE_CATALOG));
    router.push("/probador");
  };

  return (
    <section aria-labelledby="taller" className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 sm:pt-32">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h2 id="taller" data-reveal="title" className="text-[clamp(2.1rem,4.4vw,3.4rem)]">
            Prendas del taller
          </h2>
          <p data-reveal className="mt-3 max-w-[52ch] text-mute">
            Blazers, pantalones y conjuntos que ya confeccionamos. Elige la tela y pruébatelo en tu foto.
          </p>
        </div>
        <Link
          href="/probador"
          data-reveal
          className="press inline-flex min-h-11 items-center font-medium text-wine underline-offset-4 hover:underline"
        >
          Ver todo en el probador
        </Link>
      </div>
      <ul data-reveal-items className="mt-10 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4">
        {MODELS.map((m) => (
          <ModelCard key={m.key} model={m} onTry={pick} />
        ))}
      </ul>
    </section>
  );
}

function ModelCard({ model, onTry }: { model: Model; onTry: (it: CatalogItem) => void }) {
  const [i, setI] = useState(0);
  const { item, color } = model.variants[i];

  return (
    <li className="group flex flex-col">
      {/* Foto sobre la hoja del muestrario; tocarla también prueba la prenda. */}
      <div
        onClick={() => onTry(item)}
        className="relative aspect-[4/5] cursor-pointer overflow-hidden rounded-[3px] bg-paper-deep"
      >
        <span className="ref-label absolute top-2.5 left-2.5 z-10">{model.kind}</span>
        <Image
          key={item.id}
          src={item.image}
          alt={item.name}
          width={300}
          height={375}
          className="h-full w-full object-contain p-5 transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.03] sm:p-7"
        />
      </div>
      <h3 className="mt-3 font-sans text-[0.98rem] leading-snug font-medium">{model.name}</h3>
      <p className={`min-h-5 text-sm text-mute first-letter:uppercase ${model.variants.length > 1 ? "" : "mb-3"}`}>
        {color || (model.kind === "Conjunto" ? "Saco y pantalón" : "")}
      </p>
      {/* Hilera de telas, solo si el modelo tiene más de una (si no, dejaba un hueco vacío sobre el botón). */}
      {model.variants.length > 1 && (
        <div role="group" aria-label={`Telas de ${model.name}`} className="mt-1 mb-2 -ml-1.5 flex min-h-9 flex-wrap">
          {model.variants.map((v, j) => (
            <button
              key={v.item.id}
              type="button"
              onClick={() => setI(j)}
              aria-pressed={i === j}
              aria-label={`Tela ${v.color}`}
              title={v.color}
              className="inline-flex size-9 items-center justify-center"
            >
              <span
                className={`weave size-6 rounded-[2px] border border-black/15 transition-transform duration-150 ${
                  i === j ? "ring-2 ring-ink ring-offset-2 ring-offset-paper" : "hover:-translate-y-0.5"
                }`}
                style={{ backgroundColor: v.item.color ?? "var(--fab-plomo)" }}
              />
            </button>
          ))}
        </div>
      )}
      {/* mt-auto: el botón va siempre al pie de la tarjeta, aunque el nombre ocupe dos líneas o las telas
          bajen a otra fila; así todos los botones de una fila quedan a la misma altura. */}
      <button
        type="button"
        onClick={() => onTry(item)}
        className="press mt-auto min-h-11 rounded-[3px] border border-ink px-3 text-sm font-medium text-ink group-hover:bg-ink group-hover:text-card"
      >
        Probármelo
      </button>
    </li>
  );
}
