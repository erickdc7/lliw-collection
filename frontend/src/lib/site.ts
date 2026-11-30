import type { Metadata } from "next";

/** Datos del sitio para metadatos y datos estructurados (sin nada que el negocio no haya confirmado). */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

export const SITE_NAME = "Lliw Collection";

/** Clave de sesión de la animación del logo: se ve una vez por visita (la lee el script del <head>). */
export const INTRO_KEY = "lliw-intro";
export const SITE_SLOGAN = "Tu color, tu medida, tu estilo";
export const SITE_DESCRIPTION =
  "Sastrería femenina a medida en Trujillo. Test de colorimetría gratis, cortes según tu silueta y probador virtual de blazers y pantalones del taller; cotiza tu look por WhatsApp.";

/** Metadatos de una página: título, descripción, URL canónica y lo que se ve al compartirla. */
export function pageMeta(title: string, description: string, path: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", locale: "es_PE", siteName: SITE_NAME, url: path, title: `${title} | ${SITE_NAME}`, description },
    twitter: { card: "summary_large_image", title: `${title} | ${SITE_NAME}`, description },
  };
}
