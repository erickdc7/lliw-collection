"""
Comparación lado a lado (referencia | 3D) de frente, perfil, espalda y 3/4, recortadas a la misma
zona (del cuello al bajo), para revisar detalles.
Uso: backend/.venv/Scripts/python recursos/blender/lado_a_lado.py <prefijo_renders_zoom> <prefijo_34>
  (renders de ver_prenda.py: <prefijo>-frente/perfil/espalda.png con escala=0.75 centro=1.12 y
   <prefijo_34>-34.png / -34-espalda.png)
"""
import sys

from PIL import Image

pre, pre34 = sys.argv[1], sys.argv[2]
d = "recursos/blender/out/renders/"
hoja = Image.open("recursos/originales/prendas/mila-negro-hoja.jpg").convert("RGB")
h34 = Image.open("recursos/originales/prendas/mila-negro-34.jpg").convert("RGB")
H = 640


def fit(im, h=H):
    return im.resize((int(im.width * h / im.height), h))


pairs = [
    (hoja.crop((180, 200, 560, 760)), Image.open(d + f"{pre}-frente.png")),
    (hoja.crop((840, 200, 1120, 760)), Image.open(d + f"{pre}-perfil.png")),
    (hoja.crop((1330, 200, 1710, 760)), Image.open(d + f"{pre}-espalda.png")),
    (h34.crop((110, 200, 640, 900)), Image.open(d + f"{pre34}-34.png")),
    (h34.crop((1300, 200, 1830, 900)), Image.open(d + f"{pre34}-34-espalda.png")),
]
rows = []
for r, m in pairs:
    a, b = fit(r.convert("RGB")), fit(m.convert("RGB"))
    row = Image.new("RGB", (a.width + b.width + 10, H), "white")
    row.paste(a, (0, 0))
    row.paste(b, (a.width + 10, 0))
    rows.append(row)
for k in range(0, len(rows), 2):
    grp = rows[k:k + 2]
    W = sum(r.width for r in grp) + 20 * (len(grp) - 1)
    out = Image.new("RGB", (W, H), "white")
    x = 0
    for r in grp:
        out.paste(r, (x, 0))
        x += r.width + 20
    out.save(d + f"{pre}-lado{k // 2 + 1}.png")
print("ok")
