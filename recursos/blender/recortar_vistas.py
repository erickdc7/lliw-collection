"""
Recorta las vistas de una hoja de referencia (frente | perfil | espalda) en imágenes cuadradas,
fondo blanco y sin las líneas guía, para generar el 3D con Hunyuan3D-2mv.
Uso: backend/.venv/Scripts/python recursos/blender/recortar_vistas.py recursos/originales/siluetas/reloj.webp reloj
"""
import os
import sys

import numpy as np
from PIL import Image

src, name = sys.argv[1], sys.argv[2]
out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "vistas")
os.makedirs(out_dir, exist_ok=True)
im = np.asarray(Image.open(src).convert("RGB")).astype(np.int32)
H, W, _ = im.shape
r, g, b = im[..., 0], im[..., 1], im[..., 2]
blue = (b - r) > 6  # incluye el borde suave de las líneas
clean = im.copy()
# Líneas guía: cada píxel azul toma el color del píxel de 3 filas arriba (cuerpo o fondo).
ys, xs = np.where(blue)
for y, x in zip(ys, xs):
    yy = y - 3
    while yy > 0 and blue[yy, x]:
        yy -= 1
    clean[y, x] = clean[yy, x]
clean[:, int(W * 0.92):] = 255  # etiquetas
clean[int(H * 0.93):] = 255
body = clean.sum(axis=2) < 3 * 236
cols = body.any(axis=0)
runs, x = [], 0
while x < W:
    if cols[x]:
        x0 = x
        while x < W and cols[x]:
            x += 1
        runs.append([x0, x])
    x += 1
merged = []
for a, c in runs:
    if merged and a - merged[-1][1] < 25:
        merged[-1][1] = c
    else:
        merged.append([a, c])
figs = sorted(sorted(merged, key=lambda q: q[1] - q[0], reverse=True)[:3])
labels = ["frente", "perfil", "espalda"] if len(figs) == 3 else ["tres-cuartos", "espalda-tres-cuartos"]
for (a, c), lab in zip(figs, labels):
    rows = np.where(body[:, a:c].any(axis=1))[0]
    y0, y1 = rows.min(), rows.max()
    h = y1 - y0
    side = int(h * 1.12)
    cx = (a + c) // 2
    cy = (y0 + y1) // 2
    canvas = np.full((side, side, 3), 255, np.uint8)
    sx0, sy0 = cx - side // 2, cy - side // 2
    for yy in range(side):
        y = sy0 + yy
        if 0 <= y < H:
            # Solo las columnas de esta figura (las vecinas quedan fuera).
            xa, xb = max(0, sx0, a - 12), min(W, sx0 + side, c + 12)
            canvas[yy, xa - sx0 : xb - sx0] = clean[y, xa:xb]
    # Solo la figura: lo que no es cuerpo (fondo con sombras leves) se deja blanco.
    Image.fromarray(canvas).resize((768, 768), Image.LANCZOS).save(os.path.join(out_dir, f"{name}-{lab}.png"))
    print(lab, "x", a, c, "alto", h)
