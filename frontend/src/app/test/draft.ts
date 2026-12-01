import type { EyeId, HairId, MetalId, SkinId, VeinId } from "@/lib/data";

/**
 * El test en curso se recuerda solo en esta pestaña, para que al recargar la página siga donde iba (y no
 * salte al resultado anterior). Se guardan las respuestas, nunca la foto: el consentimiento promete que no
 * se guarda, así que al recargar hay que volver a tomarla o subirla.
 */
export const DRAFT = "lliw-test-en-curso";
export type Draft = {
  testing?: boolean;
  noPhoto?: boolean;
  consent?: boolean;
  /** Había una foto puesta cuando se recargó. */
  hadPhoto?: boolean;
  hair?: HairId | "";
  eye?: EyeId | "";
  skinTone?: SkinId | "";
  vein?: VeinId | "";
  metal?: MetalId | "";
};

export function readDraft(): Draft {
  if (typeof window === "undefined") return {};
  try {
    return (JSON.parse(sessionStorage.getItem(DRAFT) ?? "null") as Draft | null) ?? {};
  } catch {
    return {};
  }
}
