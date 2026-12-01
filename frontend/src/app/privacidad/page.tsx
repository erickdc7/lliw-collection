import type { Metadata } from "next";
import { PageIntro } from "@/components/ui";
import { STORE } from "@/lib/data";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta(
  "Política de privacidad",
  "Cómo cuida Lliw Collection tus fotos y tus datos, conforme a la Ley N.° 29733 de Protección de Datos Personales.",
  "/privacidad",
);

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "Tus fotos en el test de color",
    body: [
      "La foto se analiza dentro de tu celular o computadora. No se sube a la nube ni a nuestros servidores, y no la guardamos.",
      "Solo queda guardado en tu navegador el resultado (tu estación y tu tono de piel), para que no tengas que repetir el test.",
    ],
  },
  {
    title: "Tu foto en el probador virtual",
    body: [
      "Para ponerte una prenda en tu foto, la foto se envía a un servicio de inteligencia artificial que genera la imagen: OpenAI (Estados Unidos) o, si no está disponible, Hugging Face. Nuestro servidor la borra apenas recibe el resultado.",
      "OpenAI no usa tu foto para entrenar sus modelos. La guarda hasta 30 días solo para revisar usos indebidos y después la borra.",
      "En tu celular, la foto y las pruebas quedan guardadas solo en tu navegador y se borran solas a los 30 días. Puedes borrarlas antes con «Borrar mi foto».",
    ],
  },
  {
    title: "Tu celular o correo",
    body: [
      "Si pides el código de bienvenida, usamos tu celular o correo solo para enviarte el código y, si lo aceptas, novedades de Lliw Collection.",
    ],
  },
  {
    title: "Para qué usamos tus datos",
    body: [
      "Solo para el test de color, la prueba virtual y la cotización que tú pidas. No vendemos ni compartimos tus datos con otras marcas.",
    ],
  },
  {
    title: "Si prefieres no usar fotos",
    body: [
      "Puedes hacer el test de color sin foto, respondiendo cinco preguntas, o hacer tu colorimetría en el taller con una asesora y telas reales.",
    ],
  },
  {
    title: "Tus derechos",
    body: [
      "Conforme a la Ley N.\u2060°\u00a029733, Ley de Protección de Datos Personales, puedes pedir en cualquier momento acceder a tus datos, corregirlos, borrarlos u oponerte a su uso. Escríbenos por WhatsApp y lo atendemos.",
    ],
  },
];

export default function PrivacidadPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
      <div className="max-w-3xl">
        <PageIntro title="Política de privacidad">
          Tus datos están protegidos por la Ley N.&#8288;°&nbsp;29733. Aquí te contamos, sin
          letra chica, qué pasa con tus fotos y tus datos en esta web.
        </PageIntro>
        <div data-reveal-items className="space-y-8">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-2xl">{s.title}</h2>
              {s.body.map((p) => (
                <p key={p} className="mt-2 text-mute">
                  {p}
                </p>
              ))}
            </section>
          ))}
          <p className="text-sm text-mute">
            {STORE.name}, {STORE.place}.
          </p>
        </div>
      </div>
    </div>
  );
}
