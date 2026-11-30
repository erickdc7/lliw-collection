"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, CircleAlert, ImageUp, Loader2, RotateCcw, X } from "lucide-react";
import { Select } from "@/components/Select";
import { Button, ButtonLink, Label, Panel, btn } from "@/components/ui";
import {
  DRAPES,
  EYE_OPTIONS,
  HAIR_OPTIONS,
  METAL_OPTIONS,
  SEASONS,
  SKIN_OPTIONS,
  SKIN_SWATCH,
  VEIN_OPTIONS,
  type DrapeId,
  type EyeId,
  type HairId,
  type MetalId,
  type SkinId,
  type VeinId,
} from "@/lib/data";
import { analyzeFace, drawCover, ZOOM_BELOW, zoomToFace, type Analysis } from "@/lib/color";
import { analyzeMesh, classifySeason, hexToLab, photoTrust } from "@/lib/color-mesh";
import { PHOTO_ACCEPT, PHOTO_FORMATS, photoProblem } from "@/lib/files";
import { designLook, PROBADOR_3D_MEDIDA } from "@/lib/look";
import { faceLandmarker } from "@/lib/vision";
import { useLliw } from "@/lib/store";
import { DrapeCompare } from "./Drapes";
import { FaceScan } from "./FaceScan";
import { PaletteFan } from "./PaletteFan";

type Stage = "idle" | "camera" | "photo";

const TIPS = [
  "Luz de ventana de frente, sin sol directo.",
  "Sin maquillaje, filtros, lentes ni gorra.",
  "Cabello recogido y fondo liso.",
  "Ojos bien abiertos: así corregimos la luz.",
];

const STEPS = ["Foto", "Preguntas", "Colores", "Tu paleta"];

/** Desplaza hasta el elemento solo si no se ve entero (en el celular queda debajo de los consejos). */
function reveal(el: HTMLElement | null) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.top < 80 || r.bottom > window.innerHeight - 80) el.scrollIntoView({ behavior: "smooth", block: "center" });
}

/**
 * El test en curso se recuerda solo en esta pestaña, para que al recargar la página siga donde iba (y no
 * salte al resultado anterior). Se guardan las respuestas, nunca la foto: el consentimiento promete que no
 * se guarda, así que al recargar hay que volver a tomarla o subirla.
 */
const DRAFT = "lliw-test-en-curso";
type Draft = {
  testing?: boolean;
  noPhoto?: boolean;
  consent?: boolean;
  /** Había una foto puesta cuando se recargó. */
  hadPhoto?: boolean;
  hair?: HairId | "";
  eye?: EyeId | "";
  skinTone?: SkinId | "";
  vein?: VeinId | "";
  metal?: MetalId | "";
};

function readDraft(): Draft {
  if (typeof window === "undefined") return {};
  try {
    return (JSON.parse(sessionStorage.getItem(DRAFT) ?? "null") as Draft | null) ?? {};
  } catch {
    return {};
  }
}

export function ColorTest() {
  // Antes de cargar el estado guardado se muestra un bloque vacío, así que leerlo aquí no descuadra el HTML
  // del servidor.
  const [draft] = useState(readDraft);
  const [consent, setConsent] = useState(!!draft.consent);
  const [stage, setStage] = useState<Stage>("idle");
  const [msg, setMsg] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [hair, setHair] = useState<HairId | "">(draft.hair ?? "");
  const [eye, setEye] = useState<EyeId | "">(draft.eye ?? "");
  const [skinTone, setSkinTone] = useState<SkinId | "">(draft.skinTone ?? "");
  const [drapes, setDrapes] = useState<Partial<Record<DrapeId, number>>>({});
  /** Cambia con cada foto: la comparación de colores vuelve a empezar. */
  const [shot, setShot] = useState(0);
  /** true: hacer el test aunque ya haya un resultado guardado. */
  const [testing, setTesting] = useState(!!draft.testing);
  /** Test sin foto (Ley N.° 29733): solo preguntas; las de venas y metal reemplazan a la foto y las telas. */
  const [noPhoto, setNoPhoto] = useState(!!draft.noPhoto);
  const [vein, setVein] = useState<VeinId | "">(draft.vein ?? "");
  const [metal, setMetal] = useState<MetalId | "">(draft.metal ?? "");
  /** Se recargó la página con una foto puesta: no se guardó y hay que ponerla otra vez. */
  const [lostPhoto, setLostPhoto] = useState(!!draft.hadPhoto);
  const [analyzing, setAnalyzing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  /** Foto original (o cuadro de la cámara) a resolución completa, para acercar el rostro si sale chico. */
  const srcRef = useRef<{ el: CanvasImageSource; w: number; h: number } | null>(null);
  /** De dónde salió la foto: «Repetir» vuelve a abrir la cámara solo si la foto se tomó con ella. */
  const originRef = useRef<"camera" | "file" | null>(null);

  const { season, skin, hydrated, setResult } = useLliw();

  // Con la casilla marcada (también al volver de una recarga) se precarga el modelo mientras se toma la foto.
  useEffect(() => {
    if (consent) faceLandmarker().catch(() => {});
  }, [consent]);

  // Guarda el test en curso en esta pestaña; si se está viendo el resultado guardado, no hay nada en curso.
  const showingResult = !!season && !!skin && !testing;
  const hadPhoto = stage === "photo" || lostPhoto;
  useEffect(() => {
    try {
      if (showingResult) sessionStorage.removeItem(DRAFT);
      else {
        const d: Draft = { testing, noPhoto, consent, hadPhoto, hair, eye, skinTone, vein, metal };
        sessionStorage.setItem(DRAFT, JSON.stringify(d));
      }
    } catch {
      // Sin almacenamiento (modo privado estricto): al recargar, el test simplemente empieza de nuevo.
    }
  }, [showingResult, testing, noPhoto, consent, hadPhoto, hair, eye, skinTone, vein, metal]);

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(() => stop, []);
  // Al abrir la cámara o cargar la foto, el visor aparece (en el celular, debajo de los consejos).
  useEffect(() => {
    if (stage !== "idle") reveal(viewerRef.current);
  }, [stage]);

  const ctx = () => canvasRef.current!.getContext("2d", { willReadFrequently: true })!;

  /** Analiza con la malla facial de MediaPipe; si no carga (sin WebGL/WASM), usa el óvalo. */
  const run = async () => {
    setAnalysis(null);
    setDrapes({});
    setShot((s) => s + 1);
    setAnalyzing(true);
    try {
      const fl = await faceLandmarker();
      let faces = fl.detect(canvasRef.current!).faceLandmarks;
      let upscale = 1;
      // Rostro chico (foto de cuerpo entero o medio cuerpo): recortar la original alrededor del rostro.
      const src = srcRef.current;
      if (src && faces.length === 1) {
        const xs = faces[0].map((p) => p.x);
        const ys = faces[0].map((p) => p.y);
        const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        const k = box.x1 - box.x0 < ZOOM_BELOW ? zoomToFace(ctx(), src.el, src.w, src.h, box) : 0;
        if (k) {
          const again = fl.detect(canvasRef.current!).faceLandmarks;
          if (again.length) {
            faces = again;
            upscale = k;
          } else drawCover(ctx(), src.el, src.w, src.h); // no se encontró de nuevo: volver a la foto entera
        }
      }
      setAnalysis(analyzeMesh(ctx(), faces, upscale));
    } catch {
      setAnalysis(analyzeFace(ctx()));
    } finally {
      setAnalyzing(false);
    }
  };

  const openCamera = async () => {
    setMsg("");
    setAnalysis(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = s;
      setStage("camera");
      requestAnimationFrame(async () => {
        const v = videoRef.current!;
        v.srcObject = s;
        await v.play();
      });
    } catch {
      setMsg("No se pudo abrir la cámara. Revisa los permisos del navegador o usa «Subir foto».");
    }
  };

  const snap = () => {
    const v = videoRef.current!;
    const full = document.createElement("canvas");
    full.width = v.videoWidth;
    full.height = v.videoHeight;
    full.getContext("2d")!.drawImage(v, 0, 0);
    srcRef.current = { el: full, w: full.width, h: full.height };
    originRef.current = "camera";
    setLostPhoto(false);
    drawCover(ctx(), full, full.width, full.height);
    stop();
    setStage("photo");
    run();
  };

  const onFile = (f?: File) => {
    if (!f) return;
    // Un archivo que no sirve (un PDF, por ejemplo) no toca la foto actual.
    const problem = photoProblem(f);
    if (problem) return setMsg(problem);
    setMsg("");
    const im = new Image();
    im.onload = () => {
      stop();
      srcRef.current = { el: im, w: im.naturalWidth, h: im.naturalHeight };
      originRef.current = "file";
      setLostPhoto(false);
      drawCover(ctx(), im, im.naturalWidth, im.naturalHeight);
      URL.revokeObjectURL(im.src);
      setStage("photo");
      run();
    };
    im.onerror = () => setMsg(`No se pudo abrir esa foto. Prueba con otra en ${PHOTO_FORMATS}.`);
    im.src = URL.createObjectURL(f);
  };

  /** Quita la foto del visor y de la memoria. */
  const dropPhoto = () => {
    srcRef.current = null;
    originRef.current = null;
    const c = canvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setAnalysis(null);
    setDrapes({});
  };

  /**
   * Repetir la foto dentro del mismo test (las respuestas se mantienen). La foto anterior se borra: antes
   * se intentaba abrir la cámara y, si no abría (sin permiso, o la foto era subida), la foto vieja seguía ahí.
   */
  const reset = () => {
    const fromCamera = originRef.current === "camera";
    dropPhoto();
    setStage("idle");
    if (fromCamera) void openCamera();
    else requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  /** Volver a hacer el test desde cero (ya había un resultado guardado). */
  const retake = () => {
    stop();
    dropPhoto();
    setLostPhoto(false);
    setStage("idle");
    setMsg("");
    setAnalysis(null);
    setHair("");
    setEye("");
    setSkinTone("");
    setDrapes({});
    setNoPhoto(false);
    setVein("");
    setMetal("");
    setTesting(true);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const getSrc = useCallback(() => canvasRef.current, []);
  const drapesDone = DRAPES.every((p) => drapes[p.id] !== undefined);
  const answered = !!hair && !!eye && !!skinTone;
  const ready = answered && drapesDone;
  const step = !analysis?.ok ? 0 : !answered ? 1 : !drapesDone ? 2 : 3;

  const finish = () => {
    if (!analysis?.skin || !hair || !eye || !skinTone) return;
    const r = classifySeason(analysis.skin, { hair, eye, skin: skinTone, drapes, trust: photoTrust(analysis.light) });
    setResult(r.season, r.result, HAIR_OPTIONS.find((h) => h.id === hair)!.hex);
    stop();
    setTesting(false);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const startNoPhoto = () => {
    stop();
    dropPhoto();
    setLostPhoto(false);
    setStage("idle");
    setNoPhoto(true);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const noPhotoReady = answered && !!vein && !!metal;
  const finishNoPhoto = () => {
    if (!hair || !eye || !skinTone || !vein || !metal) return;
    const hex = SKIN_SWATCH[skinTone];
    const self = VEIN_OPTIONS.find((v) => v.id === vein)!.temp + METAL_OPTIONS.find((m) => m.id === metal)!.temp;
    // Sin foto, la claridad es exactamente la de la respuesta (la muestra solo pinta el color).
    const [, a, b] = hexToLab(hex);
    const L = SKIN_OPTIONS.find((s) => s.id === skinTone)!.L;
    const r = classifySeason({ lab: [L, a, b], hex }, { hair, eye, skin: skinTone, drapes: {}, trust: 0, self });
    setResult(r.season, { ...r.result, noPhoto: true }, HAIR_OPTIONS.find((h) => h.id === hair)!.hex);
    setTesting(false);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  // El estado guardado (resultado anterior) carga después del primer render.
  if (!hydrated) return <div className="h-[60vh] rounded-3xl bg-blush/40" aria-busy />;

  // Ya hizo el test: su resultado va primero, con la opción de repetirlo.
  if (season && skin && !testing)
    return (
      <div ref={topRef} className="scroll-mt-24">
        <SeasonResult onRetake={retake} />
      </div>
    );

  const backToResult = season && (
    <p className="-mt-2 mb-6 text-sm text-mute">
      Tu resultado anterior fue {season}.{" "}
      <button
        type="button"
        onClick={() => {
          stop();
          setTesting(false);
        }}
        className="text-wine underline underline-offset-2"
      >
        Volver a mi resultado
      </button>
    </p>
  );

  if (noPhoto)
    return (
      <div ref={topRef} className="scroll-mt-24">
        <Steps labels={["Preguntas", "Tu paleta"]} current={noPhotoReady ? 1 : 0} />
        {backToResult}
        <Panel data-reveal className="max-w-3xl">
          <h2 className="text-[1.9rem] leading-tight">Test sin foto</h2>
          <p className="mt-2 max-w-[60ch] text-mute">
            Responde cinco preguntas. Sin foto el resultado es una estimación menos precisa: tu asesora lo confirma en el
            taller con telas reales.
          </p>
          {/* Una sola columna: cada etiqueta en una línea y los campos alineados uno bajo otro (en dos
              columnas, las etiquetas largas bajaban sus campos y la fila quedaba chueca). */}
          <div className="mt-6 grid max-w-xl grid-cols-1 gap-5">
            <Ask id="np-skin" label="Tu piel (sin bronceado)" value={skinTone} options={SKIN_OPTIONS} onChange={setSkinTone} />
            <Ask id="np-hair" label="Color natural de tu cabello (sin tinte)" value={hair} options={HAIR_OPTIONS} onChange={setHair} />
            <Ask id="np-eye" label="Color de tus ojos" value={eye} options={EYE_OPTIONS} onChange={setEye} />
            <Ask
              id="np-vein"
              label="Color de las venas de tu muñeca"
              hint="Míralas con luz de día, sin lámparas."
              value={vein}
              options={VEIN_OPTIONS}
              onChange={setVein}
            />
            <Ask
              id="np-metal"
              label="Joyas que te iluminan la cara"
              hint="Piensa en aretes o collares cerca del rostro."
              value={metal}
              options={METAL_OPTIONS}
              onChange={setMetal}
            />
          </div>
          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-6">
            <Button onClick={finishNoPhoto} disabled={!noPhotoReady}>
              Ver mi paleta
            </Button>
            <Button variant="ghost" onClick={() => setNoPhoto(false)}>
              <Camera aria-hidden size={17} /> Prefiero usar mi foto
            </Button>
            {!noPhotoReady && <p className="w-full text-sm text-mute">Responde las cinco preguntas para ver tu paleta.</p>}
          </div>
        </Panel>
      </div>
    );

  const issues = analysis?.checks.filter((c) => c.level > 0) ?? [];

  return (
    <div ref={topRef} className="scroll-mt-24">
      <Steps current={step} />
      {backToResult}

      <div data-reveal-items className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Columna de captura: consejos, consentimiento y botones juntos, para que se vean sin bajar. */}
        <div>
          <Panel>
            {lostPhoto && stage === "idle" && (
              <p role="status" className="mb-5 rounded-[4px] border border-line bg-blush px-4 py-3 text-[0.95rem]">
                Recargaste la página. Por tu privacidad tu foto no se guarda: vuelve a tomarla o subirla. Tus respuestas
                se mantienen.
              </p>
            )}
            <h2 className="text-xl">Antes de tomar la foto</h2>
            <ul className="mt-3 space-y-1.5 text-[0.95rem] text-mute">
              {TIPS.map((t) => (
                <li key={t} className="flex gap-2.5">
                  <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-wine" />
                  {t}
                </li>
              ))}
            </ul>
            <label className="mt-5 flex items-start gap-3 border-t border-line pt-5 text-[0.95rem]">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 size-4 shrink-0"
              />
              <span>
                Acepto que mi foto se analice en este dispositivo. La foto no sale de mi celular: no se sube a la nube
                ni se guarda. Mis datos están protegidos por la Ley N.&#8288;°&nbsp;29733.{" "}
                <Link href="/privacidad" className="text-wine underline underline-offset-2">
                  Ver política de privacidad
                </Link>
              </span>
            </label>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button onClick={openCamera} disabled={!consent}>
                <Camera aria-hidden size={18} /> Abrir cámara
              </Button>
              <label
                className={`${btn("line")} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wine ${
                  consent ? "" : "pointer-events-none opacity-45"
                }`}
              >
                <ImageUp aria-hidden size={18} /> Subir foto
                <input
                  type="file"
                  accept={PHOTO_ACCEPT}
                  className="sr-only"
                  disabled={!consent}
                  onChange={(e) => {
                    onFile(e.target.files?.[0]);
                    e.target.value = ""; // permite volver a elegir la misma foto
                  }}
                />
              </label>
            </div>
            <p className="mt-3 text-sm text-mute">
              {consent ? `La foto puede ser ${PHOTO_FORMATS}.` : "Marca la casilla para abrir la cámara o subir tu foto."}
            </p>
            {msg && (
              <p role="alert" className="mt-3 text-sm text-bad">
                {msg}
              </p>
            )}
            <p className="mt-5 border-t border-line pt-4 text-sm text-mute">
              ¿Prefieres no usar una foto?{" "}
              <button type="button" onClick={startNoPhoto} className="font-medium text-wine underline underline-offset-2">
                Haz el test sin foto
              </button>
              , solo con preguntas.
            </p>
          </Panel>
        </div>

        {/* Columna de visor, revisión de la foto, preguntas y colores */}
        <div className="space-y-5">
          <div
            ref={viewerRef}
            className={`relative mx-auto aspect-[3/4] w-full max-w-[380px] overflow-hidden rounded-3xl bg-ink ${
              stage === "idle" ? "hidden lg:block" : ""
            }`}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full -scale-x-100 object-cover ${stage === "camera" ? "" : "hidden"}`}
            />
            <canvas ref={canvasRef} className={`h-full w-full object-cover ${stage === "photo" ? "" : "hidden"}`} />
            {stage === "idle" && (
              <p className="absolute inset-x-8 bottom-8 text-center text-sm text-on-wine-mute">
                Tu cámara o tu foto aparecerán aquí.
              </p>
            )}
            {analysis?.spots?.length ? (
              /* La IA mide tu rostro: malla, contorno y zonas donde se midió la piel (mismo marco 480×640). */
              <FaceScan analysis={analysis} />
            ) : (
              /* Óvalo guía para encuadrar el rostro. */
              <div
                aria-hidden
                className="pointer-events-none absolute top-[14%] left-1/2 h-[66%] w-[48%] -translate-x-1/2 rounded-[50%] border-2 border-dashed border-white/80 shadow-[0_0_0_999px_#0000004d]"
              />
            )}
            {analyzing && (
              <div role="status" className="absolute inset-x-0 top-4 flex justify-center">
                <span className="inline-flex items-center gap-2 rounded-[3px] bg-card/90 px-4 py-1.5 text-sm shadow-sm">
                  <Loader2 aria-hidden size={16} className="animate-spin text-wine" /> Buscando tu rostro…
                </span>
              </div>
            )}
            {stage !== "idle" && (
              <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
                {stage === "camera" && (
                  <Button variant="light" onClick={snap}>
                    Tomar foto
                  </Button>
                )}
                {stage === "photo" && (
                  <Button variant="light" onClick={reset}>
                    <RotateCcw aria-hidden size={17} /> Repetir
                  </Button>
                )}
              </div>
            )}
          </div>

          {analysis && (
            <Panel>
              {/* Solo lo que hay que corregir; si todo está bien, una línea. */}
              <h2 className="flex items-center gap-2 text-xl">
                {analysis.ok ? (
                  <Check aria-hidden size={20} className="text-ok" />
                ) : (
                  <X aria-hidden size={20} className="text-bad" />
                )}
                {analysis.ok ? "Foto lista" : "Hay que repetir la foto"}
              </h2>
              {analysis.ok && analysis.spots?.length ? (
                <p className="mt-1 text-sm text-mute">
                  Medimos tu piel en {analysis.spots.length} puntos de las mejillas y la frente (los círculos sobre tu
                  foto).
                </p>
              ) : null}
              {issues.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {issues.map((c) => {
                    const Icon = c.level === 1 ? CircleAlert : X;
                    return (
                      <li key={c.text} className="flex items-start gap-2.5 text-[0.95rem]">
                        <Icon aria-hidden size={18} className={`mt-0.5 shrink-0 ${c.level === 1 ? "text-warn" : "text-bad"}`} />
                        <span>{c.text}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {!analysis.ok && (
                <p className="mt-3 text-sm text-mute">Toca «Repetir» sobre la foto o sube otra.</p>
              )}

              {analysis.ok && (
                <div className="mt-6 border-t border-line pt-5">
                  <h3 className="text-lg">Tres preguntas sobre ti</h3>
                  {/* Campos alineados abajo: si una etiqueta ocupa dos líneas, los selectores siguen en fila. */}
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
                    <Ask id="skin" label="Tu piel (sin bronceado)" value={skinTone} options={SKIN_OPTIONS} onChange={setSkinTone} />
                    <Ask id="hair" label="Color natural de tu cabello (sin tinte)" value={hair} options={HAIR_OPTIONS} onChange={setHair} />
                    <Ask id="eye" label="Color de tus ojos" value={eye} options={EYE_OPTIONS} onChange={setEye} />
                  </div>

                  {analysis.face && (
                    <div className="mt-6 border-t border-line pt-5">
                      <DrapeCompare
                        key={shot}
                        getSrc={getSrc}
                        face={analysis.face}
                        answers={drapes}
                        onAnswer={(id, v) => setDrapes((d) => ({ ...d, [id]: v }))}
                      />
                    </div>
                  )}

                  <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button onClick={finish} disabled={!ready}>
                      Ver mi paleta
                    </Button>
                    {!ready && (
                      <p className="text-sm text-mute">
                        {!answered ? "Responde las tres preguntas" : `Compara los ${DRAPES.length} pares de colores`}
                        {!answered && !drapesDone ? ` y compara los ${DRAPES.length} pares de colores` : ""}.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

/** Una pregunta de opción única con su etiqueta visible. */
function Ask<T extends string>({
  id,
  label,
  hint,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  /** Una ayuda corta bajo el campo. */
  hint?: string;
  value: T | "";
  options: readonly { id: T; name: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Select
        id={id}
        value={value}
        options={options.map((o) => ({ value: o.id, label: o.name }))}
        onChange={(v) => onChange(v as T)}
        describedBy={hint ? `${id}-hint` : undefined}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-mute">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Pasos del test; en el celular solo se lee el nombre del paso actual. */
function Steps({ current, labels = STEPS }: { current: number; labels?: string[] }) {
  return (
    <ol aria-label="Pasos del test" data-reveal-items className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm sm:gap-x-3">
      {labels.map((s, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <li key={s} aria-current={on ? "step" : undefined} className="flex items-center gap-2 sm:gap-3">
            {i > 0 && <span aria-hidden className={`h-px w-4 sm:w-8 ${done || on ? "bg-wine/50" : "bg-line"}`} />}
            <span
              className={`tabular flex size-7 shrink-0 items-center justify-center rounded-[2px] text-[0.8rem] ${
                done
                  ? "bg-wine text-on-wine"
                  : on
                    ? "border-2 border-wine font-medium text-wine"
                    : "border border-line text-mute"
              }`}
            >
              {done ? <Check aria-hidden size={14} /> : i + 1}
            </span>
            <span className={`${on ? "font-medium text-ink" : "sr-only text-mute sm:not-sr-only"}`}>
              {s}
              {done && <span className="sr-only"> (listo)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function SeasonResult({ onRetake }: { onRetake?: () => void }) {
  const router = useRouter();
  const { season, skin, hair, silhouette, setResult, setOutfit } = useLliw();
  if (!season || !skin) return null;
  const P = SEASONS[season];
  const tone = skin.lean ? `neutro, tirando a ${skin.lean}` : skin.undertone;
  const metal = P.metal === "oro" ? "dorados" : "plateados";
  const swap = () => skin.near && setResult(skin.near, { ...skin, near: season }, hair);
  const see3d = () => {
    setOutfit(() => designLook(silhouette));
    router.push(PROBADOR_3D_MEDIDA);
  };
  return (
    <section className="overflow-hidden rounded-3xl border border-line bg-card">
      {/* Jerarquía: primero la estación (lo que vino a saber), luego el porqué (su piel), en segundo plano. En dos
          columnas solo desde 1024 px: en una tablet la del tono de piel dejaba al título en ~170 px y la palabra
          de la estación se partía. */}
      <div className="grid grid-cols-1 gap-6 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-10">
        <div>
          <h2 className="text-[clamp(2.3rem,5vw,3.6rem)] leading-none">Tu paleta es {season}</h2>
          <p className="mt-3 max-w-[46ch] text-[1.05rem] text-mute">
            Estos son los colores que más te favorecen. En accesorios, mejor {metal}.
          </p>
          {skin.noPhoto && (
            <p className="mt-4 max-w-[60ch] rounded-[4px] border border-line bg-blush px-4 py-3 text-[0.95rem]">
              Hiciste el test sin foto, así que es una estimación con tus respuestas. Tu asesora la confirma en el
              taller con telas reales; si quieres más precisión, repite el test con tu foto.
            </p>
          )}
          {skin.near && (
            <div className="mt-4 rounded-2xl bg-blush px-4 py-3 text-[0.95rem]">
              <p>
                Quedaste cerca de <span className="font-medium">{skin.near}</span>: tienes rasgos de las dos. Tu
                asesora lo define en el taller con telas reales.
              </p>
              <button
                type="button"
                onClick={swap}
                className="mt-1 font-medium text-wine underline underline-offset-4 hover:text-wine-deep"
              >
                Usar {skin.near} como mi paleta
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-4 border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
          <span className="weave pinked h-24 w-20 shrink-0" style={{ backgroundColor: skin.hex }} aria-hidden />
          <div>
            <p className="text-sm text-mute">{skin.noPhoto ? "Tu tono de piel, según tu respuesta" : "Tu tono de piel"}</p>
            <p className="text-lg font-medium">Piel {skin.depth}</p>
            <p className="text-sm text-mute">
              Subtono {tone}
              {skin.contrast ? `, contraste ${skin.contrast}` : ""}
            </p>
          </div>
        </div>
      </div>
      {/* El momento del resultado: la paleta llega como un muestrario de telas que se abre en abanico. */}
      <div className="border-t border-line px-4 pt-10 pb-8 sm:px-10">
        <PaletteFan colors={P.colors} metal={P.metal === "oro" ? "oro" : "plata"} />
      </div>
      <div className="border-t border-line p-6 sm:p-10">
        <p>
          <span className="font-medium">Mejor evita:</span> {P.avoid.join(", ")}.
        </p>
        <p className="mt-2">
          Para un conjunto sastre, prueba el blazer en {P.colors[0].name.toLowerCase()}, la blusa en{" "}
          {P.colors[7].name.toLowerCase()} y el pantalón en {P.colors[6].name.toLowerCase()}.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/probador">Ver prendas que van con mi paleta</ButtonLink>
          <Button variant="line" onClick={see3d}>
            Ver ese conjunto en 3D
          </Button>
          {onRetake && (
            <Button variant="ghost" onClick={onRetake}>
              <RotateCcw aria-hidden size={17} /> Repetir el test
            </Button>
          )}
        </div>
        <p className="mt-6 max-w-[70ch] text-sm text-mute">
          Es una estimación hecha con tu foto, tus respuestas y la comparación de colores. Tu asesora Lliw la confirma en
          el taller con luz controlada y telas reales.
        </p>
      </div>
    </section>
  );
}
