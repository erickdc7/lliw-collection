"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { del, get, set } from "idb-keyval";
import {
  SEASONS,
  type CatalogItem,
  type SeasonName,
  type SilhouetteKey,
  type Slot,
} from "./data";

export type SlotChoice = { k: string; c: number };
export type Outfit = { mode: "sep" | "dress" } & Record<Slot, SlotChoice>;

export type SkinResult = {
  hex: string;
  L: number;
  depth: string;
  undertone: "cálido" | "frío" | "neutro";
  /** Contraste entre piel, cabello y ojos. */
  contrast?: "alto" | "medio" | "bajo";
  /** Si el subtono es neutro: hacia dónde tira. */
  lean?: "cálido" | "frío";
  /** Estación vecina cuando el resultado quedó cerca del límite. */
  near?: SeasonName;
  /** Test hecho sin foto: solo con respuestas (menos preciso). */
  noPhoto?: boolean;
};

/** Look vacío: la clienta lo arma desde cero (los colores son los que se usan al elegir un diseño). */
export const DEFAULT_OUTFIT: Outfit = {
  mode: "sep",
  bz: { k: "ninguno", c: 0 },
  tp: { k: "ninguno", c: 7 },
  bt: { k: "ninguno", c: 6 },
  dr: { k: "ninguno", c: 0 },
};

type State = {
  season: SeasonName | null;
  skin: SkinResult | null;
  hair: string;
  silhouette: SilhouetteKey | null;
  ease: number;
  outfit: Outfit;
  code: string | null;
  customItems: CatalogItem[];
  hydrated: boolean;

  setResult: (season: SeasonName, skin: SkinResult, hair: string) => void;
  setSilhouette: (s: SilhouetteKey) => void;
  setEase: (e: number) => void;
  setOutfit: (fn: (o: Outfit) => Outfit) => void;
  setCode: (code: string) => void;
  addCustomItem: (item: CatalogItem) => void;
  removeCustomItem: (id: string) => void;
};

/** IndexedDB: aguanta fotos de prendas, que no caben en localStorage. */
const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: (name, value) => set(name, value),
  removeItem: (name) => del(name),
};

export const useLliw = create<State>()(
  persist(
    (setState) => ({
      season: null,
      skin: null,
      hair: "#2B1B14",
      silhouette: null,
      ease: 1,
      outfit: DEFAULT_OUTFIT,
      code: null,
      customItems: [],
      hydrated: false,

      setResult: (season, skin, hair) =>
        setState((s) => ({
          season,
          skin,
          hair,
          outfit: {
            ...s.outfit,
            bz: { ...s.outfit.bz, c: 0 },
            tp: { ...s.outfit.tp, c: 7 },
            bt: { ...s.outfit.bt, c: 6 },
            dr: { ...s.outfit.dr, c: 0 },
          },
        })),
      setSilhouette: (silhouette) => setState({ silhouette }),
      setEase: (ease) => setState({ ease }),
      setOutfit: (fn) => setState((s) => ({ outfit: fn(s.outfit) })),
      setCode: (code) => setState({ code }),
      addCustomItem: (item) => setState((s) => ({ customItems: [...s.customItems, item] })),
      removeCustomItem: (id) =>
        setState((s) => ({ customItems: s.customItems.filter((c) => c.id !== id) })),
    }),
    {
      name: "lliw-collection",
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      skipHydration: true,
      partialize: ({ hydrated: _h, ...rest }) => {
        void _h;
        return Object.fromEntries(
          Object.entries(rest).filter(([, v]) => typeof v !== "function"),
        ) as Partial<State>;
      },
      onRehydrateStorage: () => () => {
        useLliw.setState({ hydrated: true });
      },
    },
  ),
);

/** Paleta activa: la del test o Invierno como base. */
export const usePalette = () => {
  const season = useLliw((s) => s.season);
  return SEASONS[season ?? "Invierno"].colors;
};
