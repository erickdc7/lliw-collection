"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { Check, Shuffle } from "lucide-react";
import { Select } from "@/components/Select";
import { Label, Panel } from "@/components/ui";
import { DESIGNS, SLOT_LABEL, type CatalogItem, type Slot } from "@/lib/data";
import { activeSlots, catalogKey, findItem, fullCatalog } from "@/lib/look";
import { rankCatalog } from "@/lib/recommend";
import { useLliw, usePalette, type Outfit } from "@/lib/store";

type Tab = "taller" | "medida";
type Filter = "todo" | "bz" | "bt" | "cj";
/**
 * Una tarjeta del taller: una prenda suelta, o un conjunto (saco + pantalón) como una sola. Como en las
 * tarjetas del inicio, el modelo va de título y la tela debajo, con su muestra («Blazer sastre Valentina» y
 * «Azul presidencial»), en vez de «Blazer sastre Valentina · azul presidencial» de corrido.
 */
type Look = {
  id: string;
  name: string;
  /** La tela («Negro») o, en un conjunto, «Saco y pantalón». */
  detail: string;
  /** Color de la muestra de tela; sin él (prendas subidas por el taller sin color) no se dibuja. */
  swatch?: string;
  thumb: string;
  garments: CatalogItem[];
  palette: boolean;
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const FILTERS: [Filter, string][] = [
  ["todo", "Todo"],
  ["bz", "Blazers"],
  ["bt", "Pantalones"],
  ["cj", "Conjuntos"],
];

function buildLooks(catalog: CatalogItem[], paletteIds: Set<string>): Look[] {
  const looks: Look[] = [];
  const seen = new Set<string>();
  for (const it of catalog) {
    if (it.cj) {
      if (seen.has(it.cj)) continue;
      seen.add(it.cj);
      const parts = catalog.filter((c) => c.cj === it.cj).sort((a) => (a.type === "bz" ? -1 : 1));
      const saco = parts[0];
      looks.push({
        id: `cj-${it.cj}`,
        name: saco.name.split(" · ")[0],
        detail: "Saco y pantalón",
        swatch: saco.color,
        thumb: saco.image,
        garments: parts,
        palette: paletteIds.has(saco.id),
      });
    } else {
      const [name, color = ""] = it.name.split(" · ");
      looks.push({
        id: it.id,
        name,
        detail: capital(color),
        swatch: it.color,
        thumb: it.image,
        garments: [it],
        palette: paletteIds.has(it.id),
      });
    }
  }
  return looks;
}

const isOn = (o: Outfit, l: Look) => l.garments.every((g) => o[g.type].k === catalogKey(g.id));

/**
 * Elegir prendas: del taller (con foto real: se ven en tu foto y en 3D) o diseño a medida (corte y color
 * de tu paleta: solo en 3D). Tocar una prenda del taller la pone; tocarla otra vez la quita.
 */
export function GarmentPicker({ onPicked, initialTab = "taller" }: { onPicked?: () => void; initialTab?: Tab }) {
  const { outfit, setOutfit, season, customItems } = useLliw();
  const palette = usePalette();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [filter, setFilter] = useState<Filter>("todo");
  const catalog = useMemo(() => fullCatalog(customItems), [customItems]);

  // «Va con tu paleta»: prendas cuyo color está en la paleta de la clienta (si hizo el test).
  const looks = useMemo(() => {
    const ids = new Set(
      rankCatalog(catalog, season, null)
        .filter((r) => r.reasons.some((x) => x.startsWith("color de tu paleta")))
        .map((r) => r.item.id),
    );
    return buildLooks(catalog, ids);
  }, [catalog, season]);
  const shown = looks.filter((l) =>
    filter === "todo" ? true : filter === "cj" ? l.garments.length > 1 : l.garments.length === 1 && l.garments[0].type === filter,
  );

  const toggle = (l: Look) => {
    const on = isOn(outfit, l);
    setOutfit((o) => {
      const next: Outfit = { ...o };
      for (const g of l.garments) next[g.type] = { ...o[g.type], k: on ? "ninguno" : catalogKey(g.id) };
      if (!on && l.garments.some((g) => g.type === "bt")) next.mode = "sep";
      return next;
    });
    if (!on) onPicked?.();
  };

  const surprise = () => {
    const pool = looks.filter((l) => !isOn(outfit, l));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    setOutfit((o) => {
      const next: Outfit = { ...o, mode: "sep" };
      for (const g of pick.garments) next[g.type] = { ...o[g.type], k: catalogKey(g.id) };
      // Una prenda suelta se completa con otra del tipo que falta, para armar un look entero.
      const missing: Slot | null = pick.garments.length === 1 ? (pick.garments[0].type === "bz" ? "bt" : "bz") : null;
      if (missing) {
        const options = catalog.filter((c) => c.type === missing && !c.cj);
        const other = options[Math.floor(Math.random() * options.length)];
        if (other) next[missing] = { ...o[missing], k: catalogKey(other.id) };
      }
      return next;
    });
    onPicked?.();
  };

  const setSlot = (slot: Slot, patch: Partial<Outfit[Slot]>) =>
    setOutfit((o) => ({ ...o, [slot]: { ...o[slot], ...patch } }));

  return (
    <Panel>
      <h2 className="text-xl">Elige tus prendas</h2>
      {/* Pestañas con subrayado (distintas de las del visor, que son de otro nivel). */}
      <div role="tablist" aria-label="Tipo de prenda" className="mt-3 grid grid-cols-2 border-b border-line">
        {(
          [
            ["taller", "Del taller"],
            ["medida", "Diseño a medida"],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-1 py-2.5 text-[0.95rem] transition-colors sm:px-3 ${
              tab === t ? "border-wine font-medium text-wine-deep" : "border-transparent text-mute hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "taller" ? (
        <div className="mt-4">
          <p className="text-sm text-mute">
            Prendas confeccionadas por el taller. Toca una para ponértela y otra vez para quitarla.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar prendas">
            {FILTERS.map(([f, l]) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`press min-h-11 rounded-[3px] border px-4 py-2 text-sm ${
                  filter === f ? "border-wine bg-wine text-on-wine" : "border-line hover:border-wine/50"
                }`}
              >
                {l}
              </button>
            ))}
            <button
              type="button"
              onClick={surprise}
              className="press ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-[3px] px-3 py-2 text-sm font-medium text-wine hover:bg-blush"
            >
              <Shuffle aria-hidden size={15} /> Sugerirme un look
            </button>
          </div>
          <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4">
            {shown.map((l) => {
              const on = isOn(outfit, l);
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(l)}
                    className="press group flex h-full w-full flex-col text-left"
                  >
                    {/* La foto sobre la hoja del muestrario, como en el inicio. Puesta: borde vino alrededor. */}
                    <span
                      className={`relative block aspect-[4/5] w-full overflow-hidden rounded-[3px] bg-paper-deep ring-offset-2 ring-offset-card transition-shadow duration-150 ${
                        on ? "ring-2 ring-wine" : "group-hover:ring-1 group-hover:ring-line-strong"
                      }`}
                    >
                      {/* «Va con tu paleta» a la izquierda y «Puesta» a la derecha, en una fila. En el celular
                          «Puesta» queda solo con el check (el borde vino ya dice que está puesta): con la palabra,
                          las dos etiquetas se apilaban y tapaban los hombros de la prenda. */}
                      {(l.palette || on) && (
                        <span className="absolute inset-x-2 top-2 z-10 flex flex-wrap items-start gap-1">
                          {l.palette && (
                            <span className="rounded-[1px] bg-card px-1.5 py-[0.3rem] text-[0.7rem] leading-[1.3] whitespace-nowrap text-ink shadow-[0_1px_2px_rgb(28_26_24/0.18)] sm:px-2 sm:text-[0.75rem]">
                              Va con tu paleta
                            </span>
                          )}
                          {on && (
                            <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-[1px] bg-wine p-[0.3rem] text-[0.75rem] leading-[1.3] text-on-wine sm:px-2">
                              <Check aria-hidden size={13} />
                              <span className="hidden sm:inline">Puesta</span>
                            </span>
                          )}
                        </span>
                      )}
                      <Image
                        src={l.thumb}
                        alt=""
                        width={300}
                        height={375}
                        unoptimized={l.thumb.startsWith("data:")}
                        className="h-full w-full object-contain p-4 pt-8 transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.03] sm:p-5 sm:pt-9"
                      />
                    </span>
                    <span className="mt-2.5 text-[0.95rem] leading-snug font-medium">{l.name}</span>
                    {l.detail && (
                      <span className="mt-1 flex items-center gap-1.5 text-sm text-mute">
                        {l.swatch && (
                          <span
                            aria-hidden
                            className="weave size-3.5 shrink-0 rounded-[2px] border border-black/15"
                            style={{ backgroundColor: l.swatch }}
                          />
                        )}
                        {l.detail}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <p className="text-sm text-mute">
            Elige el corte y un color de tu paleta: lo confeccionamos con tus medidas. Los diseños a medida se ven en
            el maniquí 3D (no en tu foto, porque aún no existen como prenda).
          </p>
          <div>
            <Label htmlFor="mode">Estilo</Label>
            <Select
              id="mode"
              value={outfit.mode}
              options={[
                { value: "sep", label: "Blazer, blusa y pantalón o falda" },
                { value: "dress", label: "Vestido con saco" },
              ]}
              onChange={(v) => setOutfit((o) => ({ ...o, mode: v as Outfit["mode"] }))}
            />
          </div>
          {activeSlots(outfit).map((slot) => {
            const k = outfit[slot].k;
            const shopItem = findItem(k, catalog);
            const isDesign = !shopItem && k !== "ninguno";
            return (
              <div key={slot}>
                <Label htmlFor={`s_${slot}`}>{SLOT_LABEL[slot]}</Label>
                <Select
                  id={`s_${slot}`}
                  value={shopItem ? "" : k}
                  options={[
                    // Una prenda del taller puesta en este lugar se muestra, pero no se elige desde aquí.
                    ...(shopItem ? [{ value: "", label: `Del taller: ${shopItem.name}`, disabled: true }] : []),
                    ...(slot !== "bz" ? [{ value: "ninguno", label: "Ninguna" }] : []),
                    ...Object.entries(DESIGNS[slot]).map(([key, d]) => ({ value: key, label: d.name })),
                  ]}
                  onChange={(v) => setSlot(slot, { k: v })}
                />
                {isDesign && (
                  <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label={`Color de ${SLOT_LABEL[slot]}`}>
                    {palette.map((c, i) => {
                      const on = outfit[slot].c === i;
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          title={c.name}
                          aria-label={`${SLOT_LABEL[slot]}: ${c.name}`}
                          aria-pressed={on}
                          onClick={() => setSlot(slot, { c: i })}
                          className={`weave size-10 rounded-[2px] border border-black/10 transition-transform duration-150 hover:-translate-y-0.5 ${
                            on ? "ring-2 ring-wine ring-offset-2 ring-offset-card" : ""
                          }`}
                          style={{ background: c.hex }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {!season && (
            <p className="text-sm text-mute">
              Los colores son de una paleta base. Haz el test de color para ver los tuyos.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
