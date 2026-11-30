"""
De los recortes (PNG con alfa) a los archivos de la web:
- public/garments/<id>.webp: catálogo, sin fondo, recortado a la prenda con un margen chico.
- public/garments/tryon/<id>.jpg: para la IA de prueba, 768x1024 (3:4) sobre blanco, centrada y con margen.
Antes, iguala el tono de las piezas de cada conjunto (la que se ajusta toma el tono de la otra).

Uso (desde la raíz): python frontend/scripts/prendas/exportar.py <carpeta_recortes> frontend/public/garments
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

cut, out = Path(sys.argv[1]), Path(sys.argv[2])
(out / "tryon").mkdir(parents=True, exist_ok=True)

# pieza a ajustar -> pieza de referencia
MATCH = {"conj1-pant": "conj1-saco", "conj2-saco": "conj2-pant", "conj3-saco": "conj3-pant"}


def fabric(a):
    m = ndi.binary_erosion(a[..., 3] == 255, iterations=6)
    px = a[..., :3][m].astype(float)
    L = px.mean(1)
    lo, hi = np.percentile(L, [25, 75])
    return np.median(px[(L >= lo) & (L <= hi)], 0)


ids = sorted(p.stem for p in cut.glob("*.png"))
imgs = {i: np.asarray(Image.open(cut / f"{i}.png")).copy() for i in ids}
for i, ref in MATCH.items():
    gain = fabric(imgs[ref]) / fabric(imgs[i])
    a = imgs[i].astype(float)
    a[..., :3] = np.clip(a[..., :3] * gain, 0, 255)
    imgs[i] = a.round().astype(np.uint8)
    print(f"{i}: tono igualado a {ref}, ganancia {gain.round(3)}")

for i in ids:
    a = imgs[i]
    ys, xs = np.nonzero(a[..., 3] > 8)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    im = Image.fromarray(a, "RGBA").crop((x0, y0, x1, y1))
    w, h = im.size
    # Catálogo: margen de 2,5 % y hasta 1000 px de alto.
    pad = round(0.025 * max(w, h))
    cat = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    cat.paste(im, (pad, pad))
    if cat.height > 1000:
        cat = cat.resize((round(cat.width * 1000 / cat.height), 1000), Image.LANCZOS)
    cat.save(out / f"{i}.webp", "WEBP", quality=88, method=6, alpha_quality=100)
    # IA: 768x1024 blanco, la prenda dentro del 88 % del alto y del ancho, centrada.
    W, H = 768, 1024
    s = min(W * 0.88 / w, H * 0.88 / h)
    g = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
    canvas = Image.new("RGBA", (W, H), (255, 255, 255, 255))
    canvas.alpha_composite(g, ((W - g.width) // 2, (H - g.height) // 2))
    canvas.convert("RGB").save(out / "tryon" / f"{i}.jpg", "JPEG", quality=92)
    kb = (out / f"{i}.webp").stat().st_size // 1024
    print(f"{i:15s} catálogo {cat.size} {kb} KB | IA {g.size} en 768x1024")
