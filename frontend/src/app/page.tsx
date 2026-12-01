import { MessageCircle } from "lucide-react";
import { InkStatement } from "@/components/InkStatement";
import { AmigasLliw } from "@/components/home/AmigasLliw";
import { CatalogStrip } from "@/components/home/CatalogStrip";
import { ColorCampaign } from "@/components/home/ColorCampaign";
import { Hero } from "@/components/home/Hero";
import { Journey } from "@/components/home/Journey";
import { btn } from "@/components/ui";
import { whatsappLink } from "@/lib/look";

const ORDER_STEPS = [
  { title: "Cotiza tu look", text: "Arma tu look en el probador y envíalo por WhatsApp. Te respondemos con el precio según la tela." },
  { title: "Ven al taller", text: "Tomamos tus medidas y eliges la tela con tu asesora." },
  { title: "Prueba de calce", text: "Ajustamos la prenda a tu cuerpo. Si hace falta, un segundo ajuste no tiene costo." },
  { title: "Tu prenda, a tu medida", text: "Queda lista con tus medidas y la tela que elegiste." },
];

export default function Home() {
  return (
    <>
      <Hero />
      {/* Campaña de lanzamiento: el test gratis como puerta de entrada, con el descuento de bienvenida. */}
      <ColorCampaign />
      <Journey />

      {/* El momento de la portada: la frase se enfoca palabra por palabra con el scroll y, antes de cada clave,
          se abre una cápsula con lo que nombra (las tres herramientas del sitio). */}
      <section aria-label="Cómo trabajamos" className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 sm:pt-36">
        <InkStatement
          text="La tecnología propone y una experta valida cada detalle: tu color, tu silueta y tus medidas se confirman en el taller, con telas reales."
          keys={["color", "silueta", "medidas"]}
          className="max-w-[24ch] font-display text-[clamp(2rem,5vw,4rem)] leading-[1.08]"
        />
      </section>

      <CatalogStrip />

      {/* Programa de referidos: banda de color de lado a lado. */}
      <AmigasLliw />

      {/* El taller: la tela azul presidencial lleva la cita; al lado, cómo sigue el pedido. */}
      <section aria-labelledby="taller-visita" className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 sm:pt-32">
        <div className="grid grid-cols-1 overflow-hidden rounded-[4px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* La tela azul se desenrolla y su texto aparece encima, en orden. */}
          <div data-reveal="unroll" className="weave bg-fab-azul px-6 py-10 text-on-wine sm:px-10 sm:py-14">
            <h2 id="taller-visita" data-reveal="title" className="text-[clamp(2.1rem,4.4vw,3.4rem)] text-on-wine">
              Te esperamos en el taller
            </h2>
            <p data-reveal className="mt-4 max-w-[36ch] text-[1.05rem] text-on-azul-mute">
              Stand 26 B, segundo piso del Centro Comercial El Virrey, Trujillo. Escríbenos y agenda tu cita para medidas
              y prueba.
            </p>
            <a
              href={whatsappLink("Hola Lliw Collection, quiero agendar una cita en el taller.")}
              target="_blank"
              rel="noopener"
              data-reveal
              className={btn("light", "mt-8")}
            >
              <MessageCircle aria-hidden size={18} /> Agendar por WhatsApp
            </a>
          </div>
          <div className="bg-card px-6 py-10 sm:px-10 sm:py-14">
            <h3 data-reveal="title" className="text-[1.9rem] leading-tight">
              Cómo sigue tu pedido
            </h3>
            <p data-reveal className="mt-2 text-sm text-mute">
              Lo que ves en la web es una referencia: la talla final se toma en el taller.
            </p>
            <ol data-reveal-items className="mt-6 space-y-5">
              {ORDER_STEPS.map((s, i) => (
                <li key={s.title} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
                  <span aria-hidden className="tabular font-display text-2xl leading-none text-wine">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-medium">{s.title}</p>
                    <p className="mt-0.5 text-[0.95rem] text-mute">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}
