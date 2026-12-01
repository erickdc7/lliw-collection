/* Programa de referidos «Amigas Lliw»: validación del nombre y el mensaje de invitación (sin React). */

/**
 * Nombre y apellido: con el nombre solo, el taller podría confundir a dos clientas que se llaman igual y no
 * sabría a quién darle el 10 %. Devuelve el aviso a mostrar, o "" si está bien.
 */
export function nameProblem(name: string) {
  const words = name.trim().split(/\s+/).filter((w) => w.length >= 2);
  if (!words.length) return "Escribe tu nombre y apellido para que podamos darte tu 10 %.";
  if (words.length < 2) return "Agrega tu apellido: así no te confundimos con otra clienta.";
  return "";
}

/** El texto que llega a la amiga, con el nombre de quien la recomienda. */
export function invitation(name: string) {
  const site = typeof window === "undefined" ? "" : window.location.origin;
  return (
    "¡Hola! Te recomiendo Lliw Collection, sastrería femenina a medida en Trujillo. " +
    `Haz gratis su test de color: ${site}/test . ` +
    `Di que vas de parte de ${name.trim().replace(/\s+/g, " ")} (Amigas Lliw) y tendrás asesoría prioritaria.`
  );
}
