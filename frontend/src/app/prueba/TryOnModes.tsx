"use client";

import { useEffect, useState } from "react";
import { Camera, PersonStanding } from "lucide-react";
import { Fitting } from "./Fitting";
import { PhotoTryOn } from "./PhotoTryOn";

type Mode = "maniqui" | "foto";

export function TryOnModes() {
  const [mode, setMode] = useState<Mode>("maniqui");
  // /prueba?modo=foto abre directamente la pestaña «Mi foto».
  // (Se lee tras montar para no desalinear el HTML prerenderizado.)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("modo") !== "foto") return;
    const id = requestAnimationFrame(() => setMode("foto"));
    return () => cancelAnimationFrame(id);
  }, []);
  const tabs: [Mode, string, typeof Camera][] = [
    ["maniqui", "Maniquí", PersonStanding],
    ["foto", "Mi foto", Camera],
  ];
  return (
    <div>
      <div role="tablist" aria-label="Modo de prueba" className="mb-8 inline-flex rounded-full border border-line bg-card p-1">
        {tabs.map(([m, label, Icon]) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={mode === m}
            aria-controls={`panel-${m}`}
            onClick={() => setMode(m)}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-[0.95rem] transition-colors duration-150 ${
              mode === m ? "bg-wine text-on-wine" : "text-ink hover:bg-blush"
            }`}
          >
            <Icon aria-hidden size={18} strokeWidth={1.75} />
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${mode}`}>
        {mode === "maniqui" ? <Fitting /> : <PhotoTryOn />}
      </div>
    </div>
  );
}
