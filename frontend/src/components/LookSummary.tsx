"use client";

import { X } from "lucide-react";
import { openWelcomeOffer } from "@/components/WelcomeOffer";
import { DEFAULT_OUTFIT, useLliw } from "@/lib/store";
import { findItem, fullCatalog, lookLines, lookTotals, soles } from "@/lib/look";

/** Las prendas del look con su precio; cada una se puede quitar. */
export function LookSummary() {
  const { outfit, setOutfit, code, customItems } = useLliw();
  const catalog = fullCatalog(customItems);
  const lines = lookLines(outfit, catalog);
  const t = lookTotals(lines, code);

  if (!lines.length)
    return (
      <div>
        <h2 className="text-xl">Tu look</h2>
        <p className="mt-2 text-sm text-mute">Todavía no elegiste prendas.</p>
      </div>
    );

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl">Tu look</h2>
        <button
          type="button"
          onClick={() => setOutfit((o) => ({ ...DEFAULT_OUTFIT, mode: o.mode }))}
          className="text-sm text-wine underline-offset-4 hover:underline"
        >
          Quitar todo
        </button>
      </div>
      <table className="tabular mt-3 w-full text-[0.95rem]">
        <tbody>
          {lines.map((l) => {
            const shop = !!findItem(outfit[l.slot].k, catalog);
            return (
              <tr key={l.slot} className="border-b border-line">
                <td className="py-2 pr-3">
                  {l.name}
                  <span className="block text-xs text-mute">{shop ? "Del taller" : "A medida"}</span>
                </td>
                <td className="py-2 text-right whitespace-nowrap text-mute">
                  {l.price === null ? "A cotizar" : soles(l.price)}
                </td>
                <td className="w-8 py-2 pl-1 text-right">
                  <button
                    type="button"
                    aria-label={`Quitar ${l.name}`}
                    title="Quitar"
                    onClick={() => setOutfit((o) => ({ ...o, [l.slot]: { ...o[l.slot], k: "ninguno" } }))}
                    className="press inline-flex size-9 items-center justify-center rounded-[3px] text-mute hover:bg-blush hover:text-wine"
                  >
                    <X aria-hidden size={15} />
                  </button>
                </td>
              </tr>
            );
          })}
          <tr>
            <td className="pt-3 font-medium">Total referencial{t.pending && t.subtotal > 0 ? "*" : ""}</td>
            <td className="pt-3 text-right font-medium whitespace-nowrap">
              {t.subtotal > 0 ? soles(t.subtotal) : "A cotizar"}
            </td>
            <td />
          </tr>
          {code && t.discount > 0 && (
            <>
              <tr className="text-ok">
                <td className="pt-1">Descuento de bienvenida ({code})</td>
                <td className="pt-1 text-right">− {soles(t.discount)}</td>
                <td />
              </tr>
              <tr>
                <td className="pt-1 font-medium">Total con descuento</td>
                <td className="pt-1 text-right font-medium">{soles(t.total)}</td>
                <td />
              </tr>
            </>
          )}
        </tbody>
      </table>
      {t.pending && (
        <p className="mt-3 text-sm text-mute">
          {t.subtotal > 0 ? "* " : ""}Las prendas del taller se cotizan según tela y medidas
          {t.subtotal > 0 ? "; no están incluidas en el total." : "."}
        </p>
      )}
      {!code && (
        <p className="mt-3 text-sm text-mute">
          ¿Es tu primer pedido?{" "}
          <button type="button" onClick={openWelcomeOffer} className="text-wine underline underline-offset-2">
            Pide tu código de 10 %
          </button>
        </p>
      )}
    </div>
  );
}
