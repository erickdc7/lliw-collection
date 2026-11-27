"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, CircleAlert, ImageUp, Loader2, RotateCcw, X } from "lucide-react";
import { Button, ButtonLink, Label, Panel } from "@/components/ui";
import { HAIR_OPTIONS, SEASONS } from "@/lib/data";
import { analyzeFace, drawCover, type Analysis } from "@/lib/color";
import { analyzeMesh, classifySeason } from "@/lib/color-mesh";
import { faceLandmarker } from "@/lib/vision";
import { useLliw } from "@/lib/store";

type Stage = "idle" | "camera" | "photo";

const TIPS = [
  "Luz natural de frente, junto a una ventana, sin sol directo.",
  "Rostro sin maquillaje ni filtros.",
  "Cabello recogido y fondo neutro y liso.",
  "Mira de frente y deja el rostro dentro del óvalo.",
  "Sin lentes ni gorra, con el celular firme.",
];

export function ColorTest() {
  const [consent, setConsent] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [msg, setMsg] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [vein, setVein] = useState(0);
  const [metal, setMetal] = useState(0);
  const [hair, setHair] = useState(HAIR_OPTIONS[0].hex);
  const [showResult, setShowResult] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const { season, skin, setResult } = useLliw();

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(() => stop, []);

  const ctx = () => canvasRef.current!.getContext("2d", { willReadFrequently: true })!;

  /** Analiza con la malla facial de MediaPipe; si no carga (sin WebGL/WASM), usa el óvalo. */
  const run = async () => {
    setShowResult(false);
    setAnalysis(null);
    setAnalyzing(true);
    try {
      const fl = await faceLandmarker();
      const res = fl.detect(canvasRef.current!);
      setAnalysis(analyzeMesh(ctx(), res.faceLandmarks));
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
    drawCover(ctx(), v, v.videoWidth, v.videoHeight);
    stop();
    setStage("photo");
    run();
  };

  const onFile = (f?: File) => {
    if (!f) return;
    const im = new Image();
    im.onload = () => {
      stop();
      drawCover(ctx(), im, im.naturalWidth, im.naturalHeight);
      URL.revokeObjectURL(im.src);
      setStage("photo");
      run();
    };
    im.onerror = () => setMsg("No se pudo leer la imagen. Prueba con un archivo JPG o PNG.");
    im.src = URL.createObjectURL(f);
  };

  const reset = () => {
    setAnalysis(null);
    setShowResult(false);
    void openCamera();
  };

  const finish = () => {
    if (!analysis?.skin) return;
    const r = classifySeason(analysis.skin, vein, metal, hair, analysis.eye);
    setResult(r.season, r.result, hair);
    setShowResult(true);
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const P = season ? SEASONS[season] : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Columna de captura */}
      <div className="space-y-5">
        <Panel>
          <h2 className="text-xl">Antes de tomar la foto</h2>
          <ul className="mt-3 space-y-2 text-[0.95rem] text-mute">
            {TIPS.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-wine" />
                {t}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel>
          <label className="flex items-start gap-3 text-[0.95rem]">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                // Precarga el modelo mientras se toma la foto.
                if (e.target.checked) faceLandmarker().catch(() => {});
              }}
              className="mt-1 size-4 shrink-0"
            />
            <span>
              Acepto que mi foto se analice en este dispositivo. Lliw Collection no la sube ni la guarda (Ley N.º
              29733).
            </span>
          </label>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={openCamera} disabled={!consent}>
              <Camera aria-hidden size={18} /> Abrir cámara
            </Button>
            <label
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border border-wine/35 px-5 py-2.5 text-[0.95rem] font-medium text-wine transition-colors hover:border-wine hover:bg-blush has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wine ${
                consent ? "" : "pointer-events-none opacity-45"
              }`}
            >
              <ImageUp aria-hidden size={18} /> Subir foto
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={!consent}
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
          </div>
          {msg && <p className="mt-3 text-sm text-bad">{msg}</p>}
        </Panel>
      </div>

      {/* Columna de visor y resultado */}
      <div className="space-y-5">
        <div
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
            /* Zonas donde se midió la piel, sobre la foto (mismo marco 480×640 que el lienzo). */
            <svg
              viewBox="0 0 480 640"
              preserveAspectRatio="xMidYMid slice"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden
            >
              {analysis.spots.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={p.r + 3} fill={p.hex} stroke="#fff" strokeWidth={2} />
              ))}
            </svg>
          ) : (
            /* Óvalo guía para encuadrar el rostro. */
            <div
              aria-hidden
              className="pointer-events-none absolute top-[14%] left-1/2 h-[66%] w-[48%] -translate-x-1/2 rounded-[50%] border-2 border-dashed border-white/80 shadow-[0_0_0_999px_#0000004d]"
            />
          )}
          {analyzing && (
            <div role="status" className="absolute inset-x-0 top-4 flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-card/90 px-4 py-1.5 text-sm shadow-sm">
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
            <h2 className="text-xl">Control de calidad</h2>
            {analysis.method === "malla" && analysis.spots?.length ? (
              <p className="mt-1 text-sm text-mute">
                Medimos tu piel en {analysis.spots.length} puntos de las mejillas y la frente (los círculos sobre tu
                foto), lejos de cejas, labios y sombras.
              </p>
            ) : null}
            <ul className="mt-3 space-y-2">
              {analysis.checks.map((c) => {
                const Icon = c.level === 0 ? Check : c.level === 1 ? CircleAlert : X;
                const tone = ["text-ok", "text-warn", "text-bad"][c.level];
                return (
                  <li key={c.text} className="flex items-start gap-2.5 text-[0.95rem]">
                    <Icon aria-hidden size={18} className={`mt-0.5 shrink-0 ${tone}`} />
                    <span>{c.text}</span>
                  </li>
                );
              })}
            </ul>

            {analysis.ok && (
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="text-lg">Tres preguntas rápidas</h3>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="vein">Las venas de tu muñeca se ven…</Label>
                    <select id="vein" className="field" value={vein} onChange={(e) => setVein(+e.target.value)}>
                      <option value={0}>No estoy segura</option>
                      <option value={-1}>Azules o moradas</option>
                      <option value={1}>Verdes u oliva</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="metal">¿Qué metal te favorece?</Label>
                    <select id="metal" className="field" value={metal} onChange={(e) => setMetal(+e.target.value)}>
                      <option value={0}>Ambos o no sé</option>
                      <option value={-1}>Plata</option>
                      <option value={1}>Oro</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="hair">Color de tu cabello</Label>
                    <select id="hair" className="field" value={hair} onChange={(e) => setHair(e.target.value)}>
                      {HAIR_OPTIONS.map((h) => (
                        <option key={h.hex} value={h.hex}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <Button className="mt-5" onClick={finish}>
                  Ver mi paleta
                </Button>
              </div>
            )}
          </Panel>
        )}
      </div>

      {/* Resultado (también visible si ya hizo el test antes) */}
      {P && skin && (showResult || !analysis) && (
        <div ref={resultRef} className="scroll-mt-24 lg:col-span-2">
          <SeasonResult />
        </div>
      )}
    </div>
  );
}

export function SeasonResult() {
  const { season, skin } = useLliw();
  if (!season || !skin) return null;
  const P = SEASONS[season];
  return (
    <section className="overflow-hidden rounded-3xl border border-line bg-card">
      <div className="grid gap-8 p-6 sm:p-10 md:grid-cols-[auto_1fr] md:items-center">
        <div className="flex items-center gap-4">
          <span
            className="size-20 shrink-0 rounded-full border border-line shadow-inner"
            style={{ background: skin.hex }}
            aria-hidden
          />
          <div>
            <p className="text-sm text-mute">Tono de piel detectado</p>
            <p className="tabular text-lg font-medium">{skin.hex.toUpperCase()}</p>
            <p className="text-sm text-mute">
              L* {skin.L.toFixed(0)} · piel {skin.depth} · subtono {skin.undertone}{skin.contrast ? ` · contraste ${skin.contrast}` : ""}
            </p>
          </div>
        </div>
        <div>
          <h2 className="text-[clamp(2rem,4.5vw,3rem)]">Tu paleta es {season}</h2>
          <p className="mt-1 text-mute">
            Subtono {skin.undertone}, piel {skin.depth}{skin.contrast ? `, contraste ${skin.contrast}` : ""}. Te favorece el {P.metal}.
          </p>
        </div>
      </div>
      <ul className="grid grid-cols-4 sm:grid-cols-8">
        {P.colors.map((c) => (
          <li key={c.hex}>
            <span className="pinked block h-28 sm:h-36" style={{ background: c.hex }} />
            <p className="px-2 pt-3 text-[0.82rem] leading-tight">{c.name}</p>
            <p className="tabular px-2 pb-4 text-[0.72rem] text-mute">{c.hex}</p>
          </li>
        ))}
      </ul>
      <div className="border-t border-line p-6 sm:p-10">
        <p>
          <span className="font-medium">Mejor evita:</span> {P.avoid.join(", ")}.
        </p>
        <p className="mt-2">
          Para un conjunto sastre, prueba el blazer en {P.colors[0].name.toLowerCase()} con pantalón en{" "}
          {P.colors[6].name.toLowerCase()}.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/closet">Armar looks con mi paleta</ButtonLink>
          <ButtonLink href="/prueba" variant="line">
            Probar en mi figura
          </ButtonLink>
        </div>
        <p className="mt-6 max-w-[70ch] text-sm text-mute">
          Estimación calculada de tu foto (mediana de la piel en mejillas y frente, contraste con cabello y ojos) y tus respuestas; la luz de
          la foto la afecta. Tu asesora Lliw la confirma en el taller con luz controlada y telas reales.
        </p>
      </div>
    </section>
  );
}
