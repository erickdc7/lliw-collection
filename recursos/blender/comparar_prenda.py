"""Hoja de comparación: referencia arriba, renders (frente, perfil, espalda) abajo.
Uso: backend/.venv/Scripts/python recursos/blender/comparar_prenda.py <referencia.jpg> <prefijo>"""
import sys

from PIL import Image

ref_p, pre = sys.argv[1], sys.argv[2]
d = "recursos/blender/out/renders/"
ref = Image.open(ref_p).convert("RGB")
ims = [Image.open(d + f"{pre}-{v}.png").convert("RGB") for v in ("frente", "perfil", "espalda")]
w, h = ims[0].size
s = Image.new("RGB", (w * 3, h), "white")
for k, i in enumerate(ims):
    s.paste(i, (k * w, 0))
W = 1200
r = ref.resize((W, int(ref.height * W / ref.width)))
s = s.resize((W, int(s.height * W / s.width)))
o = Image.new("RGB", (W, r.height + s.height), "white")
o.paste(r, (0, 0))
o.paste(s, (0, r.height))
o.save(d + f"{pre}-comparacion.png")
