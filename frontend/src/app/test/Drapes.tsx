"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui";
import type { Face } from "@/lib/color/analysis";
import { DRAPES, type DrapeFill, type DrapeId } from "@/lib/data";

const OUT_W = 300;
const OUT_H = 400;
/** Se dibuja al doble de resolución: en pantallas de alta densidad la tela y el rostro se ven nítidos. */
const SCALE = 2;
/**
 * Ancho aproximado de cada diente del canto picado (px del lienzo); el alto es la mitad, a 45° como el
 * `.pinked` de la web. Se ajusta para que entre un número entero de dientes y el borde quede parejo.
 */
const TOOTH = 12;

/** Trama de sarga (la misma de `.weave` en la web): la tela se ve tejida y no pintada. */
function weavePattern(ctx: CanvasRenderingContext2D) {
  const t = document.createElement("canvas");
  t.width = t.height = 10;
  const c = t.getContext("2d");
  if (!c) return null;
  c.lineWidth = 1;
  c.strokeStyle = "rgba(255,255,255,0.07)";
  for (let i = -10; i <= 20; i += 4) {
    c.beginPath();
    c.moveTo(i, 10);
    c.lineTo(i + 10, 0);
    c.stroke();
  }
  c.strokeStyle = "rgba(0,0,0,0.05)";
  for (let i = -10; i <= 20; i += 5) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i + 10, 10);
    c.stroke();
  }
  return ctx.createPattern(t, "repeat");
}

/**
 * La foto recortada al rostro con una muestra de tela debajo, de lado a lado: tapa la ropa de la foto y
 * deja ver cómo ese color ilumina (o apaga) la cara.
 */
function DrapeCanvas({ getSrc, face, fill }: { getSrc: () => HTMLCanvasElement | null; face: Face; fill: DrapeFill }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const out = ref.current;
    const src = getSrc();
    if (!out || !src) return;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    const fh = Math.max(1, face.chin - face.top);
    // Recorte 3:4 con la cara arriba y espacio para la tela abajo. Si la foto termina antes (rostro
    // muy cerca), la tela sigue debajo de la foto: no tapa la cara.
    // Con el rostro muy cerca (no entra el recorte) se usa todo el ancho de la foto y la tela tapa
    // solo la parte de abajo.
    // (Recorte justo: en el celular cada miniatura mide ~150 px y la cara tiene que verse grande.)
    let ch = Math.max(face.w * 1.7 * (4 / 3), fh * 1.65);
    let cw = (ch * 3) / 4;
    const close = cw > src.width;
    if (close) {
      cw = src.width;
      ch = (cw * 4) / 3;
    }
    const sx = Math.min(Math.max(0, face.cx - cw / 2), src.width - cw);
    const sy = close
      ? Math.max(0, Math.min(face.top - fh * 0.22, src.height - ch))
      : Math.max(0, face.top - fh * 0.22);
    out.width = OUT_W * SCALE;
    out.height = OUT_H * SCALE;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.imageSmoothingQuality = "high";
    const k = OUT_W / cw;
    ctx.fillStyle = "#e9e1dd";
    ctx.fillRect(0, 0, OUT_W, OUT_H);
    ctx.drawImage(src, -sx * k, -sy * k, src.width * k, src.height * k);

    const photoBottom = (src.height - sy) * k;
    // Base del cuello (tapa el cuello de la camisa); al menos un 18 % de tela a la vista.
    const base = Math.min((face.chin - sy) * k + fh * k * 0.14, photoBottom - 4, OUT_H * 0.82);

    // Rectángulo de lado a lado con el canto picado hacia la cara (los dientes de las telas de la web).
    // Sin curvas ni volumen: sobre una foto plana, la capa con forma de hombros se veía deforme. Los
    // dientes son chicos y sin contorno para que el borde no llame más la atención que la piel.
    const teeth = Math.round(OUT_W / TOOTH);
    const step = OUT_W / teeth;
    const cloth = new Path2D();
    cloth.moveTo(0, base);
    for (let i = 0; i < teeth; i++) {
      cloth.lineTo((i + 0.5) * step, base - step / 2);
      cloth.lineTo((i + 1) * step, base);
    }
    cloth.lineTo(OUT_W, OUT_H);
    cloth.lineTo(0, OUT_H);
    cloth.closePath();

    // Una sombra suave alrededor de los dientes: la tela se apoya sobre la foto, no está recortada encima.
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 1;
    if (fill.stops) {
      // El brillo del metal cruza la tela en diagonal, como un satén.
      const g = ctx.createLinearGradient(0, base, OUT_W, OUT_H);
      fill.stops.forEach((c, i) => g.addColorStop(i / (fill.stops!.length - 1), c));
      ctx.fillStyle = g;
    } else ctx.fillStyle = fill.hex;
    ctx.fill(cloth);
    ctx.restore();

    ctx.save();
    ctx.clip(cloth);
    // Junto a la cara la tela queda en su color tal cual (es lo que se compara); solo se apaga un poco abajo.
    const fall = ctx.createLinearGradient(0, base, 0, OUT_H);
    fall.addColorStop(0, "rgba(0,0,0,0)");
    fall.addColorStop(1, "rgba(0,0,0,0.1)");
    ctx.fillStyle = fall;
    ctx.fillRect(0, 0, OUT_W, OUT_H);
    // Trama de la tela.
    const weave = weavePattern(ctx);
    if (weave) {
      ctx.fillStyle = weave;
      ctx.fillRect(0, 0, OUT_W, OUT_H);
    }
    ctx.restore();
  }, [getSrc, face, fill]);
  return <canvas ref={ref} width={OUT_W} height={OUT_H} className="block aspect-[3/4] w-full rounded-xl bg-ink" />;
}

/**
 * Comparación de a dos sobre la foto. La opción cálida (o viva) cambia de lado en cada par para no
 * premiar siempre el mismo lado.
 */
export function DrapeCompare({
  getSrc,
  face,
  answers,
  onAnswer,
}: {
  getSrc: () => HTMLCanvasElement | null;
  face: Face;
  answers: Partial<Record<DrapeId, number>>;
  onAnswer: (id: DrapeId, v: number) => void;
}) {
  const [i, setI] = useState(0);
  const p = DRAPES[i];
  const flip = i % 2 === 1;
  const sides: [DrapeFill, number][] = flip
    ? [
        [p.b, -1],
        [p.a, 1],
      ]
    : [
        [p.a, 1],
        [p.b, -1],
      ];
  const choose = (v: number) => {
    onAnswer(p.id, v);
    if (i < DRAPES.length - 1) setI(i + 1);
  };

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg">Compara colores sobre tu foto</h3>
        <span className="tabular shrink-0 text-sm text-mute">
          {i + 1} de {DRAPES.length}
        </span>
      </div>
      <p className="mt-1 text-sm text-mute">
        Mira tu cara, no la tela: elige con cuál se ve más luminosa, con la piel más pareja y menos sombras bajo los
        ojos.
      </p>
      <p className="mt-4 font-medium">{p.title}</p>
      {/* En el celular las miniaturas usan también el margen del panel, para que la cara se vea más grande. */}
      <div className="-mx-3 mt-2 grid grid-cols-2 gap-2 sm:mx-0 sm:gap-3">
        {sides.map(([f, v]) => {
          const on = answers[p.id] === v;
          return (
            <button
              key={f.name}
              type="button"
              onClick={() => choose(v)}
              aria-pressed={on}
              className={`rounded-2xl border-2 p-1 text-left sm:p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-wine ${
                on ? "border-wine bg-blush" : "border-transparent hover:border-line"
              }`}
            >
              <DrapeCanvas getSrc={getSrc} face={face} fill={f} />
              <span className="block px-1 pt-1.5 text-[0.95rem]">{f.name}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant={answers[p.id] === 0 ? "line" : "ghost"}
          aria-pressed={answers[p.id] === 0}
          onClick={() => choose(0)}
        >
          No veo diferencia
        </Button>
        {i > 0 && (
          <Button variant="ghost" onClick={() => setI(i - 1)}>
            <ChevronLeft aria-hidden size={17} /> Anterior
          </Button>
        )}
        <span className="ml-auto flex gap-1.5" aria-hidden>
          {DRAPES.map((d, j) => (
            <button
              key={d.id}
              type="button"
              tabIndex={-1}
              onClick={() => setI(j)}
              className={`size-2.5 rounded-[1px] ${j === i ? "bg-wine" : answers[d.id] !== undefined ? "bg-wine/40" : "bg-line"}`}
            />
          ))}
        </span>
      </div>
    </div>
  );
}
