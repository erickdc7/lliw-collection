"use client";

import Image from "next/image";
import { useEffect, useId, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useLliw } from "@/lib/store";
import { whatsappLink } from "@/lib/look";
import { Button, btn } from "./ui";

const DISMISS_KEY = "lliw-offer-dismissed";
/** Si la clienta cierra el aviso, no vuelve a aparecer solo durante una semana. */
const DISMISS_DAYS = 7;
/** El aviso aparece solo en el inicio, cuando la clienta ya bajó más allá de la portada. */
const SCROLL_TO_SHOW = 700;
const OPEN_EVENT = "lliw:offer";

/** Abre el aviso del 10 % desde cualquier página (p. ej. el botón «Pedir mi código» del probador). */
export const openWelcomeOffer = () => window.dispatchEvent(new Event(OPEN_EVENT));

function recentlyDismissed() {
  try {
    const t = Number(localStorage.getItem(DISMISS_KEY));
    return !!t && Date.now() - t < DISMISS_DAYS * 864e5;
  } catch {
    return false;
  }
}

/**
 * Aviso de bienvenida: 10 % en el primer pedido. No bloquea la página.
 * Se abre solo en el inicio (después de la portada) y nunca interrumpe el test ni el probador:
 * ahí se pide con un botón.
 */
export function WelcomeOffer() {
  const path = usePathname();
  const hydrated = useLliw((s) => s.hydrated);
  const code = useLliw((s) => s.code);
  const setCode = useLliw((s) => s.setCode);
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<string | null>(null);
  const id = useId();
  // Sigue montado mientras dura su salida (unos 180 ms); se desmonta al terminar la transición.
  const [mounted, setMounted] = useState(false);
  if (open && !mounted) setMounted(true);

  // Abrir a pedido, en cualquier página.
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  // Abrir solo en el inicio, al bajar más allá de la portada.
  useEffect(() => {
    if (path !== "/" || !hydrated || code || recentlyDismissed()) return;
    const onScroll = () => {
      if (window.scrollY < SCROLL_TO_SHOW) return;
      setOpen(true);
      window.removeEventListener("scroll", onScroll);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [path, hydrated, code]);

  // Al cambiar de página, el aviso se cierra (sin contar como descartado), salvo que muestre el código.
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) {
    setSeenPath(path);
    if (!issued) setOpen(false);
  }

  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = contact.trim();
    const phone = v.replace(/[\s+-]/g, "").replace(/^51/, "");
    const valid = /^\S+@\S+\.\S+$/.test(v) || /^9\d{8}$/.test(phone);
    if (!valid) return setError("Escribe un correo válido o un celular de 9 dígitos que empiece con 9.");
    if (!consent) return setError("Marca la casilla de consentimiento para recibir tu código.");
    const c = "LLIW10-" + Math.random().toString(36).slice(2, 7).toUpperCase();
    setCode(c);
    setIssued(c);
    setError("");
  };

  if (!mounted) return null;
  return (
    // Entrada y salida con CSS (sin librería de animación): entra desde abajo y desenfocado con
    // @starting-style y, al cerrarse, baja y se desvanece rápido; al terminar la salida se desmonta.
    // Con «reducir movimiento» solo cambia la opacidad, en un instante.
    <aside
      role="dialog"
      aria-labelledby={`${id}-t`}
      aria-hidden={!open || undefined}
      inert={!open}
      data-closing={!open || undefined}
      onTransitionEnd={(e) => {
        if (!open && e.target === e.currentTarget && e.propertyName === "opacity") setMounted(false);
      }}
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-1 overflow-hidden rounded-[4px] border border-line bg-card text-ink shadow-[0_28px_60px_-28px_rgb(28_26_24/0.6)] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[560px] sm:grid-cols-[200px_1fr] transition-[opacity,translate,filter] duration-500 ease-out-expo starting:translate-y-6 starting:opacity-0 starting:blur-[6px] data-closing:translate-y-4 data-closing:opacity-0 data-closing:duration-[180ms] data-closing:ease-out motion-reduce:translate-y-0 motion-reduce:blur-none motion-reduce:duration-1"
    >
      {/* La tela de la que está hecho el blazer, con la prenda encima (solo desde tablet). */}
      <div aria-hidden className="weave pinked relative hidden bg-fab-azul sm:block">
        {/* Sombra: el blazer azul marino se apoya sobre su misma tela y, sin ella, se pierde. */}
        <Image
          src="/garments/catalogo/val-azul.webp"
          alt=""
          fill
          sizes="200px"
          className="object-contain p-5 drop-shadow-[0_14px_18px_rgb(0_0_0/0.55)]"
        />
        <span className="ref-label absolute bottom-4 left-4">Valentina, azul presidencial</span>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="Cerrar aviso"
        className="press absolute top-2 right-2 inline-flex size-10 items-center justify-center rounded-[3px] text-mute hover:bg-blush hover:text-ink"
      >
        <X size={18} aria-hidden />
      </button>
      <div className="p-5 sm:p-6">
        {!issued ? (
          <form onSubmit={submit} noValidate>
            <h2 id={`${id}-t`} className="pr-10 text-[1.9rem] leading-none text-ink">
              10 % en tu primera prenda
            </h2>
            <p className="mt-1.5 text-sm text-mute">
              Déjanos tu celular o correo y te damos tu código de bienvenida para tu primera prenda a medida.
            </p>
            <label htmlFor={`${id}-c`} className="mt-4 mb-1 block text-sm">
              Celular o correo
            </label>
            <input
              id={`${id}-c`}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              autoComplete="email"
              placeholder="987 654 321 o tu@correo.com"
              className="field"
            />
            <label className="mt-3 flex items-start gap-2.5 text-[0.82rem] leading-snug text-mute">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 size-4 shrink-0"
              />
              Acepto recibir mi código y novedades de Lliw Collection. Mis datos están protegidos por la Ley N.&#8288;°&nbsp;29733.
            </label>
            <p aria-live="polite" className="mt-2 min-h-5 text-sm text-bad">
              {error}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="submit" className={btn("wine")}>
                Quiero mi descuento
              </button>
              <Button variant="ghost" onClick={close}>
                Ahora no
              </Button>
            </div>
          </form>
        ) : (
          <div>
            <h2 id={`${id}-t`} className="pr-10 text-[1.9rem] leading-tight text-ink">
              Tu código: <span className="tabular font-sans font-medium">{issued}</span>
            </h2>
            <p className="mt-1.5 text-sm text-mute">
              Se aplica solo en la cotización de tu look. Guárdalo en tu WhatsApp para no perderlo.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                className={btn("wine")}
                target="_blank"
                rel="noopener"
                href={whatsappLink(`Mi código de bienvenida de Lliw Collection: ${issued} (10 % en mi primer pedido)`)}
              >
                Guardar en WhatsApp
              </a>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Seguir explorando
              </Button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
