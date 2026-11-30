"""Gráfico de perfiles (referencia gruesa vs cuerpo fino). Uso: python recursos/blender/plot_perfiles.py reloj"""
import sys
import numpy as np
from PIL import Image, ImageDraw
name = sys.argv[1] if len(sys.argv) > 1 else "reloj"
R, P = np.load(f"recursos/blender/out/perfiles-{name}.npy")
S = R.shape[0]
W, Hh = 700, 700
im = Image.new("RGB", (W, Hh), "white"); d = ImageDraw.Draw(im)
cols = [(200, 0, 0), (0, 120, 0), (0, 0, 200), (150, 0, 150)]
names = ["semiancho frente", "hueco piernas", "borde delantero", "borde trasero"]
for k in range(4):
    for arr, thin in ((R, False), (P, True)):
        pts = [None if np.isnan(arr[i, k]) else (60 + arr[i, k] * W * 3.2, Hh - 20 - i * (Hh - 40) / S) for i in range(S)]
        for a, b in zip(pts, pts[1:]):
            if a and b: d.line([a, b], fill=cols[k], width=1 if thin else 3)
    d.text((W - 230, 20 + k * 15), names[k] + " (grueso = ref)", fill=cols[k])
im.save(f"recursos/blender/out/renders/perfiles-{name}.png")
