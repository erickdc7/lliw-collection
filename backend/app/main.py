"""
API de Lliw Collection.

Hace de intermediario entre el frontend y un modelo de Virtual Try-On alojado
gratis en Hugging Face Spaces (Leffa, con IDM-VTON de respaldo). Así el token de Hugging
Face no queda expuesto en el navegador y se puede cambiar de modelo sin tocar
el frontend.
"""

from __future__ import annotations

import io
import os

# Debe ir antes de cualquier conexión TLS: con SSLKEYLOGFILE definido, el
# OpenSSL de Python en Windows se cae ("no OPENSSL_Applink").
os.environ.pop("SSLKEYLOGFILE", None)

import shutil  # noqa: E402
import tempfile  # noqa: E402
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from PIL import Image, ImageOps

from .tryon import TryOnError, run_tryon

load_dotenv()

MAX_UPLOAD = 8 * 1024 * 1024  # 8 MB por imagen
CATEGORIES = {"upper", "lower", "overall"}
TARGET = (768, 1024)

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


async def _save(upload: UploadFile, folder: Path, name: str) -> tuple[Path, tuple[int, int, int, int]]:
    """Normaliza la imagen como esperan los modelos: fondo blanco, proporción 3:4, 768×1024.

    Devuelve también la caja (x0, y0, x1, y1) donde quedó la foto original, para recortar el resultado.
    """
    data = await upload.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, f"«{name}» pesa más de 8 MB.")
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, f"«{name}» no es una imagen válida.") from e
    im = im.convert("RGBA")
    flat = Image.new("RGB", im.size, "white")
    flat.paste(im, mask=im.getchannel("A"))
    canvas = Image.new("RGB", TARGET, "white")
    fitted = ImageOps.contain(flat, TARGET, Image.Resampling.LANCZOS)
    x0 = (TARGET[0] - fitted.width) // 2
    y0 = (TARGET[1] - fitted.height) // 2
    canvas.paste(fitted, (x0, y0))
    path = folder / f"{name}.jpg"
    canvas.save(path, quality=92)
    return path, (x0, y0, x0 + fitted.width, y0 + fitted.height)


@app.post("/api/tryon")
async def tryon(
    person: UploadFile = File(..., description="Foto de cuerpo entero de la clienta"),
    garment: UploadFile = File(..., description="Foto de la prenda, de frente y con fondo limpio"),
    category: str = Form("upper"),
) -> Response:
    if category not in CATEGORIES:
        raise HTTPException(400, "category debe ser upper, lower u overall.")
    # Privacidad (Ley N.° 29733): la foto de la clienta solo vive en esta carpeta temporal mientras se
    # genera la prueba, y la carpeta se borra apenas se envía la respuesta (o si algo falla).
    folder = Path(tempfile.mkdtemp(prefix="lliw-"))
    try:
        person_path, box = await _save(person, folder, "person")
        garment_path, _ = await _save(garment, folder, "garment")
        try:
            result = await run_in_threadpool(run_tryon, person_path, garment_path, category)
        except TryOnError as e:
            if e.quota:
                raise HTTPException(
                    429,
                    "Se agotó por hoy la cuota gratuita de GPU de Hugging Face. "
                    + ("Vuelve a intentarlo mañana." if os.getenv("HF_TOKEN") else "Con un token gratuito de Hugging Face (HF_TOKEN) hay más cuota."),
                ) from e
            raise HTTPException(502, str(e)) from e
        # Quita las franjas blancas del encaje 3:4: el resultado vuelve con el encuadre de la foto original.
        out = Image.open(result).convert("RGB")
        sx, sy = out.width / TARGET[0], out.height / TARGET[1]
        out = out.crop((round(box[0] * sx), round(box[1] * sy), round(box[2] * sx), round(box[3] * sy)))
        buf = io.BytesIO()
        out.save(buf, format="JPEG", quality=93)
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return Response(buf.getvalue(), media_type="image/jpeg", headers={"Cache-Control": "no-store"})
