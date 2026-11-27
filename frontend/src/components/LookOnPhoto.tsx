"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, Download, ImageUp, Loader2, Sparkles, Wand2 } from "lucide-react";
import { DESIGNS, SLOT_LABEL, type CatalogItem, type Slot } from "@/lib/data";
import { findItem, fullCatalog } from "@/lib/look";
import { useLliw, type Outfit } from "@/lib/store";
import { loadPhoto, savePhoto, shrinkPhoto, tryOn, type StoredPhoto } from "@/lib/tryon";
import { checkFullBody } from "@/lib/vision";
import { Button, btn } from "./ui";
import { get } from "idb-keyval";

/** Orden de vestido: primero lo de abajo, al final el saco (queda por encima). */
const ORDER: Record<Outfit["mode"], Slot[]> = { sep: ["bt", "tp", "bz"], dress: ["dr", "bz"] };

function splitLook(o: Outfit, catalog: CatalogItem[]) {
  const shop: CatalogItem[] = [];
  const custom: string[] = [];
  for (const slot of ORDER[o.mode]) {
    const k = o[slot].k;
    if (k === "ninguno") continue;
    const it = findItem(k, catalog);
    if (it) shop.push(it);
    else custom.push(`${DESIGNS[slot][k]?.name ?? SLOT_LABEL[slot]}`);
  }
  return { shop, custom };
}

/**
 * El look del closet puesto sobre la foto de la clienta con IA.
 * Solo las prendas del taller tienen foto real que la IA pueda usar.
 */
export function LookOnPhoto({ outfit, className = "" }: { outfit: Outfit; className?: string }) {
  const custom = useLliw((s) => s.customItems);
  const catalog = useMemo(() => fullCatalog(custom), [custom]);
  const { shop, custom: designs } = useMemo(() => splitLook(outfit, catalog), [outfit, catalog]);
  const lookId = shop.length ? `look:${shop.map((s) => s.id).join("+")}` : "";

  const [photo, setPhoto] = useState<StoredPhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [consent, setConsent] = useState(false);
  // Resultado y error se guardan con la clave del look: al cambiar de look dejan de mostrarse solos.
  const [res, setRes] = useState<{ key: string; url: string } | null>(null);
  const [pending, setPending] = useState<{ step: number; total: number } | null>(null);
  const [err, setErr] = useState<{ key: string; msg: string } | null>(null);
  const [warn, setWarn] = useState("");
  const abort = useRef<AbortController | null>(null);

  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo.blob) : null), [photo]);
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);
  useEffect(() => () => void (res && URL.revokeObjectURL(res.url)), [res]);

  useEffect(() => {
    void loadPhoto().then((p) => {
      setPhoto(p);
      setLoaded(true);
    });
    return () => abort.current?.abort();
  }, []);

  // Si este look ya se generó antes, se muestra sin gastar cuota.
  const key = photo && lookId ? `${photo.id}:${lookId}` : "";
  const result = res && res.key === key ? res.url : null;
  const error = err && err.key === key ? err.msg : "";
  const setError = (msg: string) => setErr(msg ? { key, msg } : null);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void get<Blob>(`lliw-tryon:${key}`).then((b) => alive && b && setRes({ key, url: URL.createObjectURL(b) }));
    return () => {
      alive = false;
    };
  }, [key]);

  const upload = async (f?: File) => {
    if (!f) return;
    setError("");
    try {
      const p = await savePhoto(await shrinkPhoto(f));
      setPhoto(p);
      const bmp = await createImageBitmap(p.blob);
      checkFullBody(bmp)
        .then((c) => setWarn(c.ok ? "" : c.message))
        .catch(() => {})
        .finally(() => bmp.close());
    } catch {
      setError("No se pudo leer la foto. Prueba con un archivo JPG o PNG.");
    }
  };

  const generate = async () => {
    if (!photo || !shop.length || pending) return;
    setError("");
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPending({ step: 0, total: shop.length });
    try {
      const blob = await tryOn(photo, lookId, shop, (step) => setPending({ step, total: shop.length }), ctrl.signal);
      setRes({ key, url: URL.createObjectURL(blob) });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      setPending(null);
    }
  };

  const shell = `relative flex flex-col overflow-hidden rounded-3xl bg-blush ${className}`;
  if (!loaded) return <div className={shell} aria-busy />;

  /* Sin foto: se sube aquí mismo. */
  if (!photo)
    return (
      <div className={`${shell} justify-center gap-4 p-6 sm:p-8`}>
        <h3 className="text-2xl">Mira este look en tu foto</h3>
        <p className="text-sm text-mute">
          Sube una foto tuya de cuerpo entero, de frente y con ropa ajustada. La inteligencia artificial te pone las
          prendas del taller encima.
        </p>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 shrink-0" />
          <span>
            Acepto que mi foto se envíe a un servicio de IA (Hugging Face) solo para generar la imagen. Queda guardada
            únicamente en este navegador (Ley N.º 29733).
          </span>
        </label>
        <label className={`${btn("wine")} w-fit cursor-pointer has-[:focus-visible]:outline-2 ${consent ? "" : "pointer-events-none opacity-45"}`}>
          <ImageUp aria-hidden size={18} /> Subir mi foto
          <input type="file" accept="image/*" className="sr-only" disabled={!consent} onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        {error && <p className="text-sm text-bad">{error}</p>}
      </div>
    );

  const shown = result ?? photoUrl!;
  return (
    <div className={shell}>
      {/* La foto (o el resultado) ocupa el marco; los controles van encima. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shown} alt={result ? "Tu foto con el look puesto" : "Tu foto"} className="absolute inset-0 h-full w-full object-contain" />

      <AnimatePresence>
        {pending && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="status"
            className="absolute inset-0 flex flex-col items-center justify-end gap-1.5 bg-gradient-to-t from-wine-deep/85 via-wine-deep/30 to-transparent p-6 text-center text-on-wine"
          >
            <Loader2 aria-hidden size={26} className="animate-spin" />
            <p className="font-medium">
              {pending.total > 1 ? `Poniendo la prenda ${pending.step + 1} de ${pending.total}…` : "Poniéndote el look…"}
            </p>
            <p className="text-sm text-on-wine-mute">Cerca de un minuto por prenda.</p>
          </motion.div>
        )}
      </AnimatePresence>

      {!pending && (
        <div className="absolute inset-x-3 bottom-3 flex flex-col gap-2">
          {(designs.length > 0 || warn || error) && (
            <div className="rounded-2xl bg-card/95 px-4 py-3 text-[0.82rem] leading-snug shadow-sm backdrop-blur">
              {error && <p className="text-bad">{error}</p>}
              {warn && !error && (
                <p className="flex gap-1.5 text-warn">
                  <CircleAlert aria-hidden size={15} className="mt-0.5 shrink-0" /> {warn}
                </p>
              )}
              {designs.length > 0 && (
                <p className="text-mute">
                  {shop.length ? "No se muestran" : "Este look no tiene prendas del taller:"}{" "}
                  <span className="text-ink">{designs.join(", ")}</span>
                  {shop.length ? " (diseño a medida, sin foto real). " : " son diseños a medida, sin foto real. "}
                  Míralos en 3D o elige prendas del taller abajo.
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            {shop.length > 0 && !result && (
              <Button onClick={generate}>
                <Wand2 aria-hidden size={17} /> Ponerme {shop.length > 1 ? "este look" : "esta prenda"}
              </Button>
            )}
            {result && (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-card/95 px-3.5 py-2 text-sm text-ok shadow-sm">
                  <Sparkles aria-hidden size={15} /> Generado con IA
                </span>
                <a className={btn("light")} href={result} download="lliw-look.png">
                  <Download aria-hidden size={16} /> Descargar
                </a>
              </>
            )}
            <Link href="/prueba?modo=foto" className={btn("light")}>
              Cambiar foto
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
