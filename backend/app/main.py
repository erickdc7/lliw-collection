"""
API de Lliw Collection.

Hace de intermediario entre el frontend y la IA de prueba de ropa: primero la API de imágenes de OpenAI
(de pago, con topes diarios) y, si no está configurada, se acabó el tope o falla, los modelos gratuitos de
Hugging Face Spaces (Leffa, con IDM-VTON de respaldo). Así las claves no quedan expuestas en el navegador
y se puede cambiar de modelo sin tocar el frontend.
"""

from __future__ import annotations

import io
import logging
import os

# Debe ir antes de cualquier conexión TLS: con SSLKEYLOGFILE definido, el
# OpenSSL de Python en Windows se cae ("no OPENSSL_Applink").
os.environ.pop("SSLKEYLOGFILE", None)

import shutil  # noqa: E402
import tempfile  # noqa: E402
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from PIL import Image, ImageOps
from pydantic import ValidationError

from .limits import LIMITS
from .openai_tryon import LookSpec, OpenAITryOnError, run_openai
from .openai_tryon import enabled as openai_enabled
from .openai_tryon import model as openai_model
from .tryon import TryOnError, run_tryon

load_dotenv()

MAX_UPLOAD = 8 * 1024 * 1024  # 8 MB por imagen
CATEGORIES = {"upper", "lower", "overall"}
CATEGORY_OF = {"bz": "upper", "tp": "upper", "bt": "lower", "dr": "overall"}
TARGET = (768, 1024)

log = logging.getLogger("lliw")

app = FastAPI(title="Lliw Collection API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    # La web puede leer qué motor hizo la prueba (para depurar).
    expose_headers=["X-Tryon-Engine"],
)


@app.get("/api/health")
def health() -> dict:
    return {
        "ok": True,
        "spaces": os.getenv("TRYON_SPACES", "franciszzj/Leffa,yisol/IDM-VTON"),
        "token": bool(os.getenv("HF_TOKEN")),
        "openai": {"enabled": openai_enabled(), "model": openai_model(), **LIMITS.status()},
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


def _client_ip(request: Request) -> str:
    # En Render la IP real llega en X-Forwarded-For (la primera de la lista).
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "?")


def _quota_error(e: TryOnError) -> HTTPException:
    if e.quota:
        return HTTPException(
            429,
            "Se agotó por hoy la cuota gratuita de GPU de Hugging Face. "
            + ("Vuelve a intentarlo mañana." if os.getenv("HF_TOKEN") else "Con un token gratuito de Hugging Face (HF_TOKEN) hay más cuota."),
        )
    return HTTPException(502, str(e))


@app.post("/api/tryon")
async def tryon(
    request: Request,
    person: UploadFile = File(..., description="Foto de cuerpo entero de la clienta"),
    garment: list[UploadFile] = File(..., description="Foto de cada prenda, de frente y con fondo limpio"),
    category: str = Form("upper"),
    spec: str | None = Form(None, description="JSON con las prendas (LookSpec); sin él, una prenda y category"),
) -> Response:
    """
    Con `spec` (la web actual): todas las prendas del look en una sola prueba, con OpenAI si está activo y
    queda tope hoy; si no, con Leffa, una prenda tras otra. Sin `spec` (formato anterior): una prenda, Leffa.
    """
    look: LookSpec | None = None
    if spec:
        try:
            look = LookSpec.model_validate_json(spec)
        except ValidationError as e:
            raise HTTPException(400, "Datos de las prendas no válidos.") from e
        if len(look.garments) != len(garment):
            raise HTTPException(400, "Falta la foto de alguna prenda.")
        categories = [CATEGORY_OF[g.type] for g in look.garments]
    else:
        if category not in CATEGORIES:
            raise HTTPException(400, "category debe ser upper, lower u overall.")
        if len(garment) != 1:
            raise HTTPException(400, "Sin spec se acepta una sola prenda.")
        categories = [category]

    # Privacidad (Ley N.° 29733): la foto de la clienta solo vive en esta carpeta temporal mientras se
    # genera la prueba, y la carpeta se borra apenas se envía la respuesta (o si algo falla).
    folder = Path(tempfile.mkdtemp(prefix="lliw-"))
    try:
        person_path, box = await _save(person, folder, "person")
        garment_paths = [(await _save(g, folder, f"garment{i}"))[0] for i, g in enumerate(garment)]

        engine = "leffa"
        result: Path | None = None
        ip = _client_ip(request)
        if look and openai_enabled() and LIMITS.take(ip):
            try:
                result = await run_in_threadpool(run_openai, person_path, garment_paths, look, ip)
                engine = "openai"
            except OpenAITryOnError as e:
                LIMITS.give_back(ip)
                log.warning("OpenAI falló (%s): %s", e.kind, e)
                if e.kind == "moderation":
                    raise HTTPException(
                        422,
                        "La IA no aceptó esta foto. Prueba con otra foto tuya de cuerpo entero, sola y con ropa.",
                    ) from e
                if e.kind in {"balance", "auth"}:
                    LIMITS.pause(30 * 60)  # sin saldo o sin permiso: no insistir por media hora

        if result is None:
            # Modelo gratuito: una prenda tras otra (el saco y luego el pantalón de un conjunto).
            current = person_path
            for i, (g, cat) in enumerate(zip(garment_paths, categories)):
                try:
                    step = await run_in_threadpool(run_tryon, current, g, cat)
                except TryOnError as e:
                    raise _quota_error(e) from e
                current = step.rename(folder / f"step{i}{step.suffix}")
            result = current

        # Quita las franjas blancas del encaje 3:4: el resultado vuelve con el encuadre de la foto original.
        out = Image.open(result).convert("RGB")
        sx, sy = out.width / TARGET[0], out.height / TARGET[1]
        out = out.crop((round(box[0] * sx), round(box[1] * sy), round(box[2] * sx), round(box[3] * sy)))
        buf = io.BytesIO()
        out.save(buf, format="JPEG", quality=93)
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return Response(
        buf.getvalue(),
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store", "X-Tryon-Engine": engine},
    )
