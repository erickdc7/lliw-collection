"""
Recorta las vistas de una hoja de primer plano (mano o pie: 4 vistas lado a lado, fondo blanco)
en imágenes cuadradas y mide cada figura (para ver si las vistas son coherentes entre sí).
Uso: backend/.venv/Scripts/python recursos/blender/recortar_partes.py <hoja> <nombre> <vista1,vista2,...>
"""
import os
import sys

import numpy as np
from PIL import Image

src, name, labels = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "vistas")
os.makedirs(out_dir, exist_ok=True)
im = np.asarray(Image.open(src).convert("RGB")).astype(np.int32)
H, W, _ = im.shape
body = im.sum(axis=2) < 3 * 240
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
    if merged and a - merged[-1][1] < 12:
        merged[-1][1] = c
    else:
        merged.append([a, c])
figs = sorted(sorted(merged, key=lambda q: q[1] - q[0], reverse=True)[: len(labels)])
for (a, c), lab in zip(figs, labels):
    rows = np.where(body[:, a:c].any(axis=1))[0]
    y0, y1 = rows.min(), rows.max()
    side = int(max(y1 - y0, c - a) * 1.15)
    canvas = np.full((side, side, 3), 255, np.uint8)
    ox, oy = side // 2 - (a + c) // 2, side // 2 - (y0 + y1) // 2
    for y in range(y0, y1 + 1):
        canvas[y + oy, a + ox : c + ox] = im[y, a:c]
    Image.fromarray(canvas).resize((768, 768), Image.LANCZOS).save(os.path.join(out_dir, f"{name}-{lab}.png"))
    # Medidas: alto total, ancho máximo y ancho a 1/3 del alto (pierna o antebrazo).
    w3 = body[y0 + (y1 - y0) // 3, a:c].sum()
    print(f"{lab:10s} x {a}-{c} alto {y1 - y0} ancho {c - a} ancho_1/3 {w3}")
