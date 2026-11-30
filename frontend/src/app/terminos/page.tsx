import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageIntro } from "@/components/ui";
import { whatsappLink } from "@/lib/look";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta(
  "Términos y condiciones",
  "Las reglas de uso de la web de Lliw Collection: test de color, probador virtual, cotizaciones, confección a medida, ajustes, código de bienvenida y reclamos.",
  "/terminos",
);

/** Fecha de la versión vigente: cámbiala cada vez que se modifiquen estos términos. */
const UPDATED = "30 de noviembre de 2026";

const linkClass = "text-wine underline underline-offset-2";

/*
 * Solo lo que el taller ya ofrece en la web (cotización por WhatsApp, medidas y prueba en el taller,
 * segundo ajuste sin costo, 10 % en la primera prenda). Sin precios, plazos ni datos inventados.
 */
const SECTIONS: { title: string; body: ReactNode[] }[] = [
  {
    title: "Quiénes somos",
    body: [
      "Lliw Collection es una sastrería femenina que confecciona prendas a medida en Trujillo. Nuestro taller está en el stand 26 B, segundo piso del Centro Comercial El Virrey, Trujillo.",
      "Al usar esta web aceptas estos términos. Si no estás de acuerdo con ellos, te pedimos no usarla.",
    ],
  },
  {
    title: "Uso de la web",
    body: [
      "El test de colorimetría, Estilo y cortes y el probador virtual son gratuitos y para uso personal.",
      "Los textos, el logo, las fotos de las prendas y los diseños de esta web son de Lliw Collection. No puedes copiarlos ni usarlos con fines comerciales sin nuestra autorización.",
      "No está permitido usar la web para fines ilícitos ni intentar dañarla o interferir con su funcionamiento.",
    ],
  },
  {
    title: "Test de colorimetría",
    body: [
      "El resultado del test (tu estación y tu paleta) es una orientación, no un diagnóstico profesional. Depende de la luz, la cámara y tus respuestas, y puede variar entre una foto y otra.",
      "Tu asesora lo confirma en el taller con telas reales. Si prefieres no usar una foto, puedes hacer el test solo con preguntas.",
    ],
  },
  {
    title: "Estilo y cortes y probador virtual",
    body: [
      "Las recomendaciones según tu silueta, el maniquí 3D y la prueba en tu foto son referenciales. La imagen que genera la inteligencia artificial es una simulación aproximada: el color, la caída y el calce de la prenda real pueden ser distintos.",
      "El maniquí 3D es de referencia (1,65 m de estatura) y no representa tus medidas. La prenda se confecciona con las medidas que tomamos en el taller.",
      "Sube solo fotos tuyas o de personas que te hayan dado su permiso.",
    ],
  },
  {
    title: "Cotizaciones y pedidos",
    body: [
      "Las cotizaciones se hacen por WhatsApp. El precio depende del modelo y de la tela que elijas.",
      "Un pedido queda confirmado cuando acordamos contigo, por WhatsApp o en el taller, el modelo, la tela, el precio y la fecha de entrega.",
    ],
  },
  {
    title: "Medidas, prueba de calce y ajustes",
    body: [
      "Las medidas, la elección de la tela, la prueba de calce y los ajustes se hacen en el taller, en persona. La primera asesoría puede hacerse por videollamada.",
      "Si después de la prueba de calce la prenda necesita un segundo ajuste, no tiene costo.",
    ],
  },
  {
    title: "Colores en pantalla",
    body: [
      "Los colores que ves en la web pueden verse distintos según la pantalla y su brillo. El color final es el de la tela real, que eliges en el taller.",
    ],
  },
  {
    title: "Prendas a medida, cambios y garantía",
    body: [
      "Cada prenda se confecciona a tu medida, por eso no se puede cambiar por otra talla o modelo una vez iniciada la confección.",
      "Si la prenda tiene una falla de confección o no corresponde a lo acordado, la reparamos o la rehacemos sin costo, conforme al Código de Protección y Defensa del Consumidor (Ley N.° 29571).",
    ],
  },
  {
    title: "Código de bienvenida",
    body: [
      "El código de bienvenida te da 10 % de descuento en tu primera prenda a medida. Es personal y vale una sola vez: menciónalo al cotizar por WhatsApp o en el taller.",
    ],
  },
  {
    title: "Tus datos personales",
    body: [
      <>
        Tus fotos y tus datos están protegidos por la Ley N.&#8288;°&nbsp;29733, Ley de Protección de Datos Personales. Te
        contamos qué hacemos con ellos en nuestra{" "}
        <Link href="/privacidad" className={linkClass}>
          Política de privacidad
        </Link>
        .
      </>,
    ],
  },
  {
    title: "Reclamos",
    body: [
      <>
        Si algo no salió como esperabas,{" "}
        <a href={whatsappLink("Hola Lliw Collection, tengo un reclamo sobre mi pedido.")} target="_blank" rel="noopener" className={linkClass}>
          escríbenos por WhatsApp
        </a>{" "}
        y lo resolvemos contigo. También puedes registrar tu reclamo en el Libro de Reclamaciones del taller,
        conforme a la Ley N.° 29571.
      </>,
    ],
  },
  {
    title: "Cambios en estos términos",
    body: [
      "Podemos actualizar estos términos cuando cambie la web o nuestro servicio. La versión vigente es la que se publica en esta página, con su fecha de actualización. Estos términos se rigen por las leyes de la República del Perú.",
    ],
  },
];

export default function TerminosPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
      <div className="max-w-3xl">
        <PageIntro title="Términos y condiciones">
          Las reglas para usar esta web y para encargar tu prenda a medida, explicadas sin letra chica.
        </PageIntro>
        <div data-reveal-items className="space-y-8">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-2xl">{s.title}</h2>
              {s.body.map((p, i) => (
                <p key={i} className="mt-2 text-mute">
                  {p}
                </p>
              ))}
            </section>
          ))}
          <p className="text-sm text-mute">Última actualización: {UPDATED}.</p>
        </div>
      </div>
    </div>
  );
}
