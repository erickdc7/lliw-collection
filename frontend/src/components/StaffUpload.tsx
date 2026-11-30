"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Select } from "@/components/Select";
import { Button, Label } from "@/components/ui";
import { SLOT_LABEL, type Slot } from "@/lib/data";
import { PHOTO_ACCEPT, PHOTO_FORMATS, photoProblem } from "@/lib/files";
import { useLliw } from "@/lib/store";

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

export function StaffUpload() {
  const { customItems, addCustomItem, removeCustomItem } = useLliw();
  const [type, setType] = useState<Slot>("bz");
  const [name, setName] = useState("");
  const [price, setPrice] = useState(300);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [msg, setMsg] = useState("");

  const add = async () => {
    if (!front || !name.trim()) return setMsg("Falta el nombre o la foto de frente.");
    const problem = photoProblem(front) ?? (back ? photoProblem(back) : null);
    if (problem) return setMsg(problem);
    try {
      const image = await readImage(front);
      const imageBack = back ? await readImage(back) : null;
      addCustomItem({ id: Date.now().toString(36), type, name: name.trim(), price, image, imageBack, custom: true });
      setMsg("Prenda agregada al catálogo de este navegador.");
      setName("");
      setFront(null);
      setBack(null);
    } catch {
      setMsg(`No se pudo abrir la imagen. Prueba con otra en ${PHOTO_FORMATS}.`);
    }
  };

  return (
    <details open className="group rounded-2xl border border-dashed border-line bg-card/60 p-5 sm:p-6">
      <summary className="cursor-pointer list-none font-medium marker:hidden">
        Personal de Lliw: subir prendas al catálogo
        <span className="ml-2 text-sm font-normal text-mute group-open:hidden">Abrir</span>
      </summary>
      <p className="mt-3 text-sm text-mute">
        Fotos de la prenda confeccionada, de frente y de espalda, de preferencia PNG sin fondo. Se guardan solo en
        este navegador; para que las vean las clientas hay que agregarlas al catálogo del proyecto
        (src/data/catalog.json).
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="cT">Tipo</Label>
          <Select
            id="cT"
            value={type}
            options={(Object.keys(SLOT_LABEL) as Slot[]).map((s) => ({ value: s, label: SLOT_LABEL[s] }))}
            onChange={(v) => setType(v as Slot)}
          />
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
          <input id="cF" type="file" accept={PHOTO_ACCEPT} className="text-sm" onChange={(e) => setFront(e.target.files?.[0] ?? null)} />
        </div>
        <div>
          <Label htmlFor="cB">Foto de espalda (opcional)</Label>
          <input id="cB" type="file" accept={PHOTO_ACCEPT} className="text-sm" onChange={(e) => setBack(e.target.files?.[0] ?? null)} />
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
                className="inline-flex items-center gap-1 rounded-[3px] px-2 py-1 text-bad hover:bg-blush"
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
