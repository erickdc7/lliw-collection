import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Jost } from "next/font/google";
import { MobileTabBar, SiteFooter, SiteHeader, StoreHydrator } from "@/components/SiteChrome";
import { WelcomeOffer } from "@/components/WelcomeOffer";
import "./globals.css";

const bodoni = Bodoni_Moda({ variable: "--font-bodoni", subsets: ["latin"], weight: ["500", "600"] });
const jost = Jost({ variable: "--font-jost", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: { default: "Lliw Collection | Sastrería femenina a medida", template: "%s | Lliw Collection" },
  description:
    "Test de colorimetría, cortes según tu silueta, closet virtual y prueba virtual de blazers, pantalones, faldas y vestidos a medida. Trujillo, Perú.",
  icons: { icon: "/brand/logo.png" },
};

export const viewport: Viewport = {
  themeColor: "#7b0d26",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${bodoni.variable} ${jost.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <StoreHydrator />
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
        <MobileTabBar />
        <WelcomeOffer />
      </body>
    </html>
  );
}
