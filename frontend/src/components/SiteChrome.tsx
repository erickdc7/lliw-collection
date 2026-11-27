"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Home, Palette, Ruler, Shirt, RotateCw, Ticket } from "lucide-react";
import { useLliw } from "@/lib/store";
import { STORE } from "@/lib/data";

export const NAV = [
  { href: "/", label: "Inicio", short: "Inicio", icon: Home },
  { href: "/test", label: "Test de color", short: "Color", icon: Palette },
  { href: "/estilo", label: "Estilo y cortes", short: "Estilo", icon: Ruler },
  { href: "/closet", label: "Closet virtual", short: "Closet", icon: Shirt },
  { href: "/prueba", label: "Prueba virtual", short: "Prueba", icon: RotateCw },
] as const;

/** Carga el estado guardado (IndexedDB) una sola vez en el cliente. */
export function StoreHydrator() {
  useEffect(() => {
    void useLliw.persist.rehydrate();
  }, []);
  return null;
}

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export function SiteHeader() {
  const path = usePathname();
  const code = useLliw((s) => s.code);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-2 sm:px-6">
        <Link href="/" aria-label="Lliw Collection, inicio" className="shrink-0">
          <Image src="/brand/logo.png" alt="Lliw Collection" width={86} height={61} priority className="h-[52px] w-auto" />
        </Link>
        <nav aria-label="Principal" className="hidden flex-1 items-center gap-1 md:flex">
          {NAV.slice(1).map((n) => {
            const on = isActive(path, n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={`rounded-full px-3.5 py-2 text-[0.95rem] transition-colors duration-150 ${
                  on ? "bg-wine text-on-wine" : "text-ink hover:bg-blush"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        {code && (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-blush px-3 py-1 text-sm text-wine-deep md:ml-0">
            <Ticket aria-hidden size={15} strokeWidth={1.75} />
            <span className="tabular">{code}</span>
          </span>
        )}
      </div>
    </header>
  );
}

export function MobileTabBar() {
  const path = usePathname();
  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {NAV.map((n) => {
          const on = isActive(path, n.href);
          const Icon = n.icon;
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[0.72rem] transition-colors ${
                  on ? "text-wine" : "text-mute"
                }`}
              >
                <Icon aria-hidden size={21} strokeWidth={on ? 2 : 1.6} />
                {n.short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line pb-24 md:pb-0">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-mute sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
        <p>
          <span className="font-display text-base text-ink">Lliw Collection</span> · Sastrería femenina a medida
        </p>
        <p>{STORE.place} · Atención por WhatsApp</p>
        <p className="text-xs sm:basis-full">
          Maniquí 3D: «Female mannequin» de{" "}
          <a href="https://www.cgtrader.com/designers/minusdegree-cho" target="_blank" rel="noopener" className="underline">
            minusdegree-cho
          </a>{" "}
          (CGTrader, licencia Royalty Free).
        </p>
      </div>
    </footer>
  );
}
