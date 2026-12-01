"""
Virtual Try-On con la API de imágenes de OpenAI (de pago, con saldo prepagado).

A diferencia de Leffa, este modelo recibe instrucciones: el prompt se arma aquí, en el servidor, con datos
de formato fijo que manda la web (tipo de prenda, nombre del catálogo, color, largo y lo que la revisión
de la foto encontró). Nunca se usa texto libre del navegador: si no, cualquiera podría gastar el saldo en
imágenes que no tienen nada que ver con el probador.

Todas las prendas de un look van en una sola llamada (la foto de la clienta más una foto por prenda), así
cuesta una sola imagen y el saco y el pantalón quedan coherentes entre sí.
"""

from __future__ import annotations

import base64
import hashlib
import os
import re
import threading
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, field_validator

import openai

# El tamaño de salida es el mismo del lienzo que arma main.py (3:4): así el resultado calza píxel a píxel
# con la foto y el pegado selectivo de la web funciona. 768 y 1024 son múltiplos de 16, como pide la API.
SIZE = "768x1024"


def model() -> str:
    return os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-2.6-sunburst")


def quality() -> str:
    return os.getenv("OPENAI_IMAGE_QUALITY", "high")


def complexity() -> str:
    # «low»: la documentación dice que una complejidad alta «puede introducir cambios no deseados»; para
    # una edición acotada (cambiar solo la ropa) conviene la baja.
    return os.getenv("OPENAI_IMAGE_COMPLEXITY", "low")


def enabled() -> bool:
    return bool(os.getenv("OPENAI_API_KEY")) and os.getenv("TRYON_ENGINE", "openai").lower() == "openai"


class OpenAITryOnError(RuntimeError):
    """kind: «balance» (sin saldo), «auth» (clave o verificación), «moderation» (foto rechazada) o «error»."""

    def __init__(self, msg: str, kind: str = "error"):
        super().__init__(msg)
        self.kind = kind


# ---------- Lo que manda la web (formato fijo, validado) ----------

_SAFE = re.compile(r"[^\w\s·\-/.,'ºª°]", re.UNICODE)


class GarmentSpec(BaseModel):
    type: Literal["bz", "tp", "bt", "dr"]
    name: str = Field(min_length=1, max_length=80)
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    hem: float | None = Field(default=None, ge=0, le=1.5)

    @field_validator("name")
    @classmethod
    def _clean(cls, v: str) -> str:
        # Solo letras, números y signos de un nombre de catálogo; nada de instrucciones.
        return re.sub(r"\s+", " ", _SAFE.sub("", v)).strip()[:80] or "prenda"


class LookSpec(BaseModel):
    garments: list[GarmentSpec] = Field(min_length=1, max_length=3)
    #: La revisión de la foto vio la ropa de arriba y de abajo casi del mismo color.
    same_color: bool = False
    #: 0 la primera vez; sube con cada «Otra versión» y cambia el énfasis del prompt.
    attempt: int = Field(default=0, ge=0, le=50)


# ---------- El prompt ----------


def _hem(h: float | None) -> str:
    """Largo de una prenda de arriba, de la fracción del muslo bajo la cadera (0 = cadera, 1 = rodilla)."""
    if h is None:
        return ""
    if h < 0.2:
        return "it ends just below the hip line"
    if h < 0.5:
        return "it ends at the upper thigh"
    if h < 0.75:
        return "it ends at mid-thigh"
    return "it ends just above the knee"


def _describe(g: GarmentSpec) -> tuple[str, str]:
    """(qué es la prenda, cómo se pone)."""
    color = f", main color {g.color}" if g.color else ""
    label = f'catalog name "{g.name}"{color}'
    if g.type == "bz":
        vest = g.name.lower().startswith("chaleco")
        what = f"a sleeveless tailored vest ({label})" if vest else f"a tailored blazer ({label})"
        how = "worn as the outer layer over her current top"
        if g.hem is not None:
            how += f"; {_hem(g.hem)}, exactly as long as in the reference"
        return what, how
    if g.type == "tp":
        return f"a blouse ({label})", "replacing her current top"
    if g.type == "bt":
        return (
            f"tailored trousers ({label})",
            "replacing her current trousers, jeans or skirt, full length down to her ankles",
        )
    return f"a dress ({label})", "replacing her current outfit"


_ATTEMPTS = [
    "",
    "This is a second attempt: be especially faithful to the reference garment's length, silhouette and "
    "details, and leave everything outside the garment untouched.",
    "Be conservative: modify only the area that the new garment covers on her body, nothing else.",
    "Focus on a natural, tailored fit: the garment should look made to her measurements, with realistic "
    "drape and folds, without changing her body shape.",
]


def build_prompt(spec: LookSpec) -> str:
    refs = []
    tasks = []
    for i, g in enumerate(spec.garments, start=2):
        what, how = _describe(g)
        refs.append(f"- Image {i}: the garment to put on her, {what}. Ignore the white background around it.")
        tasks.append(f"- Dress her in the garment from image {i}, {how}.")
    lines = [
        "Edit a real customer photo for the virtual fitting room of a women's tailoring studio.",
        "",
        "Input images:",
        "- Image 1: the customer (the subject). She must look exactly like herself.",
        *refs,
        "",
        "Task: change only her clothing.",
        *tasks,
        "",
        "Garment fidelity: reproduce each reference garment exactly: the same fabric, color, texture, pattern, "
        "lapels, collar, buttons, pockets, sleeve length and overall length. Do not invent details, prints or "
        "logos. Fit each garment naturally to her existing pose and body geometry, as if tailored to her "
        "measurements, with realistic drape, folds and shadows that match the lighting of her photo.",
        "",
        "Keep unchanged: her face, facial features, expression, skin tone, hair and hairstyle, hands, body "
        "shape, proportions and pose; any clothing not mentioned above; the background, lighting, camera "
        "angle, framing and image quality. Do not change her face, facial features, skin tone, body shape, "
        "pose, or identity in any way. Do not add accessories, jewelry, bags, text, logos or watermarks. Do "
        "not crop, zoom, pad or reframe the image: keep the same composition and size so it lines up with "
        "the original photo.",
    ]
    if spec.same_color and any(g.type == "bz" for g in spec.garments) and not any(g.type == "bt" for g in spec.garments):
        lines += [
            "",
            "Her current top and bottom are almost the same color. Do not extend the new garment over her "
            "legs: it must end exactly at the stated length, and her current trousers or skirt stay as they are.",
        ]
    extra = _ATTEMPTS[spec.attempt % len(_ATTEMPTS)]
    if extra:
        lines += ["", extra]
    return "\n".join(lines)


# ---------- La llamada ----------

# Un solo cliente para todas las pruebas: reutiliza la conexión con OpenAI (sin repetir el saludo TLS en cada
# prueba). Si la clave cambia (otra variable de entorno), se crea uno nuevo.
_client: openai.OpenAI | None = None
_client_key: str | None = None
_client_lock = threading.Lock()


def _openai() -> openai.OpenAI:
    global _client, _client_key
    key = os.getenv("OPENAI_API_KEY")
    with _client_lock:
        if _client is None or key != _client_key:
            _client = openai.OpenAI(api_key=key, timeout=180, max_retries=1)
            _client_key = key
        return _client


def run_openai(person: Path, garments: list[Path], spec: LookSpec, client_id: str) -> Path:
    """Devuelve la ruta del resultado (JPEG de 768 × 1024), junto a la foto de la clienta."""
    client = _openai()
    files = [person.open("rb"), *(g.open("rb") for g in garments)]
    try:
        r = client.images.edit(
            model=model(),
            image=files,
            prompt=build_prompt(spec),
            size=SIZE,
            quality=quality(),  # type: ignore[arg-type]
            complexity=complexity(),  # type: ignore[arg-type]
            output_format="jpeg",
            output_compression=92,
            n=1,
            # Identificador anónimo de quien pide (la IP con hash): OpenAI lo usa para detectar abusos.
            safety_identifier=hashlib.sha256(client_id.encode()).hexdigest()[:32],
        )
    except openai.APIStatusError as e:
        code = str(getattr(e, "code", "") or "")
        if code in {"credit_balance_exhausted", "insufficient_quota"}:
            raise OpenAITryOnError("Sin saldo en OpenAI.", "balance") from e
        if code == "moderation_blocked":
            raise OpenAITryOnError("OpenAI rechazó la foto.", "moderation") from e
        if e.status_code in (401, 403):
            raise OpenAITryOnError(f"OpenAI no aceptó la clave o falta verificar la organización ({code}).", "auth") from e
        raise OpenAITryOnError(f"OpenAI respondió {e.status_code}: {code or str(e)[:160]}") from e
    except openai.APIError as e:  # conexión, tiempo de espera
        raise OpenAITryOnError(f"No se pudo hablar con OpenAI: {type(e).__name__}") from e
    finally:
        for f in files:
            f.close()
    data = r.data[0].b64_json if r.data else None
    if not data:
        raise OpenAITryOnError("OpenAI no devolvió imagen.")
    out = person.parent / "result.jpg"
    out.write_bytes(base64.b64decode(data))
    return out
