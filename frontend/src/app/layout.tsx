import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Marcellus } from "next/font/google";
import { SiteFooter, SiteHeader, StoreHydrator } from "@/components/SiteChrome";
import { LogoIntro } from "@/components/LogoIntro";
import { ScrollReveal } from "@/components/ScrollReveal";
import { WelcomeOffer } from "@/components/WelcomeOffer";
import { INTRO_KEY, SITE_DESCRIPTION, SITE_NAME, SITE_SLOGAN, SITE_URL } from "@/lib/site";
import "./globals.css";

/* Títulos: Marcellus, letras de rótulo grabado, como la etiqueta de una casa de sastrería.
   Texto: Hanken Grotesk, clara en celular y con cifras tabulares para medidas y referencias. */
const marcellus = Marcellus({ variable: "--font-marcellus", subsets: ["latin"], weight: "400" });
const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME} | Sastrería femenina a medida en Trujillo`, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "sastrería femenina",
    "ropa a medida Trujillo",
    "blazer a medida",
    "pantalón sastre mujer",
    "test de colorimetría",
    "colorimetría gratis",
    "probador virtual",
    "Lliw Collection",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_PE",
    siteName: SITE_NAME,
    url: "/",
    title: `${SITE_NAME}: ${SITE_SLOGAN}`,
    description: SITE_DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: `${SITE_NAME}: ${SITE_SLOGAN}`, description: SITE_DESCRIPTION },
  icons: { icon: "/brand/logo.png", apple: "/brand/logo.png" },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false, email: false, address: false },
  category: "fashion",
};

export const viewport: Viewport = {
  // El color del papel de fondo: la barra del navegador continúa el encabezado.
  themeColor: "#f3efe7",
  viewportFit: "cover",
  colorScheme: "light",
};

/** Datos estructurados del negocio (solo lo confirmado: nombre, rubro, lugar, eslogan). */
const LOCAL_BUSINESS = {
  "@context": "https://schema.org",
  "@type": "ClothingStore",
  name: SITE_NAME,
  description: SITE_DESCRIPTION,
  slogan: SITE_SLOGAN,
  url: SITE_URL,
  logo: `${SITE_URL}/brand/logo.png`,
  image: `${SITE_URL}/opengraph-image`,
  address: {
    "@type": "PostalAddress",
    streetAddress: "Centro Comercial El Virrey, segundo piso, stand 26 B",
    addressLocality: "Trujillo",
    addressRegion: "La Libertad",
    addressCountry: "PE",
  },
  areaServed: "Trujillo",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${marcellus.variable} ${hanken.variable} antialiased`} suppressHydrationWarning>
      <head>
        {/* Marca que hay JavaScript antes de pintar: la entrada de la portada parte oculta solo así. */}
        {/* También decide, antes de pintar, si se ve la animación del logo: solo en la portada, la primera
            vez de la visita y sin «reducir movimiento». Y si las apariciones al hacer scroll no arrancan en
            4 s (algo falló), muestra todo quieto para que nada quede oculto. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var d=document.documentElement;d.classList.add('js');setTimeout(function(){if(!d.dataset.revealReady)d.classList.add('reveal-off')},4000);try{if(location.pathname==='/'&&!sessionStorage.getItem('${INTRO_KEY}')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)d.dataset.intro='on'}catch(e){}})()`,
          }}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(LOCAL_BUSINESS) }} />
      </head>
      {/* Extensiones del navegador (p. ej. ColorZilla: cz-shortcut-listen) agregan atributos al body
          antes de que cargue React; esto evita el aviso de hidratación solo para esos atributos. */}
      <body className="flex min-h-dvh flex-col" suppressHydrationWarning>
        <StoreHydrator />
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
        <WelcomeOffer />
        <LogoIntro />
        <ScrollReveal />
      </body>
    </html>
  );
}
