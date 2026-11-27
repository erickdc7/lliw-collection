"use client";

import Link from "next/link";
import { fullCatalog, lookLines, lookTotals, soles } from "@/lib/look";
import { useLliw } from "@/lib/store";

export function LookSummary() {
  const { outfit, code, customItems } = useLliw();
  const lines = lookLines(outfit, fullCatalog(customItems));
  const t = lookTotals(lines, code);
  return (
    <div>
      <h2 className="text-xl">Tu look</h2>
      <table className="tabular mt-3 w-full text-[0.95rem]">
        <tbody>
          {lines.map((l) => (
            <tr key={l.slot} className="border-b border-line">
              <td className="py-2 pr-3">{l.name}</td>
              <td className="py-2 text-right whitespace-nowrap text-mute">
                {l.price === null ? "A cotizar" : soles(l.price)}
              </td>
            </tr>
          ))}
          <tr>
            <td className="pt-3 font-medium">Total referencial{t.pending ? "*" : ""}</td>
            <td className="pt-3 text-right font-medium">{soles(t.subtotal)}</td>
          </tr>
          {code && t.discount > 0 && (
            <>
              <tr className="text-ok">
                <td className="pt-1">Descuento de bienvenida ({code})</td>
                <td className="pt-1 text-right">− {soles(t.discount)}</td>
              </tr>
              <tr>
                <td className="pt-1 font-medium">Total con descuento</td>
                <td className="pt-1 text-right font-medium">{soles(t.total)}</td>
              </tr>
            </>
          )}
        </tbody>
      </table>
      {t.pending && (
        <p className="mt-3 text-sm text-mute">
          * Las prendas del taller se cotizan según tela y medidas; no están incluidas en el total.
        </p>
      )}
      {!code && (
        <p className="mt-3 text-sm text-mute">
          Pide tu código de 10 % en el aviso de bienvenida.{" "}
          <Link href="/" className="text-wine underline">
            Volver al inicio
          </Link>
        </p>
      )}
    </div>
  );
}
