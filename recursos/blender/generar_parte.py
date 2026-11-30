"""
Genera una pieza 3D (mano, pie…) con Hunyuan3D-2mv desde vistas recortadas.
Uso: backend/.venv/Scripts/python recursos/blender/generar_parte.py <salida.glb> front=<png> back=<png> [left=<png>] [right=<png>] [seed=N]
"""
import os
import shutil
import sys

import truststore

truststore.inject_into_ssl()
from dotenv import load_dotenv  # noqa: E402
from gradio_client import Client, handle_file  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(HERE)), "backend", ".env"))
out = sys.argv[1]
kw = dict(a.split("=", 1) for a in sys.argv[2:])
f = lambda k: handle_file(kw[k]) if k in kw else None  # noqa: E731
c = Client("tencent/Hunyuan3D-2mv", token=None if kw.get("anon") else os.environ.get("HF_TOKEN"), verbose=False)
res = c.predict(
    caption=None, image=None,
    mv_image_front=f("front"), mv_image_back=f("back"), mv_image_left=f("left"), mv_image_right=f("right"),
    steps=50, guidance_scale=5.0, seed=int(kw.get("seed", 7)), octree_resolution=512,
    check_box_rembg=True, num_chunks=8000, randomize_seed=False, api_name="/shape_generation",
)
src = res[0]["value"] if isinstance(res[0], dict) else res[0]
shutil.copy(src, out)
print("listo", out)
