"""
Limpia una hoja de referencia cuyas líneas guía no son celestes (p. ej., hojas de Gemini, con
líneas grises): detecta las filas de las líneas en el margen izquierdo (solo fondo + línea),
reemplaza esas filas por la fila limpia de arriba y borra las etiquetas de la derecha.
Uso: backend/.venv/Scripts/python recursos/blender/limpiar_hoja.py <entrada> <salida.webp>
"""
import sys

import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.int32)
H, W, _ = im.shape
margin = im[:, 5:int(W * 0.1)].sum(axis=2)
line = (margin < 3 * 247).mean(axis=1) > 0.5
# ensanchar 2 px (bordes suaves de la línea)
for _ in range(2):
    line = line | np.roll(line, 1) | np.roll(line, -1)
rows = np.where(line)[0]
out = im.copy()
for y in rows:
    yy = y - 1
    while yy > 0 and line[yy]:
        yy -= 1
    out[y] = out[yy]
# etiquetas a la derecha (texto) y abajo
out[:, int(W * 0.905):] = 255
out[int(H * 0.93):] = 255
Image.fromarray(out.astype(np.uint8)).save(dst, quality=95)
print("filas de línea:", len(rows))
