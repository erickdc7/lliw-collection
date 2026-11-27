import catalogJson from "@/data/catalog.json";

/* ---------- Colorimetría ---------- */

export type SeasonName = "Primavera" | "Verano" | "Otoño" | "Invierno";
export type Swatch = { name: string; hex: string };

export const SEASONS: Record<
  SeasonName,
  { metal: "oro" | "plata"; colors: Swatch[]; avoid: string[] }
> = {
  Primavera: {
    metal: "oro",
    colors: [
      { name: "Coral", hex: "#FF7F6B" },
      { name: "Durazno", hex: "#FFB38A" },
      { name: "Amarillo mantequilla", hex: "#F6D860" },
      { name: "Verde manzana", hex: "#9BCB4A" },
      { name: "Turquesa", hex: "#2EC4B6" },
      { name: "Azul cielo", hex: "#5BA7E0" },
      { name: "Camel claro", hex: "#C9955A" },
      { name: "Marfil", hex: "#FFF3DC" },
    ],
    avoid: ["Negro puro", "Gris frío", "Vino oscuro", "Fucsia azulado"],
  },
  Verano: {
    metal: "plata",
    colors: [
      { name: "Rosa empolvado", hex: "#D9A5B3" },
      { name: "Lavanda", hex: "#B8A7D9" },
      { name: "Azul acero", hex: "#7C9CBF" },
      { name: "Verde salvia", hex: "#9DB8A6" },
      { name: "Malva", hex: "#A9748F" },
      { name: "Frambuesa suave", hex: "#C4587A" },
      { name: "Marino suave", hex: "#3D5A80" },
      { name: "Gris perla", hex: "#E3E6EB" },
    ],
    avoid: ["Naranja", "Mostaza", "Marrón cálido", "Negro puro"],
  },
  Otoño: {
    metal: "oro",
    colors: [
      { name: "Terracota", hex: "#C0603A" },
      { name: "Mostaza", hex: "#D4A02A" },
      { name: "Verde oliva", hex: "#6B7A2E" },
      { name: "Calabaza", hex: "#D97B29" },
      { name: "Verde bosque", hex: "#2F5D3A" },
      { name: "Camel", hex: "#B98A52" },
      { name: "Chocolate", hex: "#5A3A2A" },
      { name: "Crema", hex: "#F1E3C6" },
    ],
    avoid: ["Rosa frío", "Azul eléctrico", "Gris plata", "Blanco puro"],
  },
  Invierno: {
    metal: "plata",
    colors: [
      { name: "Borgoña", hex: "#7B0D26" },
      { name: "Azul real", hex: "#1F3FBF" },
      { name: "Fucsia", hex: "#D81B7E" },
      { name: "Esmeralda", hex: "#0E7A5A" },
      { name: "Rojo cereza", hex: "#C5102E" },
      { name: "Negro", hex: "#14110F" },
      { name: "Gris carbón", hex: "#3A3F4A" },
      { name: "Blanco puro", hex: "#FFFFFF" },
    ],
    avoid: ["Beige", "Naranja", "Mostaza", "Tonos tierra apagados"],
  },
};

export const HAIR_OPTIONS = [
  { hex: "#2B1B14", name: "Castaño oscuro" },
  { hex: "#0F0C0B", name: "Negro" },
  { hex: "#8A5A32", name: "Castaño claro" },
  { hex: "#C9A15B", name: "Rubio" },
  { hex: "#9A3B1E", name: "Cobrizo" },
];

/* ---------- Prendas y diseños ---------- */

export type Slot = "bz" | "tp" | "bt" | "dr";
export type Design = { name: string; price: number };

export const DESIGNS: Record<Slot, Record<string, Design>> = {
  bz: {
    entallado: { name: "Blazer entallado", price: 360 },
    cruzado: { name: "Blazer cruzado", price: 400 },
    oversize: { name: "Blazer oversize", price: 340 },
    largo: { name: "Blazer largo", price: 420 },
    ninguno: { name: "Sin blazer", price: 0 },
  },
  tp: {
    camisera: { name: "Blusa camisera", price: 150 },
    lazo: { name: "Blusa con lazo", price: 160 },
    basico: { name: "Top básico", price: 120 },
  },
  bt: {
    recto: { name: "Pantalón recto", price: 240 },
    palazzo: { name: "Pantalón palazzo", price: 260 },
    lapiz: { name: "Falda lápiz", price: 210 },
    campana: { name: "Falda en A", price: 220 },
  },
  dr: {
    recto: { name: "Vestido recto", price: 380 },
    cruzado: { name: "Vestido cruzado", price: 420 },
  },
};

export const SLOT_LABEL: Record<Slot, string> = {
  bz: "Blazer o saco",
  tp: "Blusa o camisa",
  bt: "Pantalón o falda",
  dr: "Vestido",
};

/* ---------- Catálogo ---------- */

export type CatalogItem = {
  id: string;
  type: Slot;
  name: string;
  price: number;
  image: string;
  imageBack?: string | null;
  /** Conjunto al que pertenece (saco + pantalón). */
  cj?: string;
  /** Ajuste vertical de la foto sobre la figura. */
  p?: { y: number; h: number };
  /** Color dominante de la tela, para recomendar según la paleta. */
  color?: string;
  /** Siluetas a las que favorece el corte. */
  fits?: SilhouetteKey[];
  /** Cómo representar la prenda en el maniquí 3D. */
  model3d?: { design: string; pattern?: "rayas"; sleeve?: "tres-cuartos" };
  /** Prenda agregada por el personal en este navegador. */
  custom?: boolean;
};

export const BASE_CATALOG = catalogJson as CatalogItem[];

/* ---------- Siluetas ---------- */

export type SilhouetteKey = "reloj" | "pera" | "rect" | "manz" | "inv";
export type Measures = { H: number; B: number; W: number; C: number };

export const SILHOUETTES: Record<
  SilhouetteKey,
  {
    name: string;
    measures: Omit<Measures, "H">;
    desc: string;
    blazer: string;
    pants: string;
    avoid: string;
    bz: string;
    bt: string;
  }
> = {
  reloj: {
    name: "Reloj de arena",
    measures: { B: 92, W: 68, C: 96 },
    desc: "Cintura marcada y hombros y caderas equilibrados.",
    blazer: "Blazer entallado de una botonadura, largo a la cadera.",
    pants: "Pantalón de tiro alto, recto o palazzo.",
    avoid: "Cortes cajoneados que tapan la cintura.",
    bz: "entallado",
    bt: "recto",
  },
  pera: {
    name: "Pera",
    measures: { B: 86, W: 70, C: 104 },
    desc: "Caderas más anchas que los hombros.",
    blazer: "Blazer de hombros estructurados y largo a medio muslo.",
    pants: "Pantalón recto de tiro alto, tela con caída.",
    avoid: "Bolsillos grandes en la cadera y pitillo muy ceñido.",
    bz: "largo",
    bt: "recto",
  },
  rect: {
    name: "Rectángulo",
    measures: { B: 90, W: 82, C: 92 },
    desc: "Hombros, cintura y caderas de medidas similares.",
    blazer: "Blazer entallado con cintura marcada, o con cinturón.",
    pants: "Pantalón con pinzas y pretina definida.",
    avoid: "Cortes totalmente rectos y sin definición.",
    bz: "entallado",
    bt: "recto",
  },
  manz: {
    name: "Manzana",
    measures: { B: 100, W: 94, C: 96 },
    desc: "Busto y abdomen más llenos, piernas estilizadas.",
    blazer: "Blazer largo y abierto, con solapa en V, sin entallar la cintura.",
    pants: "Pantalón fluido de tiro medio-alto.",
    avoid: "Telas rígidas con volumen en el abdomen.",
    bz: "largo",
    bt: "palazzo",
  },
  inv: {
    name: "Triángulo invertido",
    measures: { B: 102, W: 76, C: 90 },
    desc: "Hombros más anchos que las caderas.",
    blazer: "Blazer de hombros suaves, sin hombreras y solapa pequeña.",
    pants: "Pantalón palazzo o con pinzas para dar volumen abajo.",
    avoid: "Hombreras marcadas y mangas abullonadas.",
    bz: "entallado",
    bt: "palazzo",
  },
};

export type HeightKey = "b" | "m" | "a";
export const HEIGHTS: Record<HeightKey, { label: string; advice: string }> = {
  b: {
    label: "Menos de 1,60 m",
    advice:
      "Pantalón de tiro alto con largo hasta el zapato y blazer a la cadera alargan la figura.",
  },
  m: {
    label: "Entre 1,60 y 1,70 m",
    advice: "Admites cualquier largo; solo ajusta la bastilla al taco que uses.",
  },
  a: {
    label: "Más de 1,70 m",
    advice:
      "Elige blazers más largos y pantalones con bastilla ancha para equilibrar las proporciones.",
  },
};

/* ---------- Tallas ---------- */

/** [talla, busto, cintura, cadera] máximos en cm. */
export const SIZES: [string, number, number, number][] = [
  ["XS", 82, 64, 90],
  ["S", 86, 68, 94],
  ["M", 90, 72, 98],
  ["L", 96, 78, 104],
  ["XL", 102, 84, 110],
  ["XXL", 108, 90, 116],
];

export const EASE_OPTIONS = [
  { value: 0.55, label: "Entallado" },
  { value: 1, label: "Regular" },
  { value: 1.7, label: "Holgado" },
];

export const DEFAULT_MEASURES: Measures = { H: 165, B: 90, W: 72, C: 98 };

/* ---------- Tienda ---------- */

export const STORE = {
  name: "Lliw Collection",
  place: "Centro Comercial El Virrey, Trujillo",
  /** Número de WhatsApp de la tienda con código de país, sin "+" (ej. 51987654321). */
  whatsapp: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "",
  discount: 0.1,
};
