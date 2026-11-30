"""Hoja comparativa: referencia arriba, renders del ajuste abajo. Uso: python recursos/blender/hoja.py reloj [prefijo]"""
import os, sys
from PIL import Image
name = sys.argv[1] if len(sys.argv) > 1 else "reloj"
pre = sys.argv[2] if len(sys.argv) > 2 else "fit"
d = "recursos/blender/out/renders"
ref = Image.open(f"recursos/originales/siluetas/{name}.webp").convert("RGB")
ims = [Image.open(os.path.join(d, f"{pre}-{name}-{v}.png")).convert("RGB") for v in ("frente", "perfil", "espalda")]
w, h = ims[0].size
s = Image.new("RGB", (w * 3, h), (255, 255, 255))
for k, i in enumerate(ims):
    s.paste(i, (k * w, 0))
W = 1200
r = ref.resize((W, int(ref.height * W / ref.width)))
s = s.resize((W, int(s.height * W / s.width)))
o = Image.new("RGB", (W, r.height + s.height), (255, 255, 255))
o.paste(r, (0, 0)); o.paste(s, (0, r.height))
o.save(os.path.join(d, f"{pre}-{name}.png"))
