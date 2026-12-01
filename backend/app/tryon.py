"""
Virtual Try-On con Spaces gratuitos de Hugging Face.

Se prueba cada proveedor en orden; si uno está caído o sin cuota, se pasa al
siguiente. Las firmas se verificaron con `Client(...).view_api()`:

- franciszzj/Leffa  -> /leffa_predict_vt  (upper_body, lower_body, dresses)
- yisol/IDM-VTON    -> /tryon             (solo parte superior)

(zhengchong/CatVTON estaba en RUNTIME_ERROR al revisarlo; se puede agregar
cuando vuelva.)
"""

from __future__ import annotations

import os
import shutil
import threading
from pathlib import Path
from typing import Callable

from gradio_client import Client, handle_file


class TryOnError(RuntimeError):
    def __init__(self, msg: str, quota: bool = False):
        super().__init__(msg)
        self.quota = quota


def _token() -> str | None:
    return os.getenv("HF_TOKEN") or None


# Al crearse, el cliente de un Space descarga su configuración (y a veces el Space tarda en contestar): se
# crea una vez por Space y token y se reutiliza. Si una prueba con ese Space falla, se olvida y la siguiente
# vez se crea de nuevo (el Space pudo reiniciarse o cambiar).
_clients: dict[tuple[str, str | None], Client] = {}
_clients_lock = threading.Lock()


def _client(space: str) -> Client:
    key = (space, _token())
    with _clients_lock:
        client = _clients.get(key)
        if client is None:
            client = Client(space, token=key[1], verbose=False)
            _clients[key] = client
        return client


def _forget(space: str) -> None:
    with _clients_lock:
        for key in [k for k in _clients if k[0] == space]:
            del _clients[key]


def _path_of(out) -> str:
    """gradio_client devuelve una ruta o un dict con 'path'."""
    if isinstance(out, (list, tuple)):
        out = out[0]
    if isinstance(out, dict):
        out = out.get("path") or out.get("url")
    if not out:
        raise TryOnError("El modelo no devolvió imagen.")
    return str(out)


def _leffa(person: Path, garment: Path, category: str) -> str:
    kind = {"upper": "upper_body", "lower": "lower_body", "overall": "dresses"}[category]
    client = _client("franciszzj/Leffa")
    # El Space ha cambiado entre pedir "False" (texto) y False (booleano): se prueban ambos.
    last: Exception | None = None
    for no in (False, "False"):
        try:
            out = client.predict(
                src_image_path=handle_file(str(person)),
                ref_image_path=handle_file(str(garment)),
                ref_acceleration=no,
                step=30,
                scale=2.5,
                seed=42,
                vt_model_type="viton_hd" if category == "upper" else "dress_code",
                vt_garment_type=kind,
                vt_repaint=no,
                api_name="/leffa_predict_vt",
            )
            return _path_of(out)
        except Exception as e:  # noqa: BLE001
            if "is not in the list of choices" not in str(e):
                raise
            last = e
    raise TryOnError(str(last))


def _idm(person: Path, garment: Path, category: str) -> str:
    if category != "upper":
        raise TryOnError("IDM-VTON solo admite prendas de la parte superior.")
    client = _client("yisol/IDM-VTON")
    out = client.predict(
        dict={"background": handle_file(str(person)), "layers": [], "composite": None},
        garm_img=handle_file(str(garment)),
        garment_des="women's tailored garment",
        is_checked=True,
        is_checked_crop=False,
        denoise_steps=30,
        seed=42,
        api_name="/tryon",
    )
    return _path_of(out)


PROVIDERS: dict[str, Callable[[Path, Path, str], str]] = {
    "franciszzj/Leffa": _leffa,
    "yisol/IDM-VTON": _idm,
}


def run_tryon(person: Path, garment: Path, category: str) -> Path:
    order = [s.strip() for s in os.getenv("TRYON_SPACES", ",".join(PROVIDERS)).split(",") if s.strip()]
    errors: list[str] = []
    for space in order:
        fn = PROVIDERS.get(space)
        if not fn:
            errors.append(f"{space}: proveedor desconocido")
            continue
        try:
            src = Path(fn(person, garment, category))
            dst = person.parent / f"result{src.suffix or '.png'}"
            shutil.copy(src, dst)
            # Privacidad (Ley N.° 29733): no dejar copias en la caché de descargas del cliente de Gradio.
            src.unlink(missing_ok=True)
            return dst
        except Exception as e:  # noqa: BLE001 - se informa y se prueba el siguiente
            _forget(space)
            errors.append(f"{space}: {type(e).__name__}: {str(e)[:160]}")
    quota = any("quota" in e.lower() for e in errors)
    raise TryOnError("Ningún modelo respondió. " + " | ".join(errors), quota=quota)
