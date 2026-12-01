"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Heart, MessageCircle, Ticket, X } from "lucide-react";
import { useLliw } from "@/lib/store";
import { STORE } from "@/lib/data";
import { whatsappLink } from "@/lib/look";
import { btn } from "./ui";

export const NAV = [
  { href: "/test", label: "Test de color" },
  { href: "/estilo", label: "Estilo y cortes" },
  { href: "/probador", label: "Probador virtual" },
] as const;

const HELLO = "Hola Lliw Collection, quiero hacer una consulta.";

/** Carga el estado guardado (IndexedDB) una sola vez en el cliente. */
export function StoreHydrator() {
  useEffect(() => {
    void useLliw.persist.rehydrate();
  }, []);
  return null;
}

const isActive = (path: string, href: string) => path.startsWith(href);

/** Enlace con subrayado que se dibuja al pasar el puntero; el de la página actual queda marcado. */
const navLink = (on: boolean) =>
  `relative py-2 text-[0.95rem] transition-colors duration-150 after:absolute after:inset-x-0 after:bottom-1 after:h-px after:origin-left after:bg-current after:transition-transform after:duration-200 after:ease-[cubic-bezier(0.23,1,0.32,1)] ${
    on ? "text-wine after:scale-x-100" : "text-ink after:scale-x-0 hover:after:scale-x-100"
  }`;

export function SiteHeader() {
  const path = usePathname();
  const code = useLliw((s) => s.code);
  const [open, setOpen] = useState(false);
  const [shownFor, setShownFor] = useState(path);
  // Al navegar, el menú del celular se cierra.
  if (shownFor !== path) {
    setShownFor(path);
    setOpen(false);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-md">
      <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 py-2 sm:px-6">
        {/* Desde 1024 px: en una tablet los tres enlaces no entraban en una línea y se apretaban contra el logo. */}
        <nav aria-label="Principal" className="hidden items-center gap-7 whitespace-nowrap lg:flex">
          {NAV.map((n) => {
            const on = isActive(path, n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={navLink(on)}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <Link href="/" aria-label="Lliw Collection, inicio" className="col-start-1 justify-self-start lg:col-start-2 lg:justify-self-center">
          <Image src="/brand/logo.png" alt="Lliw Collection" width={900} height={739} priority className="h-[54px] w-auto" />
        </Link>
        <div className="col-start-3 flex items-center justify-end gap-2">
          {code && (
            <span className="hidden items-center gap-1.5 rounded-[3px] border border-line bg-card px-2.5 py-1 text-sm text-ink sm:inline-flex">
              <Ticket aria-hidden size={15} strokeWidth={1.75} className="text-wine" />
              <span className="tabular">{code}</span>
            </span>
          )}
          <span className="hidden lg:block">
            <a href={whatsappLink(HELLO)} target="_blank" rel="noopener" className={btn("line", "!min-h-10 !px-4 !py-1.5 text-sm")}>
              <MessageCircle aria-hidden size={16} /> Escríbenos
            </a>
          </span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls="menu-movil"
            className="press inline-flex min-h-11 items-center rounded-[3px] border border-ink px-4 text-sm font-medium lg:hidden"
          >
            Menú
          </button>
        </div>
      </div>
      {/* Fuera del header: su backdrop-filter encerraría al menú fijo en 66 px de alto. */}
      {open && createPortal(<MobileMenu path={path} onClose={() => setOpen(false)} />, document.body)}
    </header>
  );
}

/** Menú del celular a pantalla completa, en la tapa carbón del muestrario. */
function MobileMenu({ path, onClose }: { path: string; onClose: () => void }) {
  const first = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    first.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      id="menu-movil"
      role="dialog"
      aria-modal="true"
      aria-label="Menú"
      className="fixed inset-0 z-50 flex flex-col bg-cover px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-on-cover [animation:menu-in_280ms_cubic-bezier(0.23,1,0.32,1)] lg:hidden"
    >
      <div className="flex items-center justify-between">
        <Link href="/" onClick={onClose} className="font-display text-2xl">
          Lliw Collection
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar menú"
          className="press inline-flex size-11 items-center justify-center rounded-[3px] border border-on-cover/40"
        >
          <X aria-hidden size={20} />
        </button>
      </div>
      <nav aria-label="Menú" className="mt-12 flex flex-col">
        <Link
          ref={first}
          href="/"
          aria-current={path === "/" ? "page" : undefined}
          className="border-b border-on-cover/15 py-4 font-display text-[2.3rem] leading-none aria-[current=page]:text-on-cover-mute"
        >
          Inicio
        </Link>
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={isActive(path, n.href) ? "page" : undefined}
            className="border-b border-on-cover/15 py-4 font-display text-[2.3rem] leading-none aria-[current=page]:text-on-cover-mute"
          >
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto space-y-4">
        <a href={whatsappLink(HELLO)} target="_blank" rel="noopener" className={btn("light", "w-full")}>
          <MessageCircle aria-hidden size={18} /> Escríbenos por WhatsApp
        </a>
        <p className="text-sm text-on-cover-mute">{STORE.place}</p>
      </div>
    </div>
  );
}

/** Pie: la tapa del muestrario, con el nombre de la casa grande abajo. */
export function SiteFooter() {
  return (
    <footer className="mt-28 bg-cover text-on-cover">
      <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
        <div data-reveal-items className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <p className="font-display text-2xl leading-tight">Tu color, tu medida, tu estilo.</p>
            <p className="mt-3 max-w-[34ch] text-sm text-on-cover-mute">
              Sastrería femenina a medida en Trujillo. La tecnología propone y una asesora valida cada detalle.
            </p>
          </div>
          <FooterCol title="Explora">
            {NAV.map((n) => (
              <FooterLink key={n.href} href={n.href}>
                {n.label}
              </FooterLink>
            ))}
          </FooterCol>
          <FooterCol title="Visítanos">
            <p className="text-sm text-on-cover-mute">
              Stand 26 B, segundo piso
              <br />
              Centro Comercial El Virrey, Trujillo
            </p>
          </FooterCol>
          <FooterCol title="Contacto">
            <a
              href={whatsappLink(HELLO)}
              target="_blank"
              rel="noopener"
              className="text-sm text-on-cover underline-offset-4 hover:underline"
            >
              WhatsApp
            </a>
            <FooterLink href="/privacidad">Política de privacidad</FooterLink>
            <FooterLink href="/terminos">Términos y condiciones</FooterLink>
          </FooterCol>
        </div>
        <p
          aria-hidden
          data-reveal="title"
          className="mt-16 overflow-hidden font-display text-[clamp(2.4rem,10.2vw,8.4rem)] leading-[0.9] whitespace-nowrap text-on-cover"
        >
          Lliw Collection
        </p>
        <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-on-cover/15 py-5 text-xs text-on-cover-mute">
          {/* El año se fija al publicar (next.config.ts): cambia solo con cada publicación. */}
          <p>© {process.env.NEXT_PUBLIC_BUILD_YEAR} Lliw Collection</p>
          <p>Tus datos están protegidos por la Ley N.&#8288;°&nbsp;29733.</p>
        </div>
        {/* Firma del autor: chica y en el tono apagado del pie, para que no compita con nada. */}
        <p lang="en" className="pb-5 text-center text-[0.7rem] text-on-cover-mute">
          Made with{" "}
          <Heart aria-hidden size={10} className="inline-block -translate-y-px fill-current text-on-wine-mute" />
          <span className="sr-only">love</span> by Erick
        </p>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="font-sans text-sm font-medium text-on-cover-mute">{title}</h2>
      <div className="mt-3 flex flex-col items-start gap-2">{children}</div>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-sm text-on-cover underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}
