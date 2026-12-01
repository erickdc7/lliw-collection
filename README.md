# Lliw Collection

Web de sastrería femenina a medida (Trujillo, Perú): test de colorimetría, estilo y cortes según la silueta, y un probador virtual (prendas del taller en tu foto o en un maniquí 3D, diseño a medida y cotización por WhatsApp).

```
lliw-collection/
├── frontend/       La web: Next.js 16 + React + TypeScript + Tailwind 4 + Zustand
├── backend/        La API: FastAPI (Python), intermediario hacia los modelos de prueba virtual en Hugging Face
├── recursos/       Lo que no se publica: fuentes y herramientas que generan archivos de la web
│   ├── blender/        scripts del maniquí 3D de cada silueta (sus resultados, en out/, no se suben)
│   ├── originales/     modelos y siluetas descargados (no se suben: su licencia no lo permite)
│   ├── prendas-hd/     fotos originales de las prendas del taller (de ahí salen las de la web)
│   └── pruebas-color/  fotos de prueba del test de color (caras reales: nunca se suben)
├── PRODUCT.md, DESIGN.md   Producto y sistema visual (los lee la skill impeccable desde la raíz)
├── .claude/        Skills de diseño (impeccable, taste-skill, hallmark, skills de Emil Kowalski)
└── .impeccable/    Estado de la skill impeccable
```

No hay base de datos: lo que elige la clienta (paleta, silueta, medidas, look, código de descuento) se guarda en su navegador (IndexedDB) y sigue ahí al recargar.

## Frontend

```powershell
cd frontend
pnpm install
pnpm dev
```

Abre http://localhost:3000. Variables opcionales en `frontend/.env.local` (ver `.env.example`).

- Catálogo del taller: `frontend/src/data/catalog.json` + imágenes en `frontend/public/garments/`: `catalogo/` (sin fondo, para la web y el maniquí 3D) y `tryon/` (768×1024 sobre blanco, para la IA de prueba). Salen de las fotos de producto originales en `recursos/prendas-hd/` con `frontend/scripts/prendas/recortar.py` (quita el fondo liso) y `exportar.py` (iguala el tono de cada conjunto y escribe las dos versiones). Desde la raíz:

```powershell
uv run --no-project --python 3.12 --with numpy --with scipy --with pillow python frontend/scripts/prendas/recortar.py recursos/prendas-hd recortes
uv run --no-project --python 3.12 --with numpy --with scipy --with pillow python frontend/scripts/prendas/exportar.py recortes frontend/public/garments
```
- Paletas, diseños, siluetas y tallas: `frontend/src/lib/data.ts`.
- Test de color y revisión de «Mi foto» con MediaPipe (en el navegador, sin enviar la foto): modelos en `frontend/public/mediapipe/models/`; el runtime WASM se copia de node_modules al hacer `pnpm dev` o `pnpm build`.
- Maniquí 3D (estilo y probador virtual): React Three Fiber. Hay un maniquí propio por silueta (reloj de arena, pera, rectángulo, manzana y triángulo invertido), modelado en Blender (`recursos/blender/`). `node scripts/convert-siluetas.mjs` (desde `frontend/`) los convierte a `frontend/public/models/siluetas/<silueta>.glb` (~700 KB cada uno) y genera `src/data/siluetas/<silueta>.json`: cortes del cuerpo cada 1 cm sobre los que se arma la ropa (torso y brazos separados con `recursos/blender/exportar_partes.py`). El maniquí y la ropa se arman con la misma función (`src/lib/three/mannequin.ts`): en la web se muestra el maniquí de cada silueta tal cual, a 1,65 m; faldas, vestidos y faldones se balancean al girar. Las tarjetas de silueta usan `public/siluetas/<silueta>.webp` (`recursos/blender/render_siluetas_web.py`). Los scripts de `recursos/blender/` se corren desde la raíz del repositorio (cada uno dice cómo en su primera línea). Cada prenda del taller indica en `catalog.json` (`model3d`) qué diseño, color y tela (lisa o rayada) usar en 3D.

## Backend

```powershell
cd backend
uv venv .venv
uv pip install --python .venv -r requirements.txt
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

Pruebas (sin llamar a ninguna IA): `.venv\Scripts\python -m unittest discover -s tests` desde `backend/`, y `pnpm test` desde `frontend/` (con el ejecutor de pruebas de Node, sin instalar nada más).

- `GET /api/health` (incluye si OpenAI está activo y cuántas pruebas de pago se usaron hoy)
- `POST /api/tryon` (multipart: `person`, una o varias `garment` y `spec`, un JSON con el tipo, nombre, color y largo de cada prenda, en el orden de las fotos)

Primero intenta con la **API de imágenes de OpenAI** (`gpt-image-2.6-sunburst`, de pago con saldo prepagado): todo el look en una sola llamada, con instrucciones que el backend arma desde el catálogo (nunca texto libre del navegador). Tiene un tope diario en total (`OPENAI_DAILY_LIMIT`, 20 por defecto) y por visitante (`OPENAI_PER_IP_LIMIT`, 6); pasado el tope, sin saldo o si OpenAI falla, usa los Spaces gratuitos de Hugging Face (Leffa y, de respaldo, IDM-VTON). Con `TRYON_ENGINE=leffa` se apaga OpenAI sin borrar la clave. Todas las variables están en `backend/.env.example`.

Con Hugging Face cada prenda tarda unos 25–60 s, y con un `HF_TOKEN` gratuito hay más cuota de GPU.

La pestaña **Probador virtual → En tu foto** del frontend llama a este backend (`NEXT_PUBLIC_API_URL`). La foto y los looks generados se guardan solo en el navegador de la clienta (IndexedDB), así que repetir una prenda no gasta cuota.

Antes de una demo: probar una generación el mismo día (los Spaces gratuitos pueden estar ocupados o caídos) y llevar un par de resultados descargados de respaldo.

## Despliegue (gratis)

1. **Frontend en Vercel**: Root Directory `frontend`. Variable `NEXT_PUBLIC_API_URL` con la URL del backend.
2. **Backend en Render**: servicio web de Python con la carpeta `backend` (Python 3.12). Instala `requirements.txt` y el comando de inicio levanta `app.main:app` con uvicorn en el puerto que da Render (`$PORT`). Variables: `OPENAI_API_KEY` (opcional), `OPENAI_DAILY_LIMIT`, `OPENAI_PER_IP_LIMIT`, `HF_TOKEN` y `ALLOWED_ORIGINS` con la URL del frontend. En el plan gratuito el servicio se duerme tras 15 minutos sin uso y la primera prueba después tarda alrededor de un minuto más.

`backend/vercel.json` e `index.py` permiten publicar el backend también en Vercel (runtime de Python), si algún día se cambia de Render.
