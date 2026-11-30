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

/**
 * Color natural del cabello (sin tinte). `temp`: cuánto apunta a cálido (+) o frío (−); el negro y el
 * castaño oscuro no dicen mucho de la temperatura. El `hex` da la claridad para el contraste.
 */
export const HAIR_OPTIONS = [
  { id: "negro", hex: "#141113", name: "Negro", temp: 0 },
  { id: "castano-oscuro", hex: "#2B1B14", name: "Castaño oscuro", temp: 0 },
  { id: "castano-dorado", hex: "#7A4E2A", name: "Castaño claro con reflejos dorados o rojizos", temp: 1 },
  { id: "castano-cenizo", hex: "#6B5C50", name: "Castaño claro cenizo (sin reflejos)", temp: -1 },
  { id: "rubio-dorado", hex: "#C9A15B", name: "Rubio dorado o miel", temp: 1 },
  { id: "rubio-ceniza", hex: "#B9AD93", name: "Rubio ceniza", temp: -1 },
  { id: "pelirrojo", hex: "#A8441F", name: "Pelirrojo o cobrizo", temp: 2 },
  { id: "canoso", hex: "#BDBAB6", name: "Canoso o blanco", temp: -0.5 },
] as const;
export type HairId = (typeof HAIR_OPTIONS)[number]["id"];

/**
 * Tono de piel según la clienta. La foto mide bien si la piel tira a amarillo o a rosado, pero su
 * claridad depende mucho de la exposición de la cámara (una foto un poco más oscura parece otra
 * piel); esta respuesta la estabiliza. `L`: claridad típica (0 negro – 100 blanco).
 */
export const SKIN_OPTIONS = [
  { id: "muy-clara", name: "Muy clara (se quema fácil con el sol)", L: 78 },
  { id: "clara", name: "Clara", L: 70 },
  { id: "trigueña-clara", name: "Trigueña clara", L: 62 },
  { id: "trigueña", name: "Trigueña", L: 55 },
  { id: "morena", name: "Morena", L: 46 },
  { id: "morena-oscura", name: "Morena oscura", L: 36 },
] as const;
export type SkinId = (typeof SKIN_OPTIONS)[number]["id"];

/** Color de muestra de cada tono de piel, para el test sin foto (solo se usa para pintar la muestra). */
export const SKIN_SWATCH: Record<SkinId, string> = {
  "muy-clara": "#f1d6c4",
  clara: "#e6c0a4",
  "trigueña-clara": "#d3a482",
  trigueña: "#be8966",
  morena: "#9b6a4b",
  "morena-oscura": "#6d4833",
};

/**
 * Test sin foto (Ley N.° 29733: alternativa para quien no quiere usar su foto). La foto y las telas
 * decían si la piel tira a cálida o a fría; sin ellas se usan dos preguntas clásicas de colorimetría.
 * `temp` como en el cabello: + cálido, − frío.
 */
export const VEIN_OPTIONS = [
  { id: "verdes", name: "Verdes o verde oliva", temp: 1 },
  { id: "azules", name: "Azules o moradas", temp: -1 },
  { id: "mixtas", name: "De los dos colores, o no sé", temp: 0 },
] as const;
export type VeinId = (typeof VEIN_OPTIONS)[number]["id"];

export const METAL_OPTIONS = [
  { id: "oro", name: "Las doradas", temp: 1 },
  { id: "plata", name: "Las plateadas", temp: -1 },
  { id: "ambos", name: "Las dos por igual, o no sé", temp: 0 },
] as const;
export type MetalId = (typeof METAL_OPTIONS)[number]["id"];

/** Color de ojos. `L`: claridad típica del iris (para el contraste); `temp` como en el cabello. */
export const EYE_OPTIONS = [
  { id: "oscuro", name: "Negros o café oscuro", L: 22, temp: 0 },
  { id: "miel", name: "Café claro o miel", L: 38, temp: 1 },
  { id: "avellana", name: "Avellana (café con verde)", L: 42, temp: 0.5 },
  { id: "verde", name: "Verdes", L: 48, temp: 0.5 },
  { id: "azul", name: "Azules o grises", L: 55, temp: -1 },
] as const;
export type EyeId = (typeof EYE_OPTIONS)[number]["id"];

/**
 * Comparación de telas sobre la foto (como la capa de la asesora). En cada par, `a` es la opción
 * cálida (o viva) y `b` la fría (o suave); la respuesta vale +1 (a), −1 (b) o 0 (no ve diferencia).
 */
export type DrapeId = "metal" | "blanco" | "rosa" | "intensidad";
/** `stops`: degradado para los metales (brillo de lamé). */
export type DrapeFill = { name: string; hex: string; stops?: string[] };
export const DRAPES: { id: DrapeId; title: string; a: DrapeFill; b: DrapeFill }[] = [
  {
    id: "metal",
    title: "Dorado o plateado",
    a: { name: "Dorado", hex: "#C9A13A", stops: ["#9A7621", "#E6C463", "#B48C2C", "#F0D684", "#8C6A1B"] },
    b: { name: "Plateado", hex: "#B9BEC6", stops: ["#8D939B", "#E2E5E9", "#A8AEB6", "#F0F2F4", "#858B93"] },
  },
  { id: "blanco", title: "Marfil o blanco puro", a: { name: "Marfil", hex: "#F1E4C8" }, b: { name: "Blanco puro", hex: "#FFFFFF" } },
  { id: "rosa", title: "Coral o fucsia", a: { name: "Coral", hex: "#EE7457" }, b: { name: "Fucsia", hex: "#CF2179" } },
  {
    id: "intensidad",
    title: "Color vivo o color suave",
    a: { name: "Turquesa vivo", hex: "#009E96" },
    b: { name: "Verde agua suave", hex: "#86A9A4" },
  },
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
  /** Foto para la IA de prueba: la prenda sola, de frente, 3:4 sobre blanco (si falta, se usa `image`). */
  tryon?: string;
  /**
   * Prendas de arriba: hasta dónde puede llegar en la prueba con IA, en fracción del muslo bajo la cadera
   * (0 = cadera, 1 = rodilla). Si la IA la pinta más abajo (pasa cuando la ropa de arriba y de abajo es del
   * mismo color), esa parte vuelve a ser la de la foto. Sin valor, no hay límite.
   */
  hem?: number;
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
    /** Rasgo principal, corto, para la tarjeta de la silueta. */
    hint: string;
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
    hint: "Cintura marcada",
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
    hint: "Caderas más anchas",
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
    hint: "Medidas parejas",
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
    hint: "Más volumen al centro",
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
    hint: "Hombros más anchos",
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
