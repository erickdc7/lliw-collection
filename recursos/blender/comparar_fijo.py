"""
Comparación a posición fija con una hoja de Gemini hecha SOBRE nuestro maniquí (misma pose y
encuadre que maniqui-reloj-hoja.png): la tela de la hoja y la del 3D se superponen píxel a píxel
(sin normalizar), así se ve exactamente dónde difiere la prenda.
Uso (Python con PIL):
  python recursos/blender/comparar_fijo.py <hoja_gemini> <prefijo_maniqui_solo> <prefijo_prenda> <tag>
    prefijo_maniqui_solo: renders de ver_prenda del maniquí sin ropa (escala=1.8 centro=0.8)
    prefijo_prenda: renders de ver_prenda de la prenda puesta con la misma cámara
Escribe out/renders/fijo-<tag>.png (gris = ambos, rojo = solo hoja, azul = solo 3D) e imprime IoU.
"""
import os
import sys

import numpy as np
from PIL import Image

R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "renders")
HOJA, MAN, PRE, TAG = sys.argv[1:5]
W, H = 2000, 1342
FIGS = (("frente", 370, (0, 680)), ("perfil", 978, (680, 1270)), ("espalda", 1548, (1270, 2000)))


def figure_box(a, thr=245):
    ys, xs = np.where(a.min(axis=2) < thr)
    return xs.min(), ys.min(), xs.max(), ys.max()


def compose(prefix, boxes):
    """Arma la hoja como maniqui-reloj-hoja.png: recorte con la caja del maniquí, alto 1225, y=85."""
    out = Image.new("RGB", (W, H), "white")
    M = 260  # margen: la prenda puede salir de la caja del maniquí (de perfil, el busto y la espalda)
    for (name, cx, (c0, c1)), (x0, y0, x1, y1) in zip(FIGS, boxes):
        im = Image.open(os.path.join(R, f"{prefix}-{name}.png")).convert("RGB")
        hb = (y1 + 5) - (y0 - 4)
        wb = (x1 + 5) - (x0 - 4)
        s = 1225 / hb
        pad = Image.new("RGB", (im.width + 2 * M, im.height), "white")  # sin recortes fuera de la imagen
        pad.paste(im, (M, 0))
        big = pad.crop((x0 - 4, y0 - 4, x1 + 5 + 2 * M, y1 + 5))
        big = big.resize((int(big.width * s), 1225), Image.LANCZOS)
        ox = cx - int(wb * s) // 2 - int(M * s)
        # solo los píxeles de la figura (que no tape a las vecinas), dentro de su columna
        mask = Image.fromarray(((np.asarray(big).min(axis=2) < 245) * 255).astype(np.uint8))
        layer = Image.new("RGB", (W, H), "white")
        lmask = Image.new("L", (W, H), 0)
        layer.paste(big, (ox, 85))
        lmask.paste(mask, (ox, 85))
        col = Image.new("L", (W, H), 0)
        col.paste(255, (c0, 0, c1, H))
        out.paste(layer, (0, 0), Image.fromarray(np.minimum(np.asarray(lmask), np.asarray(col))))
    return np.asarray(out).astype(np.float32) / 255


def cloth(a):
    lum = a.mean(axis=2)
    sat = a.max(axis=2) - a.min(axis=2)
    m = (lum < 0.32) & (sat < 0.12)
    m[:80] = False  # títulos
    return m


def open_(m, r=2):
    def sh(m, f):
        o = m.copy()
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                o = f(o, np.roll(np.roll(m, dy, 0), dx, 1))
        return o
    return sh(sh(m, np.logical_and), np.logical_or)


boxes = []
for name, _, _ in FIGS:
    a = np.asarray(Image.open(os.path.join(R, f"{MAN}-{name}.png")).convert("RGB")).astype(int)
    boxes.append(figure_box(a))
ours_man = compose(MAN, boxes)
ours = compose(PRE, boxes)

# hoja de Gemini: cada figura se lleva a la caja de nuestra figura (cabeza a pies)
g = Image.open(HOJA).convert("RGB").resize((W, H), Image.LANCZOS)
ga = np.asarray(g).astype(int)
gal = Image.new("RGB", (W, H), "white")
om = (ours_man * 255).astype(int)
for name, cx, (c0, c1) in FIGS:
    sub = ga[:, c0:c1].copy()
    sub[:80] = 255
    gx0, gy0, gx1, gy1 = figure_box(sub)
    sub_o = om[:, c0:c1].copy()
    sub_o[:80] = 255
    ox0, oy0, ox1, oy1 = figure_box(sub_o)
    s = (oy1 - oy0) / (gy1 - gy0)
    crop = g.crop((c0 + gx0, gy0, c0 + gx1 + 1, gy1 + 1))
    crop = crop.resize((max(1, int(crop.width * s)), oy1 - oy0 + 1), Image.LANCZOS)
    gcx = (gx0 + gx1) / 2 * s
    ocx = (ox0 + ox1) / 2
    gal.paste(crop, (int(c0 + ocx - (gcx - gx0 * s)), oy0))
gal = np.asarray(gal).astype(np.float32) / 255

mr, mo = open_(cloth(gal)), open_(cloth(ours))
img = np.ones((H, W, 3), np.uint8) * 255
img[mr & mo] = (140, 140, 140)
img[mr & ~mo] = (225, 50, 50)
img[mo & ~mr] = (50, 80, 225)
res = []
for name, _, (c0, c1) in FIGS:
    a, b = mr[:, c0:c1], mo[:, c0:c1]
    res.append((name, (a & b).sum() / max(1, (a | b).sum())))
Image.fromarray(img).save(os.path.join(R, f"fijo-{TAG}.png"))
# también la hoja alineada y la nuestra, lado a lado, para mirar detalles
both = np.concatenate([(gal * 255).astype(np.uint8), (ours * 255).astype(np.uint8)], axis=0)
Image.fromarray(both).save(os.path.join(R, f"fijo-{TAG}-lado.png"))
print(f"[fijo] {TAG}: " + ", ".join(f"{n} {v * 100:.1f}%" for n, v in res) + f" | promedio {np.mean([v for _, v in res]) * 100:.1f}%")
