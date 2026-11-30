/**
 * Fotos que se pueden subir: los formatos que todos los navegadores leen. El `accept` solo filtra el
 * selector de archivos (en la computadora se puede elegir «Todos los archivos»), así que además se revisa
 * cada archivo antes de abrirlo.
 */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
export const PHOTO_FORMATS = "JPG, PNG o WebP";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const EXTENSIONS = ["jpg", "jpeg", "png", "webp"];
/** Una foto de celular pesa de 2 a 8 MB; más que esto suele ser otra cosa (o tarda mucho en abrirse). */
const MAX_MB = 25;

/** Por qué no se puede usar el archivo, en palabras para la clienta; null si se puede usar. */
export function photoProblem(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const type = file.type.toLowerCase();
  // Algunos sistemas no dicen el tipo: entonces vale la extensión.
  const ok = type ? TYPES.includes(type) : EXTENSIONS.includes(ext);
  if (!ok) {
    if (type === "application/pdf" || ext === "pdf")
      return `Ese archivo es un PDF. Sube una foto en ${PHOTO_FORMATS}.`;
    if (type.includes("heic") || type.includes("heif") || ext === "heic" || ext === "heif")
      return "Esa foto está en formato HEIC (del iPhone) y el navegador no la puede abrir. Súbela desde el mismo iPhone, que la convierte sola, o pásala a JPG.";
    return `Ese archivo no es una foto. Sube una imagen en ${PHOTO_FORMATS}.`;
  }
  if (file.size > MAX_MB * 1024 * 1024) return `La foto pesa más de ${MAX_MB} MB. Sube una más liviana.`;
  return null;
}
