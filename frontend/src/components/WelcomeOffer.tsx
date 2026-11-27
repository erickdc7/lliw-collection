"use client";

import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useLliw } from "@/lib/store";
import { whatsappLink } from "@/lib/look";
import { Button, btn } from "./ui";

const DISMISS_KEY = "lliw-offer-dismissed";

/** Aviso de bienvenida: 10 % en el primer pedido. No bloquea la página. */
export function WelcomeOffer() {
  const hydrated = useLliw((s) => s.hydrated);
  const code = useLliw((s) => s.code);
  const setCode = useLliw((s) => s.setCode);
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<string | null>(null);
  const id = useId();

  useEffect(() => {
    if (!hydrated || code) return;
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {}
    if (dismissed) return;
    const t = setTimeout(() => setOpen(true), 1800);
    return () => clearTimeout(t);
  }, [hydrated, code]);

  const close = () => {
    setOpen(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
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

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          role="dialog"
          aria-labelledby={`${id}-t`}
          initial={{ opacity: 0, y: 24, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: 16, transition: { duration: 0.18 } }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-x-3 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-2xl border border-line bg-card text-ink shadow-[0_24px_48px_-24px_#3a0a14] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[380px]"
        >
          <button
            type="button"
            onClick={close}
            aria-label="Cerrar aviso"
            className="absolute top-3 right-3 rounded-full p-1.5 text-mute transition-colors hover:bg-blush hover:text-ink"
          >
            <X size={18} aria-hidden />
          </button>
          <div className="p-5 pr-10">
            {!issued ? (
              <form onSubmit={submit} noValidate>
                <h2 id={`${id}-t`} className="text-2xl text-wine">
                  10 % en tu primer pedido
                </h2>
                <p className="mt-1.5 text-sm text-mute">
                  Déjanos tu celular o correo y te damos tu código de bienvenida.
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
                  className="w-full rounded-lg field"
                />
                <label className="mt-3 flex items-start gap-2.5 text-[0.82rem] leading-snug text-mute">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 "
                  />
                  Acepto recibir mi código y novedades de Lliw Collection (Ley N.º 29733).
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
                <h2 id={`${id}-t`} className="text-2xl text-wine">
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
                  <Button variant="ghost" onClick={close}>
                    Seguir explorando
                  </Button>
                </div>
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
