"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, CircleCheck, ImageUp, Loader2, RefreshCw, Sparkles, Trash2, Download } from "lucide-react";
import { Button, Panel, btn } from "@/components/ui";
import { BASE_CATALOG, type CatalogItem } from "@/lib/data";
import { rankCatalog } from "@/lib/recommend";
import { useLliw } from "@/lib/store";
import {
  clearPhoto,
  loadPhoto,
  loadResults,
  savePhoto,
  shrinkPhoto,
  tryOn,
  type StoredPhoto,
} from "@/lib/tryon";
import { checkFullBody, type BodyCheck } from "@/lib/vision";

type Look = { id: string; label: string; thumb: string; garments: CatalogItem[]; ranked: { score: number; reasons: string[] } };
type Filter = "todo" | "bz" | "bt" | "cj";

const TIPS = [
  "Cuerpo entero, de frente y con los brazos un poco separados.",
  "Ropa ajustada y de un color liso.",
  "Fondo liso y buena luz, sin contraluz.",
];

/** Arma los looks: cada prenda suelta y cada conjunto (saco + pantalón) como uno solo. */
function buildLooks(catalog: CatalogItem[], ranked: ReturnType<typeof rankCatalog>): Look[] {
  const rank = new Map(ranked.map((r) => [r.item.id, r]));
  const looks: Look[] = [];
  const seen = new Set<string>();
  for (const r of ranked) {
    const it = r.item;
    if (it.cj) {
      if (seen.has(it.cj)) continue;
      seen.add(it.cj);
      const parts = catalog.filter((c) => c.cj === it.cj).sort((a, b) => (a.type === "bz" ? 0 : 1) - (b.type === "bz" ? 0 : 1));
      const saco = parts[0];
      looks.push({
        id: `cj-${it.cj}`,
        label: saco.name.split(" · ")[0],
        thumb: saco.image,
        garments: parts,
        ranked: rank.get(saco.id) ?? r,
      });
    } else {
      looks.push({ id: it.id, label: it.name, thumb: it.image, garments: [it], ranked: r });
    }
  }
  return looks;
}

export function PhotoTryOn() {
  const { season, silhouette, customItems } = useLliw();
  const [photo, setPhoto] = useState<StoredPhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [consent, setConsent] = useState(false);
  const [results, setResults] = useState<Record<string, string>>({});
  const [active, setActive] = useState<string | null>(null);
  const [pending, setPending] = useState<{ id: string; step: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("todo");
  const [compare, setCompare] = useState(false);
  const [bodyCheck, setBodyCheck] = useState<BodyCheck | "checking" | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const photoRef = useRef<HTMLDivElement>(null);

  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo.blob) : null), [photo]);
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);

  const catalog = useMemo(() => BASE_CATALOG.concat(customItems), [customItems]);
  const looks = useMemo(
    () => buildLooks(catalog, rankCatalog(catalog.filter((c) => c.type !== "tp" || c.custom), season, silhouette)),
    [catalog, season, silhouette],
  );
  const shown = looks.filter((l) =>
    filter === "todo"
      ? true
      : filter === "cj"
        ? l.garments.length > 1
        : l.garments.length === 1 && l.garments[0].type === filter,
  );
  const hasProfile = !!(season || silhouette);

  /** Revisa con MediaPipe que la foto sea de cuerpo entero (avisa, no bloquea). */
  const runBodyCheck = async (blob: Blob) => {
    setBodyCheck("checking");
    try {
      const bmp = await createImageBitmap(blob);
      setBodyCheck(await checkFullBody(bmp));
      bmp.close();
    } catch {
      setBodyCheck(null); // sin MediaPipe, seguimos sin la revisión
    }
  };

  // Recupera la foto y los looks ya generados.
  useEffect(() => {
    void (async () => {
      const p = await loadPhoto();
      if (p) {
        setPhoto(p);
        setConsent(true);
        void runBodyCheck(p.blob);
        const prev = await loadResults(p.id);
        setResults(Object.fromEntries(prev.map((r) => [r.lookId, URL.createObjectURL(r.blob)])));
      }
      setLoaded(true);
    })();
    return () => abortRef.current?.abort();
  }, []);

  const onFile = async (f?: File) => {
    if (!f) return;
    setError("");
    try {
      const blob = await shrinkPhoto(f);
      const p = await savePhoto(blob);
      setPhoto(p);
      void runBodyCheck(p.blob);
      setResults({});
      setActive(null);
    } catch {
      setError("No se pudo leer la foto. Prueba con un archivo JPG o PNG.");
    }
  };

  const remove = async () => {
    abortRef.current?.abort();
    await clearPhoto();
    setPhoto(null);
    setResults({});
    setActive(null);
    setPending(null);
    setBodyCheck(null);
  };

  const wear = async (look: Look) => {
    if (!photo || pending) return;
    // En el celular la foto queda arriba: llévala a la vista al elegir prenda.
    if (window.innerWidth < 1024) photoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (results[look.id]) return setActive(look.id);
    setError("");
    setActive(look.id);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPending({ id: look.id, step: 0, total: look.garments.length });
    try {
      const blob = await tryOn(photo, look.id, look.garments, (step) =>
        setPending({ id: look.id, step, total: look.garments.length }), ctrl.signal);
      setResults((r) => ({ ...r, [look.id]: URL.createObjectURL(blob) }));
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError((e as Error).message);
        setActive(null);
      }
    } finally {
      setPending(null);
    }
  };

  const shownImage = active && results[active] && !compare ? results[active] : photoUrl;
  const activeLook = looks.find((l) => l.id === active);

  if (!loaded) return <div className="h-96" aria-busy />;

  if (!photo) {
    return (
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel>
          <h2 className="text-2xl">Pruébatelo en tu foto</h2>
          <p className="mt-2 text-mute">
            Sube una foto tuya de cuerpo entero y elige una prenda del taller. La inteligencia artificial te la pone
            encima respetando tu postura y tu figura.
          </p>
          <ul className="mt-4 space-y-2 text-[0.95rem] text-mute">
            {TIPS.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-wine" />
                {t}
              </li>
            ))}
          </ul>
          <label className="mt-6 flex items-start gap-3 text-[0.95rem]">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 size-4 shrink-0"
            />
            <span>
              Acepto que mi foto se envíe a un servicio de inteligencia artificial (Hugging Face) solo para generar la
              imagen. Lliw Collection no la guarda en ningún servidor: queda únicamente en este navegador y puedo
              borrarla cuando quiera (Ley N.º 29733).
            </span>
          </label>
          <label
            className={`${btn("wine")} mt-6 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wine ${
              consent ? "" : "pointer-events-none opacity-45"
            }`}
          >
            <ImageUp aria-hidden size={18} /> Subir mi foto
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={!consent}
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </label>
          {error && <p className="mt-3 text-sm text-bad">{error}</p>}
        </Panel>
        <div className="hidden overflow-hidden rounded-3xl bg-blush/60 lg:flex lg:items-end lg:justify-center">
          <div className="grid grid-cols-3 items-end gap-4 p-10 opacity-90" aria-hidden>
            {["val-azul", "conj2-saco", "mila-negro"].map((id) => (
              <div key={id} className="pinked rounded-t-lg bg-card p-3 shadow-[0_10px_24px_-18px_#3a0a14]">
                <Image src={`/garments/${id}.webp`} alt="" width={140} height={180} className="h-40 w-full object-contain" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      {/* Foto y resultado */}
      <div className="lg:sticky lg:top-24 lg:self-start">
        <div
          ref={photoRef}
          className="relative h-[58vh] scroll-mt-20 overflow-hidden rounded-3xl bg-blush/60 lg:aspect-[3/4] lg:h-auto"
        >
          {shownImage && (
            // Imagen local (blob:); next/image no aplica.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shownImage} alt={activeLook && !compare ? `Tu foto con ${activeLook.label}` : "Tu foto"} className="h-full w-full object-contain" />
          )}
          <AnimatePresence>
            {pending && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 flex flex-col items-center justify-end gap-2 bg-gradient-to-t from-wine-deep/85 via-wine-deep/30 to-transparent p-6 text-center text-on-wine"
                role="status"
              >
                <Loader2 aria-hidden size={26} className="animate-spin" />
                <p className="font-medium">
                  {pending.total > 1 ? `Probando la prenda ${pending.step + 1} de ${pending.total}…` : "Generando tu look…"}
                </p>
                <p className="text-sm text-on-wine-mute">Puede tardar hasta un minuto por prenda.</p>
              </motion.div>
            )}
          </AnimatePresence>
          {active && results[active] && !pending && (
            <button
              type="button"
              onPointerDown={() => setCompare(true)}
              onPointerUp={() => setCompare(false)}
              onPointerLeave={() => setCompare(false)}
              onKeyDown={(e) => e.key === " " && setCompare(true)}
              onKeyUp={() => setCompare(false)}
              className="absolute top-4 left-4 rounded-full bg-card/90 px-3.5 py-1.5 text-sm shadow-sm backdrop-blur select-none"
            >
              {compare ? "Antes" : "Mantén para ver el antes"}
            </button>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <label className={`${btn("line")} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wine`}>
            <RefreshCw aria-hidden size={16} /> Cambiar foto
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {active && results[active] && (
            <a className={btn("ghost")} href={results[active]} download={`lliw-${active}.png`}>
              <Download aria-hidden size={16} /> Descargar
            </a>
          )}
          <Button variant="ghost" onClick={remove} className="text-bad">
            <Trash2 aria-hidden size={16} /> Borrar mi foto
          </Button>
        </div>
        {bodyCheck && (
          <p
            aria-live="polite"
            className={`mt-3 flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${
              bodyCheck === "checking" ? "bg-card text-mute" : bodyCheck.ok ? "bg-card text-ok" : "bg-blush text-warn"
            }`}
          >
            {bodyCheck === "checking" ? (
              <>
                <Loader2 aria-hidden size={17} className="mt-0.5 shrink-0 animate-spin" /> Revisando tu foto…
              </>
            ) : (
              <>
                {bodyCheck.ok ? (
                  <CircleCheck aria-hidden size={17} className="mt-0.5 shrink-0" />
                ) : (
                  <CircleAlert aria-hidden size={17} className="mt-0.5 shrink-0" />
                )}
                <span>
                  {bodyCheck.message}
                  {!bodyCheck.ok && " Puedes probar igual, pero el resultado será menos fiel."}
                </span>
              </>
            )}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-blush px-4 py-3 text-sm text-bad">
            {error}
          </p>
        )}
      </div>

      {/* Prendas recomendadas */}
      <div>
        <Panel>
          <h2 className="flex items-center gap-2 text-xl">
            <Sparkles aria-hidden size={19} className="text-wine" /> Elige una prenda para probarte
          </h2>
          <p className="mt-1 text-sm text-mute">
            {hasProfile ? (
              "Ordenadas según tu paleta y tu silueta: arriba, las que más te favorecen."
            ) : (
              <>
                Haz el{" "}
                <Link href="/test" className="text-wine underline">
                  test de color
                </Link>{" "}
                y elige tu silueta en{" "}
                <Link href="/estilo" className="text-wine underline">
                  Estilo
                </Link>{" "}
                para ver primero las prendas que más te favorecen.
              </>
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar prendas">
            {(
              [
                ["todo", "Todo"],
                ["bz", "Blazers"],
                ["bt", "Pantalones"],
                ["cj", "Conjuntos"],
              ] as [Filter, string][]
            ).map(([f, l]) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                  filter === f ? "border-wine bg-wine text-on-wine" : "border-line hover:border-wine/50"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shown.map((l) => {
              const recommended = hasProfile && l.ranked.score >= 3;
              const on = active === l.id;
              const busy = pending?.id === l.id;
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => wear(l)}
                    disabled={!!pending && !busy}
                    aria-pressed={on}
                    className={`relative flex h-full w-full flex-col rounded-2xl border p-3 text-left transition-[border-color,background-color,opacity] disabled:opacity-50 ${
                      on ? "border-wine bg-blush/60" : "border-line hover:border-[#cdb6bb]"
                    }`}
                  >
                    {recommended && (
                      <span className="absolute top-2 left-2 rounded-full bg-wine px-2 py-0.5 text-[0.7rem] text-on-wine">
                        Recomendada
                      </span>
                    )}
                    {results[l.id] && (
                      <span className="absolute top-2 right-2 rounded-full bg-card px-2 py-0.5 text-[0.7rem] text-ok shadow-sm">
                        Lista
                      </span>
                    )}
                    <Image
                      src={l.thumb}
                      alt=""
                      width={160}
                      height={160}
                      unoptimized={l.thumb.startsWith("data:")}
                      className="mt-4 h-32 w-full object-contain"
                    />
                    <span className="mt-2 text-[0.88rem] leading-snug">{l.label}</span>
                    {l.garments.length > 1 && <span className="text-[0.75rem] text-mute">Saco y pantalón</span>}
                    {hasProfile && l.ranked.reasons.length > 0 && (
                      <span className="mt-1 text-[0.75rem] leading-snug text-mute">{l.ranked.reasons.join(" · ")}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
        <p className="mt-4 text-sm text-mute">
          Imagen generada por inteligencia artificial como referencia; puede alterar detalles de la prenda. La talla y
          el calce se confirman en el taller.
        </p>
      </div>
    </div>
  );
}
