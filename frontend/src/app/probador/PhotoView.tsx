"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Download,
  ImageUp,
  Loader2,
  PersonStanding,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { get } from "idb-keyval";
import { Button, btn } from "@/components/ui";
import { DESIGNS, SLOT_LABEL, type CatalogItem, type Slot } from "@/lib/data";
import { PHOTO_ACCEPT, PHOTO_FORMATS, photoProblem } from "@/lib/files";
import { findItem, fullCatalog, nameParts } from "@/lib/look";
import { useLliw, type Outfit } from "@/lib/store";
import { clearPhoto, loadPhoto, savePhoto, shrinkPhoto, tryOn, type StoredPhoto } from "@/lib/tryon";
import { checkFullBody, type BodyCheck } from "@/lib/vision";
import { CompareSlider } from "./CompareSlider";
import { SewingOverlay } from "./SewingOverlay";

/** Orden para vestir la foto: primero lo de abajo, al final el saco (queda por encima). */
const ORDER: Record<Outfit["mode"], Slot[]> = { sep: ["bt", "tp", "bz"], dress: ["dr", "bz"] };

/** Cómo tomar la foto: lo que la IA necesita para que la prenda calce (la web lo revisa al subirla). */
const DO = [
  "Cuerpo entero y de frente",
  "Brazos a los costados, un poco separados",
  "Sola, frente a una pared lisa",
  "Buena luz, sin contraluz",
  // La IA pinta la prenda nueva solo donde estaba la de arriba: con la blusa metida en el pantalón, un
  // blazer largo sale cortado en la cintura; y el cabello sobre los hombros lo vuelve a dibujar distinto.
  "Blusa por fuera del pantalón y cabello detrás de los hombros",
];
const AVOID = [
  "Brazos en alto, manos en la cintura o cosas en las manos (sombrilla, bolso, celular)",
  "Otras personas, fotos de lejos o muy pequeñas",
];

/**
 * Nombre corto para la ficha sobre el botón: «Blazer largo corte princesa Mila · negro» → «Blazer Mila negro»,
 * «Conjunto gris liso · saco» → «Saco gris liso». Las prendas cargadas por el taller van tal cual.
 */
function shortName(it: CatalogItem) {
  const [base, part] = nameParts(it.name);
  if (!part) return base;
  if (it.cj) return `${part[0].toUpperCase()}${part.slice(1)} ${base.replace(/^Conjunto\s+/i, "")}`;
  const words = base.split(" ");
  return `${words[0]} ${words[words.length - 1]} ${part}`;
}

/** Prendas del look: las del taller (tienen foto real para la IA) y los diseños a medida (solo 3D). */
function splitLook(o: Outfit, catalog: CatalogItem[]) {
  const shop: CatalogItem[] = [];
  const designs: string[] = [];
  for (const slot of ORDER[o.mode]) {
    const k = o[slot].k;
    if (k === "ninguno") continue;
    const it = findItem(k, catalog);
    if (it) shop.push(it);
    else designs.push(DESIGNS[slot][k]?.name ?? SLOT_LABEL[slot]);
  }
  return { shop, designs };
}

/**
 * El look puesto sobre la foto de la clienta con IA. La foto queda solo en este navegador; los
 * resultados se guardan por foto y por look para no volver a gastar cuota.
 */
export function PhotoView({
  outfit,
  onShow3D,
  className = "",
}: {
  outfit: Outfit;
  onShow3D: () => void;
  className?: string;
}) {
  const custom = useLliw((s) => s.customItems);
  const silhouette = useLliw((s) => s.silhouette);
  const setOutfit = useLliw((s) => s.setOutfit);
  /** Quita una prenda del look desde la ficha sobre la foto (las demás quedan puestas). */
  const takeOff = (slot: Slot) => setOutfit((o) => ({ ...o, [slot]: { ...o[slot], k: "ninguno" } }));
  const catalog = useMemo(() => fullCatalog(custom), [custom]);
  const { shop, designs } = useMemo(() => splitLook(outfit, catalog), [outfit, catalog]);
  const lookId = shop.length ? `look:${shop.map((s) => s.id).join("+")}` : "";

  const [photo, setPhoto] = useState<StoredPhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [consent, setConsent] = useState(false);
  // Resultado y error van con la clave del look: al cambiar de prendas dejan de mostrarse solos.
  const [res, setRes] = useState<{ key: string; url: string } | null>(null);
  const [pending, setPending] = useState<{ total: number } | null>(null);
  /** Cuántas veces se pidió «Otra versión» de cada look: el backend varía las instrucciones con ese número. */
  const attempts = useRef<Record<string, number>>({});
  const [err, setErr] = useState<{ key: string; msg: string } | null>(null);
  /** Archivo que no se pudo usar (un PDF, una foto ilegible). Aparte del error de la IA, que va con el look. */
  const [fileErr, setFileErr] = useState("");
  const [body, setBody] = useState<BodyCheck | "checking" | null>(null);
  // El resultado recién hecho se descubre como una cortina después de terminar de coser; uno guardado
  // se muestra entero de una vez.
  const [sewn, setSewn] = useState(false);
  const [reveal, setReveal] = useState<"static" | "hold" | "reveal">("static");
  const abort = useRef<AbortController | null>(null);

  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo.blob) : null), [photo]);
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);
  useEffect(() => () => void (res && URL.revokeObjectURL(res.url)), [res]);

  const checkBody = async (blob: Blob) => {
    setBody("checking");
    try {
      const bmp = await createImageBitmap(blob);
      setBody(await checkFullBody(bmp));
      bmp.close();
    } catch {
      setBody(null); // sin MediaPipe se sigue sin la revisión
    }
  };

  useEffect(() => {
    void loadPhoto().then((p) => {
      setPhoto(p);
      if (p) void checkBody(p.blob);
      setLoaded(true);
    });
    return () => abort.current?.abort();
  }, []);

  // Si este look ya se generó con esta foto, se muestra sin gastar cuota.
  const key = photo && lookId ? `${photo.id}:${lookId}` : "";
  const result = res && res.key === key ? res.url : null;
  const error = err && err.key === key ? err.msg : "";
  // Lo que la revisión encontró en la foto se avisa antes de gastar un intento de IA (se puede probar igual).
  const checking = body === "checking";
  const warn = !result && body && body !== "checking" && !body.ok ? body.message : "";

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void get<Blob>(`lliw-tryon:${key}`).then((b) => {
      if (!alive || !b) return;
      setReveal("static");
      setRes({ key, url: URL.createObjectURL(b) });
    });
    return () => {
      alive = false;
    };
  }, [key]);

  const upload = async (f?: File) => {
    if (!f) return;
    // Un archivo que no sirve no toca la foto actual.
    const problem = photoProblem(f);
    if (problem) return setFileErr(problem);
    setFileErr("");
    setErr(null);
    abort.current?.abort();
    try {
      const p = await savePhoto(await shrinkPhoto(f));
      setPhoto(p);
      setRes(null);
      void checkBody(p.blob);
    } catch {
      setFileErr(`No se pudo abrir esa foto. Prueba con otra en ${PHOTO_FORMATS}.`);
    }
  };

  const remove = async () => {
    abort.current?.abort();
    await clearPhoto();
    setPhoto(null);
    setFileErr("");
    setRes(null);
    setPending(null);
    setBody(null);
  };

  /** `again`: otra versión del look ya probado (gasta otro intento y no usa la guardada). */
  const generate = async (again = false) => {
    if (!photo || !shop.length || pending) return;
    setErr(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setSewn(false);
    setPending({ total: shop.length });
    const attempt = again ? (attempts.current[key] ?? 0) + 1 : 0;
    try {
      const blob = await tryOn(
        photo,
        lookId,
        shop,
        { sameColor: !!(body && body !== "checking" && body.sameColor), attempt },
        ctrl.signal,
      );
      if (again) attempts.current[key] = attempt;
      const url = URL.createObjectURL(blob);
      // La imagen lista antes de mostrarla: la cortina no debe descubrir un cuadro vacío.
      const im = new window.Image();
      im.src = url;
      await im.decode().catch(() => undefined);
      setReveal("hold");
      setRes({ key, url });
      setSewn(true); // el pespunte cose el último tramo y luego se descubre (ver SewingOverlay)
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr({ key, msg: (e as Error).message });
      setPending(null);
    }
  };

  const sewingDone = () => {
    setPending(null);
    setSewn(false);
    setReveal("reveal");
  };

  const frame = `relative flex flex-col overflow-hidden rounded-3xl bg-blush ${className}`;
  if (!loaded) return <div className={frame} aria-busy />;

  /* Sin foto: se explica y se sube aquí mismo. */
  if (!photo)
    return (
      // Sin alto fijo: con «justify-center» y alto fijo el texto largo se cortaba arriba y quedaba pegado al
      // borde. Crece con su contenido y respira con su propio margen interno.
      <div className="flex min-h-[min(64vh,560px)] flex-col justify-center gap-4 rounded-[4px] border border-line bg-card px-5 py-8 shadow-[0_1px_2px_rgb(28_26_24/0.08)] sm:px-9 sm:py-10">
        <h2 className="text-[1.9rem] leading-tight">Pruébatelo en tu foto</h2>
        <p className="text-[0.95rem] text-mute">
          Sube una foto tuya de cuerpo entero y la inteligencia artificial te pone encima las prendas del taller que
          elijas.
        </p>
        {/* Guía de la foto: la pose de ejemplo es el maniquí de su silueta, de frente y con los brazos separados.
            En el celular la figura es más chica para que la lista no quede de dos palabras por línea. El recuadro
            va en el marfil del fondo, un paso bajo la hoja: con el beige de las fotos de prendas pesaba demasiado. */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-[4px] bg-paper p-3 sm:gap-5 sm:p-4">
          <Image
            src={`/siluetas/${silhouette ?? "reloj"}.webp`}
            alt="Ejemplo de pose: de pie, de frente, con los brazos a los costados"
            width={330}
            height={800}
            className="h-32 w-auto sm:h-44"
          />
          <div className="text-sm">
            <p className="font-medium">Así sale mejor</p>
            <ul className="mt-1.5 space-y-1">
              {DO.map((t) => (
                <li key={t} className="flex gap-2">
                  <Check aria-hidden size={16} className="mt-0.5 shrink-0 text-ok" />
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-3 font-medium">Evita</p>
            <ul className="mt-1.5 space-y-1">
              {AVOID.map((t) => (
                <li key={t} className="flex gap-2">
                  <X aria-hidden size={16} className="mt-0.5 shrink-0 text-bad" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 size-4 shrink-0"
          />
          <span>
            Acepto que mi foto se envíe a un servicio de inteligencia artificial solo para generar la prueba. Lliw
            Collection no la guarda en su servidor: se borra apenas se genera la imagen. Mis datos están protegidos por
            la Ley N.&#8288;°&nbsp;29733.{" "}
            <Link href="/privacidad" className="text-wine underline underline-offset-2">
              Ver política de privacidad
            </Link>
          </span>
        </label>
        <label
          className={`${btn("wine")} w-fit cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wine ${
            consent ? "" : "pointer-events-none opacity-45"
          }`}
        >
          <ImageUp aria-hidden size={18} /> Subir mi foto
          <input
            type="file"
            accept={PHOTO_ACCEPT}
            className="sr-only"
            disabled={!consent}
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = ""; // permite volver a elegir el mismo archivo
            }}
          />
        </label>
        <p className="-mt-1 text-sm text-mute">Foto en {PHOTO_FORMATS}.</p>
        {fileErr && (
          <p role="alert" className="text-sm text-bad">
            {fileErr}
          </p>
        )}
        <button
          type="button"
          onClick={onShow3D}
          className="inline-flex w-fit items-center gap-1.5 text-sm text-wine underline underline-offset-4"
        >
          <PersonStanding aria-hidden size={16} /> Prefiero verlo en el maniquí 3D
        </button>
      </div>
    );

  return (
    <div>
      <div className={frame}>
        {/* Fondo: la misma foto ampliada y muy desenfocada, algo más oscura y con menos color, para que los
            costados no queden vacíos (la foto va entera, sin recortar) y la persona siga siendo lo que se ve. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photoUrl!}
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full scale-[1.25] object-cover [filter:blur(28px)_brightness(0.8)_saturate(0.7)]"
        />
        {result ? (
          // Antes y después: se arrastra la línea para comparar (la cortina la estrena al llegar).
          <CompareSlider before={photoUrl!} after={result} mode={reveal} />
        ) : (
          <>
            {/* Imagen local (blob:): next/image no aplica. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl!} alt="Tu foto" className="absolute inset-0 h-full w-full object-contain" />
          </>
        )}

        {pending && (
          <SewingOverlay
            total={pending.total}
            done={sewn}
            onFinished={sewingDone}
            onCancel={() => abort.current?.abort()}
          />
        )}

        {!pending && (
          <div className="absolute inset-x-3 bottom-3 flex flex-col items-center gap-2">
            {(error || warn || !shop.length || designs.length > 0) && (
              <div className="w-full rounded-2xl bg-card/95 px-4 py-3 text-[0.85rem] leading-snug shadow-sm backdrop-blur">
                {error && <p className="text-bad">{error}</p>}
                {!error && warn && (
                  <p className="flex items-start gap-2">
                    <CircleAlert aria-hidden size={16} className="mt-px shrink-0 text-warn" />
                    <span>
                      {warn} <span className="text-mute">Puedes probar igual, pero el resultado será menos fiel.</span>
                    </span>
                  </p>
                )}
                {!error && !shop.length && (
                  <p className={warn ? "mt-1.5" : ""}>
                    <span className="font-medium">Elige una prenda del taller</span> para probártela en tu foto.
                  </p>
                )}
                {designs.length > 0 && (
                  <p className={`text-mute ${error || warn || !shop.length ? "mt-1.5" : ""}`}>
                    {designs.join(", ")} {designs.length > 1 ? "son diseños" : "es un diseño"} a medida: no se puede
                    poner en tu foto.{" "}
                    <button type="button" onClick={onShow3D} className="text-wine underline underline-offset-2">
                      Verlo en el maniquí 3D
                    </button>
                  </p>
                )}
              </div>
            )}
            {/* Qué se va a poner, con nombre: tocar una prenda la suma al look y las de antes siguen puestas
                (p. ej. un pantalón de otra prueba), y el botón solo decía «estas 2 prendas». Cada ficha se
                puede quitar aquí mismo. */}
            {shop.length > 0 && !result && (
              <ul aria-label="Prendas que se pondrán en tu foto" className="flex flex-wrap justify-center gap-1.5">
                {shop.map((it) => (
                  <li
                    key={it.id}
                    className="inline-flex min-h-9 items-center gap-1 rounded-[3px] bg-card/95 py-1 pr-1 pl-3 text-sm text-ink shadow-sm backdrop-blur"
                  >
                    {shortName(it)}
                    <button
                      type="button"
                      onClick={() => takeOff(it.type)}
                      aria-label={`Quitar ${shortName(it)}`}
                      className="press inline-flex size-7 items-center justify-center rounded-[2px] text-mute hover:bg-blush hover:text-wine"
                    >
                      <X aria-hidden size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {shop.length > 0 && !result && (
              // Mientras se revisa la foto (un instante) no se puede gastar un intento.
              <Button onClick={() => void generate()} disabled={checking}>
                {checking ? (
                  <>
                    <Loader2 aria-hidden size={17} className="animate-spin" /> Revisando tu foto…
                  </>
                ) : (
                  <>
                    <Wand2 aria-hidden size={17} />{" "}
                    {warn ? "Probar igual" : `Ponerme ${shop.length > 1 ? `las ${shop.length} prendas` : "esta prenda"}`}
                  </>
                )}
              </Button>
            )}
            {result && (
              <div className="flex flex-wrap justify-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-card/95 px-3.5 py-2 text-sm text-ok shadow-sm">
                  <Sparkles aria-hidden size={15} /> Listo
                </span>
                <a className={btn("light")} href={result} download="lliw-look.jpg">
                  <Download aria-hidden size={16} /> Descargar
                </a>
                {/* Otra versión del mismo look: la IA recibe instrucciones con otro énfasis (largo, calce). */}
                <Button variant="light" onClick={() => void generate(true)}>
                  <RefreshCw aria-hidden size={16} /> Otra versión
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className={`${btn("line")} cursor-pointer !px-4 !py-2 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wine`}>
          <RefreshCw aria-hidden size={15} /> Cambiar foto
          <input
            type="file"
            accept={PHOTO_ACCEPT}
            className="sr-only"
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <Button variant="ghost" onClick={remove} className="!px-3 !py-2 text-sm text-bad">
          <Trash2 aria-hidden size={15} /> Borrar mi foto
        </Button>
      </div>
      {fileErr && (
        <p role="alert" className="mt-2 text-sm text-bad">
          {fileErr}
        </p>
      )}
      {/* Lo que hay que corregir se avisa dentro del marco, junto al botón; aquí solo el estado. */}
      {body === "checking" ? (
        <p aria-live="polite" className="mt-2 flex items-start gap-2 text-sm text-mute">
          <Loader2 aria-hidden size={16} className="mt-0.5 shrink-0 animate-spin" /> Revisando tu foto…
        </p>
      ) : body?.ok ? (
        <p aria-live="polite" className="mt-2 flex items-start gap-2 text-sm text-ok">
          <CircleCheck aria-hidden size={16} className="mt-0.5 shrink-0" />
          <span>{body.message}</span>
        </p>
      ) : null}
      <p className="mt-2 text-xs text-mute">
        Imagen generada con IA como referencia: puede cambiar detalles de la prenda. La talla y el calce se confirman
        en el taller.
      </p>
    </div>
  );
}
