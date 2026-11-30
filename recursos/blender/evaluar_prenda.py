"""
Similitud de la prenda con la hoja de referencia (FRONT | SIDE | BACK): compara la silueta de la
prenda sola (píxeles negros de la tela) en cada vista. Cada máscara se recorta a su caja y se lleva
al mismo alto (así la diferencia de estatura entre maniquíes no cuenta), se busca el mejor
corrimiento horizontal y se mide IoU. Guarda superposiciones (rojo = solo hoja, azul = solo 3D).
Uso: blender --background <prenda.blend> --python recursos/blender/evaluar_prenda.py -- <hoja.jpg> <tag>
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "renders")
A = sys.argv[sys.argv.index("--") + 1:]
REF, TAG = A[0], A[1]
sc = bpy.context.scene


def load_px(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1][..., :3]


def runs(v):
    d = np.diff(np.concatenate([[0], v.astype(np.int8), [0]]))
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


# --- referencia: tela negra (oscura y poco saturada), sin títulos ni etiquetas ---
rgb = load_px(REF)
H, W = rgb.shape[:2]
lum = rgb.mean(axis=2)
sat = rgb.max(axis=2) - rgb.min(axis=2)
dark = (lum < 0.32) & (sat < 0.12)
dark[: int(H * 0.09)] = False  # títulos
dark[:, int(W * 0.91):] = False  # etiquetas
# quitar líneas finas sueltas (texto/guías): apertura simple
from functools import reduce  # noqa: E402


def erode(m, r=2):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out &= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def dilate(m, r=2):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


dark = dilate(erode(dark, 5), 5)  # quita contornos finos (piernas, texto)
cols = dark.sum(axis=0) > 8
figs = []
for a, b in runs(cols):
    if figs and a - figs[-1][1] < 30:
        figs[-1] = (figs[-1][0], b)
    else:
        figs.append((a, b))
figs = sorted(sorted(figs, key=lambda q: q[1] - q[0], reverse=True)[:3])
refm = [dark[:, max(0, a - 3): b + 3] for a, b in figs]

# --- 3D: la tela en negro, todo lo demás blanco ---
for m in bpy.data.materials:
    if m.name.startswith(("Blazer", "Ojal")):
        m.diffuse_color = (0, 0, 0, 1)
    else:
        m.diffuse_color = (1, 1, 1, 1)
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "FLAT"
sh.color_type = "MATERIAL"
sh.show_cavity = False
sh.show_specular_highlight = False
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.color = (1, 1, 1)
sc.view_settings.view_transform = "Standard"
cam = bpy.data.objects.new("ce", bpy.data.cameras.new("ce"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.0
sc.render.resolution_x, sc.render.resolution_y = 600, 1200
TMP = os.path.join(OUT, f"tmp-prenda-{TAG}.png")  # uno por tag (se puede evaluar en paralelo)


def mask(ang):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 6, -math.cos(a) * 6, 0.85)
    cam.rotation_euler = (Vector((0, 0, 0.85)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = TMP
    bpy.ops.render.render(write_still=True)
    return load_px(TMP).mean(axis=2) < 0.5


def largest(m):
    """Componente conexa más grande (la prenda), sin restos sueltos."""
    sm = m[::2, ::2]
    lab = np.where(sm, np.arange(sm.size).reshape(sm.shape) + 1, 0)
    for _ in range(2000):
        prev = lab
        nb = lab.copy()
        for sh_ in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            r = np.roll(lab, sh_, (0, 1))
            nb = np.where((r > 0) & (lab > 0), np.maximum(nb, r), nb)
        lab = nb
        if np.array_equal(lab, prev):
            break
    vals, cnt = np.unique(lab[lab > 0], return_counts=True)
    keep = lab == vals[np.argmax(cnt)]
    big = np.repeat(np.repeat(keep, 2, 0), 2, 1)[: m.shape[0], : m.shape[1]]
    return m & big


def norm(m, Hn=600):
    m = largest(m)
    ys, xs = np.where(m)
    crop = m[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]
    h, w = crop.shape
    s = Hn / h
    yy = (np.arange(Hn) / s).astype(int).clip(0, h - 1)
    xx = (np.arange(int(w * s)) / s).astype(int).clip(0, w - 1)
    return crop[yy][:, xx]


def iou(a, b, path):
    a, b = norm(a), norm(b)
    W2 = max(a.shape[1], b.shape[1]) + 80

    def place(m, off):
        full = np.zeros((m.shape[0], W2), bool)
        full[:, off: off + m.shape[1]] = m
        return full

    A_ = place(a, (W2 - a.shape[1]) // 2)
    best, Bb = -1, None
    for sh_ in range(-30, 31):
        B_ = place(b, (W2 - b.shape[1]) // 2 + sh_)
        s_ = (A_ & B_).sum() / max(1, (A_ | B_).sum())
        if s_ > best:
            best, Bb = s_, B_
    img = np.ones(A_.shape + (3,), np.float32)
    img[A_ & Bb] = (0.55, 0.55, 0.55)
    img[A_ & ~Bb] = (0.9, 0.2, 0.2)
    img[Bb & ~A_] = (0.2, 0.3, 0.9)
    im = bpy.data.images.new("ov", A_.shape[1], A_.shape[0])
    im.pixels.foreach_set(np.concatenate([img[::-1], np.ones(A_.shape + (1,), np.float32)], axis=2).ravel())
    im.filepath_raw = path
    im.file_format = "PNG"
    im.save()
    return best


def torso_only(m):
    """Solo el cuerpo de la prenda: en cada fila se queda el tramo que contiene el centro (las
    mangas, separadas del cuerpo, se descartan). La posición de los brazos es del maniquí."""
    m = largest(m)
    xs_ = np.where(m)[1]
    cx = 0.5 * (xs_.min() + xs_.max())
    band = 0.12 * (xs_.max() - xs_.min())
    out = np.zeros_like(m)
    for y in np.where(m.any(axis=1))[0]:
        rr = runs(m[y])
        if len(rr) == 1:
            out[y, rr[0][0]:rr[0][1]] = True
            continue
        for a_, b_ in rr:
            if a_ <= cx + band and b_ >= cx - band:
                out[y, a_:b_] = True
    return out


res, res_t = [], []
for (label, ang), r in zip((("frente", 0), ("perfil", 270), ("espalda", 180)), refm):
    mk = mask(ang)
    res.append((label, iou(r, mk, os.path.join(OUT, f"ovp-{TAG}-{label}.png"))))
    if label != "perfil":
        res_t.append((label, iou(torso_only(r), torso_only(mk), os.path.join(OUT, f"ovp-{TAG}-{label}-cuerpo.png"))))
print("[sim] " + TAG + ": " + ", ".join(f"{l} {v * 100:.1f}%" for l, v in res) + f" | promedio {np.mean([v for _, v in res]) * 100:.1f}%")
print("[sim] " + TAG + " sin mangas: " + ", ".join(f"{l} {v * 100:.1f}%" for l, v in res_t))
