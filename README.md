# Lliw Collection

Web de sastrería femenina a medida (Trujillo, Perú): test de colorimetría, estilo y cortes según la silueta, closet virtual con recomendaciones y prueba virtual.

```
lliw-collection/
├── frontend/   Next.js 16 + React + TypeScript + Tailwind 4 + Zustand
├── backend/    FastAPI (Python): intermediario hacia modelos de try-on en Hugging Face
└── .claude/    Skills de diseño (impeccable, taste-skill, hallmark, skills de Emil Kowalski)
```

No hay base de datos: lo que elige la clienta (paleta, silueta, medidas, look, código de descuento) se guarda en su navegador (IndexedDB) y sigue ahí al recargar.

## Frontend

```powershell
cd frontend
pnpm install
pnpm dev
```

Abre http://localhost:3000. Variables opcionales en `frontend/.env.local` (ver `.env.example`).

- Catálogo del taller: `frontend/src/data/catalog.json` + imágenes en `frontend/public/garments/`.
- Paletas, diseños, siluetas y tallas: `frontend/src/lib/data.ts`.
- Test de color y revisión de «Mi foto» con MediaPipe (en el navegador, sin enviar la foto): modelos en `frontend/public/mediapipe/models/`; el runtime WASM se copia de node_modules al hacer `pnpm dev` o `pnpm build`.
- Maniquí 3D (closet y prueba virtual): React Three Fiber. El cuerpo es «Female mannequin» de [minusdegree-cho](https://www.cgtrader.com/designers/minusdegree-cho) (CGTrader, Royalty Free), convertido a `frontend/public/models/mannequin.glb` (704 KB) con `node scripts/convert-mannequin.mjs` desde `assets-src/maniqui/Mannequin_female.FBX` (no se sube a Git). El script también genera `src/data/mannequin-profile.json`: cortes del cuerpo cada ~8 mm sobre los que se arma la ropa. El maniquí y la ropa se deforman con la misma función según busto, cintura, cadera y estatura (`src/lib/three/mannequin.ts`); faldas, vestidos y faldones se balancean al girar. Cada prenda del taller indica en `catalog.json` (`model3d`) qué diseño, color y tela (lisa o rayada) usar en 3D.

## Backend

```powershell
cd backend
uv venv .venv
uv pip install --python .venv -r requirements.txt
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

- `GET /api/health`
- `POST /api/tryon` (multipart: `person`, `garment`, `category` = `upper` | `lower` | `overall`)

Usa Spaces gratuitos de Hugging Face (Leffa y, de respaldo, IDM-VTON). Cada prenda tarda unos 25–60 s. Con un `HF_TOKEN` gratuito en `backend/.env` hay más cuota de GPU.

La pestaña **Prueba virtual → Mi foto** del frontend llama a este backend (`NEXT_PUBLIC_API_URL`). La foto y los looks generados se guardan solo en el navegador de la clienta (IndexedDB), así que repetir una prenda no gasta cuota.

Antes de una demo: probar una generación el mismo día (los Spaces gratuitos pueden estar ocupados o caídos) y llevar un par de resultados descargados de respaldo.

## Despliegue en Vercel (gratis)

Dos proyectos en Vercel desde el mismo repositorio:

1. **Frontend**: Root Directory `frontend`.
2. **Backend**: Root Directory `backend` (runtime de Python, entrada `index.py`). Variables: `HF_TOKEN`, `ALLOWED_ORIGINS` con la URL del frontend.
