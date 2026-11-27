"use client";

import Image from "next/image";
import { useState } from "react";
import { Shuffle, Sparkles, Trash2 } from "lucide-react";
import { Figure } from "@/components/Figure";
import { MannequinView } from "@/components/three/MannequinView";
import { LookSummary } from "@/components/LookSummary";
import { Button, ButtonLink, Label, Panel } from "@/components/ui";
import { DEFAULT_MEASURES, DESIGNS, SLOT_LABEL, type CatalogItem, type Slot } from "@/lib/data";
import { activeSlots, catalogKey, findItem, fullCatalog } from "@/lib/look";
import { suggestions } from "@/lib/recommend";
import { useLliw, usePalette, type Outfit } from "@/lib/store";

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function Closet() {
  const { outfit, setOutfit, season, silhouette, customItems, measures } = useLliw();
  const [view, setView] = useState<"3d" | "fotos">("3d");
  const [angle, setAngle] = useState(0);
  const palette = usePalette();
  const catalog = fullCatalog(customItems);

  const setSlot = (slot: Slot, patch: Partial<Outfit[Slot]>) =>
    setOutfit((o) => ({ ...o, [slot]: { ...o[slot], ...patch } }));

  const random = () =>
    setOutfit((o) => ({
      ...o,
      bz: { k: pick(["entallado", "cruzado", "oversize", "largo"]), c: pick([0, 1, 2, 3, 4, 5, 6]) },
      tp: { k: pick(["camisera", "lazo", "basico"]), c: 7 },
      bt: { k: pick(["recto", "palazzo", "lapiz", "campana"]), c: 6 },
      dr: { k: pick(["recto", "cruzado"]), c: pick([0, 1, 2, 3, 4, 5, 6]) },
    }));

  const wearItem = (it: CatalogItem) =>
    setOutfit((o) => {
      const next: Outfit = { ...o, mode: it.type === "dr" ? "dress" : "sep", [it.type]: { ...o[it.type], k: catalogKey(it.id) } };
      if (it.cj) {
        const pant = catalog.find((c) => c.cj === it.cj && c.type === "bt");
        if (pant) next.bt = { ...o.bt, k: catalogKey(pant.id) };
      }
      return next;
    });

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <div className="relative">
          {view === "3d" ? (
            <MannequinView
              outfit={outfit}
              measures={measures}
              angle={angle}
              onAngle={setAngle}
              label="Look armado en el closet, en maniquí 3D. Arrastra para girarlo."
              className="h-[min(70vh,560px)]"
            />
          ) : (
            <div className="rounded-3xl bg-blush/60">
              <Figure
                outfit={outfit}
                measures={DEFAULT_MEASURES}
                label="Look armado en el closet"
                className="mx-auto block h-[min(70vh,560px)] w-auto py-5"
              />
            </div>
          )}
          <div className="absolute top-3 right-3 flex rounded-full bg-card/90 p-1 text-sm shadow-sm backdrop-blur" role="group" aria-label="Vista">
            {(
              [
                ["3d", "3D"],
                ["fotos", "Con fotos"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded-full px-3 py-1 transition-colors ${view === v ? "bg-wine text-on-wine" : "hover:bg-blush"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="line" onClick={random}>
            <Shuffle aria-hidden size={17} /> Sugerirme un look
          </Button>
          <ButtonLink href="/prueba">Probar este look</ButtonLink>
        </div>
      </div>

      <div className="space-y-5">
        <Panel>
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="mode">Estilo</Label>
            <select
              id="mode"
              className="field max-w-xs"
              value={outfit.mode}
              onChange={(e) => setOutfit((o) => ({ ...o, mode: e.target.value as Outfit["mode"] }))}
            >
              <option value="sep">Blazer, blusa y pantalón o falda</option>
              <option value="dress">Vestido con saco</option>
            </select>
          </div>

          <div className="mt-5 space-y-6">
            {activeSlots(outfit).map((slot) => {
              const k = outfit[slot].k;
              const fromShop = !!findItem(k, catalog);
              const shopItems = catalog.filter((c) => c.type === slot);
              return (
                <div key={slot}>
                  <Label htmlFor={`s_${slot}`}>{SLOT_LABEL[slot]}</Label>
                  <select
                    id={`s_${slot}`}
                    className="field"
                    value={k}
                    onChange={(e) => setSlot(slot, { k: e.target.value })}
                  >
                    <optgroup label="Diseñar a medida">
                      {Object.entries(DESIGNS[slot]).map(([key, d]) => (
                        <option key={key} value={key}>
                          {d.name}
                        </option>
                      ))}
                    </optgroup>
                    {shopItems.length > 0 && (
                      <optgroup label="Del taller">
                        {shopItems.map((c) => (
                          <option key={c.id} value={catalogKey(c.id)}>
                            {c.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  {!fromShop && k !== "ninguno" && (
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
                            className={`size-9 rounded-full border border-black/10 transition-transform duration-150 hover:scale-110 ${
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
          </div>
        </Panel>

        <Recommendations onApply={(o) => setOutfit(() => o)} hasProfile={!!(season || silhouette)} />

        <Panel>
          <LookSummary />
        </Panel>

        <ShopGrid catalog={catalog} outfit={outfit} onWear={wearItem} />

        <StaffUpload />
      </div>
    </div>
  );
}

function Recommendations({ onApply, hasProfile }: { onApply: (o: Outfit) => void; hasProfile: boolean }) {
  const { season, silhouette } = useLliw();
  const list = suggestions(season, silhouette);
  return (
    <Panel>
      <h2 className="flex items-center gap-2 text-xl">
        <Sparkles aria-hidden size={19} className="text-wine" /> Recomendado para ti
      </h2>
      {!hasProfile && (
        <p className="mt-1 text-sm text-mute">
          Haz el test de color y elige tu silueta en Estilo para recomendaciones a tu medida.
        </p>
      )}
      <ul className="mt-4 grid gap-3 sm:grid-cols-3">
        {list.map((s) => (
          <li key={s.title}>
            <button
              type="button"
              onClick={() => onApply(s.outfit)}
              className="flex h-full w-full flex-col items-center rounded-2xl border border-line p-3 text-left transition-colors hover:border-wine hover:bg-blush/40"
            >
              <Figure outfit={s.outfit} measures={DEFAULT_MEASURES} label="" tight className="h-40 w-auto" />
              <span className="mt-2 w-full text-[0.92rem] font-medium leading-snug">{s.title}</span>
              <span className="mt-1 w-full text-[0.8rem] leading-snug text-mute">{s.why}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ShopGrid({
  catalog,
  outfit,
  onWear,
}: {
  catalog: CatalogItem[];
  outfit: Outfit;
  onWear: (it: CatalogItem) => void;
}) {
  const groups: [string, CatalogItem[]][] = [
    ["Blazers y sacos", catalog.filter((c) => c.type === "bz" && !c.cj)],
    ["Conjuntos de saco y pantalón", catalog.filter((c) => c.cj && c.type === "bz")],
    ["Pantalones y faldas", catalog.filter((c) => c.type === "bt" && !c.cj)],
    ["Blusas y vestidos", catalog.filter((c) => c.type === "tp" || c.type === "dr")],
  ];
  return (
    <Panel>
      <h2 className="text-xl">Catálogo del taller</h2>
      {groups
        .filter(([, l]) => l.length)
        .map(([title, list]) => (
          <div key={title} className="mt-5">
            <h3 className="font-sans text-sm font-medium text-mute">{title}</h3>
            <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
              {list.map((c) => {
                const on = outfit[c.type].k === catalogKey(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onWear(c)}
                      className={`flex h-full w-full flex-col items-center gap-1.5 rounded-xl border p-2 text-center text-[0.75rem] leading-tight transition-colors ${
                        on ? "border-wine bg-blush" : "border-line hover:border-[#cdb6bb]"
                      }`}
                    >
                      <Image src={c.image} alt="" width={110} height={110} unoptimized={c.custom} className="h-24 w-full object-contain" />
                      {c.cj ? c.name.split(" · ")[0] : c.name}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
    </Panel>
  );
}

/** Reduce la foto a 600 px de alto y la devuelve como data URL PNG. */
function readImage(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const im = new window.Image();
    im.onload = () => {
      const r = Math.min(1, 600 / im.naturalHeight);
      const c = document.createElement("canvas");
      c.width = im.naturalWidth * r;
      c.height = im.naturalHeight * r;
      c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src);
      resolve(c.toDataURL("image/png"));
    };
    im.onerror = reject;
    im.src = URL.createObjectURL(f);
  });
}

function StaffUpload() {
  const { customItems, addCustomItem, removeCustomItem } = useLliw();
  const [type, setType] = useState<Slot>("bz");
  const [name, setName] = useState("");
  const [price, setPrice] = useState(300);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [msg, setMsg] = useState("");

  const add = async () => {
    if (!front || !name.trim()) return setMsg("Falta el nombre o la foto de frente.");
    try {
      const image = await readImage(front);
      const imageBack = back ? await readImage(back) : null;
      addCustomItem({ id: Date.now().toString(36), type, name: name.trim(), price, image, imageBack, custom: true });
      setMsg("Prenda agregada al catálogo de este navegador.");
      setName("");
      setFront(null);
      setBack(null);
    } catch {
      setMsg("No se pudo leer la imagen. Prueba con un archivo PNG o JPG.");
    }
  };

  return (
    <details className="group rounded-2xl border border-dashed border-line bg-card/60 p-5 sm:p-6">
      <summary className="cursor-pointer list-none font-medium marker:hidden">
        Personal de Lliw: subir prendas al catálogo
        <span className="ml-2 text-sm font-normal text-mute group-open:hidden">Abrir</span>
      </summary>
      <p className="mt-3 text-sm text-mute">
        Fotos de la prenda confeccionada, de frente y de espalda, de preferencia PNG sin fondo. Se guardan solo en
        este navegador; para que las vean las clientas hay que agregarlas al catálogo del proyecto
        (src/data/catalog.json).
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="cT">Tipo</Label>
          <select id="cT" className="field" value={type} onChange={(e) => setType(e.target.value as Slot)}>
            {(Object.keys(SLOT_LABEL) as Slot[]).map((s) => (
              <option key={s} value={s}>
                {SLOT_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="cN">Nombre</Label>
          <input id="cN" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Blazer crepé negro" />
        </div>
        <div>
          <Label htmlFor="cP">Precio (S/)</Label>
          <input id="cP" type="number" min={0} className="field tabular" value={price} onChange={(e) => setPrice(+e.target.value || 0)} />
        </div>
        <div>
          <Label htmlFor="cF">Foto de frente</Label>
          <input id="cF" type="file" accept="image/*" className="text-sm" onChange={(e) => setFront(e.target.files?.[0] ?? null)} />
        </div>
        <div>
          <Label htmlFor="cB">Foto de espalda (opcional)</Label>
          <input id="cB" type="file" accept="image/*" className="text-sm" onChange={(e) => setBack(e.target.files?.[0] ?? null)} />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button onClick={add}>Agregar al catálogo</Button>
        <p aria-live="polite" className="text-sm text-mute">
          {msg}
        </p>
      </div>
      {customItems.length > 0 && (
        <ul className="mt-5 space-y-2 border-t border-line pt-4">
          {customItems.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 text-sm">
              <span>{c.name}</span>
              <button
                type="button"
                onClick={() => removeCustomItem(c.id)}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-bad hover:bg-blush"
              >
                <Trash2 aria-hidden size={15} /> Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
