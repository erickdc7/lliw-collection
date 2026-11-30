"""
Genera el maniquí 3D desde las vistas recortadas con Hunyuan3D-2mv (Hugging Face, gratis con
el token de backend/.env). Guarda el GLB en recursos/blender/out/hunyuan-<nombre>[-<etiqueta>].glb.
Uso: backend/.venv/Scripts/python recursos/blender/generar_hunyuan.py reloj [lado: left|right] [pasos] [resolución] [semilla]
"""
import os
import shutil
import sys
import time

import truststore

truststore.inject_into_ssl()
from dotenv import load_dotenv  # noqa: E402
from gradio_client import Client, handle_file  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # raíz del repo
load_dotenv(os.path.join(ROOT, "backend", ".env"))
name = sys.argv[1] if len(sys.argv) > 1 else "reloj"
side = sys.argv[2] if len(sys.argv) > 2 else "left"
steps = int(sys.argv[3]) if len(sys.argv) > 3 else 30
octree = int(sys.argv[4]) if len(sys.argv) > 4 else 384
seed = int(sys.argv[5]) if len(sys.argv) > 5 else 1234
V = os.path.join(HERE, "out", "vistas")
c = Client("tencent/Hunyuan3D-2mv", token=os.environ.get("HF_TOKEN"), verbose=False)
t = time.time()
res = c.predict(
    caption=None,
    image=None,
    mv_image_front=handle_file(os.path.join(V, f"{name}-frente.png")),
    mv_image_back=handle_file(os.path.join(V, f"{name}-espalda.png")),
    mv_image_left=handle_file(os.path.join(V, f"{name}-perfil.png")) if side == "left" else None,
    mv_image_right=handle_file(os.path.join(V, f"{name}-perfil.png")) if side == "right" else None,
    steps=steps,
    guidance_scale=5.0,
    seed=seed,
    octree_resolution=octree,
    check_box_rembg=True,
    num_chunks=8000,
    randomize_seed=False,
    api_name="/shape_generation",
)
src = res[0]["value"] if isinstance(res[0], dict) else res[0]
dst = os.path.join(HERE, "out", f"hunyuan-{name}-{side}.glb")
shutil.copy(src, dst)
print("listo", dst, f"{time.time() - t:.0f}s", res[2] if len(res) > 2 else "")
