"""
API de Lliw Collection.

Hace de intermediario entre el frontend y un modelo de Virtual Try-On alojado
gratis en Hugging Face Spaces (Leffa, con IDM-VTON de respaldo). Así el token de Hugging
Face no queda expuesto en el navegador y se puede cambiar de modelo sin tocar
el frontend.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .tryon import TryOnError, run_tryon

load_dotenv()

MAX_UPLOAD = 8 * 1024 * 1024  # 8 MB por imagen
CATEGORIES = {"upper", "lower", "overall"}

app = FastAPI(title="Lliw Collection API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    return {
        "ok": True,
        "spaces": os.getenv("TRYON_SPACES", "franciszzj/Leffa,yisol/IDM-VTON"),
        "token": bool(os.getenv("HF_TOKEN")),
    }


async def _save(upload: UploadFile, folder: Path, name: str) -> Path:
    if not (upload.content_type or "").startswith("image/"):
        raise HTTPException(400, f"«{name}» debe ser una imagen.")
    data = await upload.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, f"«{name}» pesa más de 8 MB.")
    path = folder / f"{name}{Path(upload.filename or '').suffix or '.png'}"
    path.write_bytes(data)
    return path


@app.post("/api/tryon")
async def tryon(
    person: UploadFile = File(..., description="Foto de cuerpo entero de la clienta"),
    garment: UploadFile = File(..., description="Foto de la prenda, de frente y con fondo limpio"),
    category: str = Form("upper"),
) -> FileResponse:
    if category not in CATEGORIES:
        raise HTTPException(400, "category debe ser upper, lower u overall.")
    folder = Path(tempfile.mkdtemp(prefix="lliw-"))
    person_path = await _save(person, folder, "person")
    garment_path = await _save(garment, folder, "garment")
    try:
        result = run_tryon(person_path, garment_path, category)
    except TryOnError as e:
        raise HTTPException(502, str(e)) from e
    return FileResponse(result, media_type="image/webp" if result.suffix == ".webp" else "image/png")
