import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SEASONS, SILHOUETTES, type SilhouetteKey } from "@/lib/data";
import { Seam, Stitched } from "./Stitched";

/** Paso 1: una tira de cada estación, como las muestras de un muestrario. */
function ColorVisual() {
  return (
    <div className="grid grid-cols-4 gap-1.5" aria-hidden>
      {(Object.keys(SEASONS) as (keyof typeof SEASONS)[]).map((s) => (
        <div key={s} className="grid grid-rows-3 gap-1">
          {SEASONS[s].colors.slice(0, 3).map((c) => (
            <span key={c.hex} className="weave pinked block h-9" style={{ backgroundColor: c.hex }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Paso 2: las cinco siluetas del maniquí. */
function CutVisual() {
  return (
    // Todas a la misma estatura, la que deja el ancho de la columna (hasta 112 px): con alto fijo se salían
    // de una columna angosta. 0.477 = (1/5 del ancho) × (800/335, la figura más ancha).
    <div className="@container" aria-hidden>
      <div className="flex h-[min(7rem,calc((100cqw-1rem)*0.477))] items-end justify-between gap-1">
        {(Object.keys(SILHOUETTES) as SilhouetteKey[]).map((k) => (
          <Image key={k} src={`/siluetas/${k}.webp`} alt="" width={330} height={800} className="h-full w-auto" />
        ))}
      </div>
    </div>
  );
}

/** Paso 3: prendas del taller, terminadas. */
function MadeVisual() {
  return (
    <div className="grid grid-cols-3 gap-2" aria-hidden>
      {["val-azul", "mila-negro", "nala-blanco"].map((id) => (
        <div key={id} className="aspect-[3/4] rounded-[3px] bg-paper-deep p-1.5">
          <Image src={`/garments/catalogo/${id}.webp`} alt="" width={120} height={160} className="h-full w-full object-contain" />
        </div>
      ))}
    </div>
  );
}

const STEPS = [
  {
    href: "/test",
    title: "Descubre tu color",
    text: "Un test gratis con tu foto y tres preguntas te ubica en tu estación y te da tu paleta. La foto se analiza en tu celular.",
    action: "Hacer el test",
    Visual: ColorVisual,
  },
  {
    href: "/estilo",
    title: "Diseña tu prenda",
    text: "Elige tu silueta, mira qué blazer y qué pantalón te favorecen y pruébate el look en tu foto o en un maniquí 3D.",
    action: "Ver cortes para mí",
    Visual: CutVisual,
  },
  {
    href: "/probador",
    title: "Confección y prueba",
    text: "Cotizas por WhatsApp, tu asesora valida color y medidas en el taller y confeccionamos tu prenda con prueba de calce.",
    action: "Armar mi look",
    Visual: MadeVisual,
  },
];

/**
 * La Asesoría Lliw en tres pasos: cada uno lleva a su página. Los pasos están unidos por costuras: al
 * llegar a cada uno, una aguja cose la de arriba y el paso aparece a su paso.
 */
export function Journey() {
  return (
    <section aria-labelledby="pasos" className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 sm:pt-32">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2 id="pasos" data-reveal="title" className="text-[clamp(2.1rem,4.4vw,3.4rem)]">
            Asesoría Lliw, en tres pasos
          </h2>
          <p data-reveal className="mt-4 max-w-[38ch] text-mute">
            La inteligencia artificial te orienta en casa y una asesora lo confirma contigo en el taller.
          </p>
        </div>
        <Stitched>
          <ol>
            {STEPS.map((s, i) => (
              <li
                key={s.href}
                data-stitch
                // Entre 1024 y 1279 px la columna de pasos es angosta: la imagen se achica para que el texto no
                // quede en renglones de ~30 letras.
                className="group relative grid grid-cols-1 gap-5 py-8 sm:grid-cols-[3rem_minmax(0,1fr)_minmax(0,15rem)] sm:gap-6 lg:grid-cols-[3rem_minmax(0,1fr)_minmax(0,12rem)] xl:grid-cols-[3rem_minmax(0,1fr)_minmax(0,15rem)]"
              >
                <Seam />
                <span data-stitch-in aria-hidden className="tabular font-display text-3xl text-wine">
                  {i + 1}
                </span>
                <div>
                  <h3 data-stitch-in className="text-[1.9rem] leading-tight">
                    {s.title}
                  </h3>
                  <p data-stitch-in className="mt-2 max-w-[46ch] text-mute">
                    {s.text}
                  </p>
                  {/* La entrada mueve la caja de afuera: el enlace tiene su propia transición al presionarlo. */}
                  <div data-stitch-in className="mt-4">
                    <Link
                      href={s.href}
                      className="press inline-flex min-h-11 items-center gap-2 font-medium text-wine underline-offset-4 hover:underline"
                    >
                      {s.action}
                      <ArrowRight aria-hidden size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                  </div>
                </div>
                <div data-stitch-in>
                  <s.Visual />
                </div>
              </li>
            ))}
          </ol>
          {/* La última costura, que cierra el tercer paso. */}
          <div data-stitch aria-hidden className="relative">
            <Seam />
          </div>
        </Stitched>
      </div>
    </section>
  );
}
