import { ImageResponse } from "next/og";
import { SEASONS, type SeasonName } from "@/lib/data";

/** Imagen al compartir el enlace (WhatsApp, Facebook, Instagram): una hoja del muestrario con el eslogan. */
export const alt = "Lliw Collection: tu color, tu medida, tu estilo. Sastrería femenina a medida en Trujillo.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const ROWS: SeasonName[] = ["Primavera", "Verano", "Otoño", "Invierno"];

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#f3efe7",
          color: "#1c1a18",
          padding: "56px 64px",
        }}
      >
        <div style={{ display: "flex", fontSize: 30, color: "#7a0e25" }}>Lliw Collection</div>
        <div style={{ display: "flex", fontSize: 76, lineHeight: 1.02, marginTop: 18, maxWidth: 820 }}>
          Tu color, tu medida, tu estilo.
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#55504a", marginTop: 16 }}>
          Sastrería femenina a medida en Trujillo
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: "auto" }}>
          {ROWS.map((s) => (
            <div key={s} style={{ display: "flex", gap: 10 }}>
              {SEASONS[s].colors.slice(0, 8).map((c) => (
                <div key={c.hex} style={{ width: 128, height: 34, background: c.hex, borderRadius: 2 }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
