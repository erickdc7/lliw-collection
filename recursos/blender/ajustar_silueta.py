"""
Ajusta el cuerpo de MakeHuman (MPFB) a una hoja de referencia de silueta (frente | perfil | espalda).

1. De la hoja se sacan los perfiles fila por fila: de FRENTE el semiancho del torso (o el
   contorno exterior y el hueco entre piernas) y de PERFIL el borde delantero y trasero.
2. Se crea el cuerpo femenino de MPFB y se cargan sus "targets" (busto, cintura, cadera, glúteos,
   muslos, etc.) como shape keys.
3. Se renderiza su silueta (frente y perfil, ortográfica) y se mueven los targets uno a uno
   (descenso por coordenadas) mientras la diferencia con la referencia baje.
4. Se guardan los valores en out/ajuste-<nombre>.json.

Uso: blender --background --factory-startup --python recursos/blender/ajustar_silueta.py -- reloj recursos/originales/siluetas/reloj.webp
"""
import json
import math
import os
import sys
import time

import addon_utils
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # raíz del repo
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
NAME = ARGS[0] if ARGS else "reloj"
REF = os.path.join(ROOT, ARGS[1] if len(ARGS) > 1 else f"recursos/originales/siluetas/{NAME}.webp")
S = 220  # filas muestreadas (de pies a cabeza)


def log(*a):
    print("[lliw]", *a, flush=True)


# ---------- Perfiles de una máscara ----------
def runs(row):
    d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
    a, b = np.where(d == 1)[0], np.where(d == -1)[0]
    return [(x0, x1) for x0, x1 in zip(a, b) if x1 - x0 > 1]


def profiles(front, side):
    """front/side: máscaras booleanas (alto × ancho) de cada vista. Devuelve un array S × 5:
    semiancho exterior, semihueco entre piernas (frente), borde delantero y trasero (perfil),
    todo en fracciones de la estatura; NaN donde no hay cuerpo."""
    out = np.full((S, 5), np.nan)
    for k, m in enumerate((front, side)):
        ys = np.where(m.any(axis=1))[0]
        top, sole = ys.min(), ys.max()
        Hpx = sole - top
        if k == 0:
            xs = np.where(m[int(top + Hpx * 0.4) : int(top + Hpx * 0.45)].any(axis=0))[0]
            axis = (xs.min() + xs.max()) / 2  # centro del cuerpo (los brazos están separados)
        else:
            wy = int(sole - Hpx * 0.62)  # cintura aproximada
            r = runs(m[wy])
            q = max(r, key=lambda t: t[1] - t[0])
            axis = (q[0] + q[1]) / 2
        for i in range(S):
            f = 0.03 + 0.94 * i / (S - 1)
            y = int(round(sole - f * Hpx))
            rr = runs(m[y])
            if not rr:
                continue
            if k == 0:
                # Ancho total con los brazos (dice cuánto se abren).
                out[i, 4] = max(axis - rr[0][0], rr[-1][1] - axis) / Hpx
                c = [q for q in rr if q[0] <= axis <= q[1]]
                if c:
                    out[i, 0] = max(axis - c[0][0], c[0][1] - axis) / Hpx
                    out[i, 1] = 0
                else:
                    left = [q for q in rr if q[1] < axis]
                    right = [q for q in rr if q[0] > axis]
                    if not left or not right:
                        continue
                    l, r_ = left[-1], right[0]  # las dos piernas (las más cercanas al eje)
                    out[i, 0] = max(axis - l[0], r_[1] - axis) / Hpx
                    out[i, 1] = min(axis - l[1], r_[0] - axis) / Hpx
            else:
                q = min(rr, key=lambda t: 0 if t[0] <= axis <= t[1] else min(abs(t[0] - axis), abs(t[1] - axis)))
                q = max([t for t in rr if t[1] >= q[0] - 3 and t[0] <= q[1] + 3], key=lambda t: t[1] - t[0])
                out[i, 2] = (axis - q[0]) / Hpx
                out[i, 3] = (q[1] - axis) / Hpx
    return out


def reference_profiles(path):
    from PIL import Image  # noqa: F401  (no hay PIL en Blender: se usa bpy)


def load_mask(path, key_out_blue=True):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[::-1]  # filas de arriba hacia abajo
    bpy.data.images.remove(img)
    rgb = px[..., :3]
    return rgb, w, h


def ref_masks(path):
    rgb, W, H = load_mask(path)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    blue = (b - r) > 0.1
    body = (rgb.sum(axis=2) < 3 * 0.925) & ~blue
    # Las líneas guía cortan el cuerpo: se rellenan con la fila de arriba.
    rows = np.where(blue.sum(axis=1) > W * 0.5)[0]
    for y in rows:
        body[y] = body[y - 3]
        body[min(H - 1, y + 1)] = body[y - 3]
    body[:, int(W * 0.92) :] = False
    body[int(H * 0.93) :] = False  # etiquetas de abajo
    cols = body.any(axis=0)
    rr = runs(cols)
    merged = []
    for a, b_ in rr:
        if merged and a - merged[-1][1] < 25:
            merged[-1] = (merged[-1][0], b_)
        else:
            merged.append((a, b_))
    figs = sorted(sorted(merged, key=lambda q: q[1] - q[0], reverse=True)[:3])
    pad = 5
    return [body[:, max(0, a - pad) : b_ + pad] for a, b_ in figs]


# ---------- Cuerpo MPFB ----------
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.blender_org.mpfb.services.targetservice import TargetService  # noqa: E402

TARGETS = os.path.join(os.path.dirname(sys.modules["bl_ext.blender_org.mpfb"].__file__), "data", "targets")

sys.path.insert(0, HERE)
import controles as C  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
macro = TargetService.get_default_macro_info_dict()
macro.update(gender=0.0, age=0.5, muscle=0.3, weight=0.5, proportions=1.0, cupsize=0.5, firmness=0.6)
body = HumanService.create_human(macro_detail_dict=macro, feet_on_ground=True, scale=0.1)
keys = C.load_shape_keys(body, TargetService, TARGETS)
log("targets cargados:", len(keys))
rig = HumanService.add_builtin_rig(body, "default")


def apply(params):
    C.apply_pose(rig, params)
    C.apply_shape(keys, params)


# ---------- Render de silueta ----------
sc = bpy.context.scene
mat = bpy.data.materials.new("blanco")
mat.diffuse_color = (1, 1, 1, 1)
body.data.materials.append(mat)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.0
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "FLAT"
sh.color_type = "MATERIAL"
sc.render.resolution_x = 400
sc.render.resolution_y = 800
sc.render.film_transparent = False
sc.world = bpy.data.worlds.new("w")
sc.world.color = (0, 0, 0)
sc.view_settings.view_transform = "Standard"
sc.render.image_settings.file_format = "PNG"
TMP = os.path.join(OUT, "tmp-mask.png")


def render_mask(ang):
    zc = 0.82
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, zc)
    cam.rotation_euler = (Vector((0, 0, zc)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = TMP
    bpy.ops.render.render(write_still=True)
    rgb, _, _ = load_mask(TMP)
    return rgb.mean(axis=2) > 0.5


def our_profiles():
    return profiles(render_mask(0), render_mask(90))


# ---------- Referencia ----------
f_ref, s_ref, b_ref = ref_masks(REF)
REFP = profiles(f_ref, s_ref)
log("perfil de referencia listo", np.nanmax(REFP[:, 0]))

# Peso por zona: cuerpo (no cabeza ni pies) pesa más.
fr = 0.03 + 0.94 * np.arange(S) / (S - 1)
WROW = np.where((fr > 0.08) & (fr < 0.86), 1.0, 0.3)


def feats(P):
    """Semiancho, hueco entre piernas, PROFUNDIDAD (delante + detrás) y centro del perfil: así una
    postura apenas más adelantada no se confunde con más o menos glúteo."""
    return np.stack([P[:, 0], P[:, 1], P[:, 2] + P[:, 3], (P[:, 3] - P[:, 2]) / 2, P[:, 4]], axis=1)


FW = np.array([1.0, 1.0, 1.0, 0.25, 0.5])
REFF = feats(REFP)


def error(P):
    d = feats(P) - REFF
    d = np.where(np.isnan(d), 0.02, d)  # cuerpo donde la referencia no tiene (o al revés)
    return float(np.sum(WROW[:, None] * FW[None, :] * d * d) * 1e4)


# Valores fijados a mano (criterio visual que la silueta sola no captura), por silueta.
FIJOS = json.load(open(os.path.join(HERE, "fijos.json"))).get(NAME, {})
CONTROLS = [k for k in list(C.POSE_KEYS) + [k for k in C.SHAPE if k not in C.LINKED] if k not in FIJOS]
params = {k: 0.0 for k in CONTROLS}
params.update(FIJOS)
log("fijos", FIJOS)
apply(params)
best = error(our_profiles())
log("error inicial", round(best, 3))
t0 = time.time()
for step in (0.5, 0.25, 0.12, 0.06):
    improved = True
    while improved:
        improved = False
        for k in CONTROLS:
            for sgn in (1, -1):
                v = max(-1.0, min(1.0, params[k] + sgn * step))
                if v == params[k]:
                    continue
                old = params[k]
                params[k] = v
                apply(params)
                e = error(our_profiles())
                if e < best - 1e-4:
                    best = e
                    improved = True
                    break
                params[k] = old
        apply(params)
    log(f"paso {step}: error {best:.3f} ({time.time() - t0:.0f}s)", {k: round(v, 2) for k, v in params.items() if v})

json.dump({"name": NAME, "macro": macro, "params": params, "error": best}, open(os.path.join(OUT, f"ajuste-{NAME}.json"), "w"), indent=1)
# Diagnóstico: perfiles finales vs referencia.
P = our_profiles()
np.save(os.path.join(OUT, f"perfiles-{NAME}.npy"), np.stack([REFP, P]))
log("listo")

# ---------- Vistas para revisar ----------
sh.light = "STUDIO"
sc.world.color = (1, 1, 1)
mat.diffuse_color = (0.8, 0.8, 0.8, 1)
for p in body.data.polygons:
    p.use_smooth = True
for label, ang in (("frente", 0), ("perfil", 90), ("espalda", 180)):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, 0.82)
    cam.rotation_euler = (Vector((0, 0, 0.82)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, "renders", f"fit-{NAME}-{label}.png")
    bpy.ops.render.render(write_still=True)
log("vistas guardadas")


# ---------- Superposición de siluetas (rojo = solo referencia, azul = solo cuerpo) ----------
def norm_mask(m, Hn=600):
    ys = np.where(m.any(axis=1))[0]
    xs = np.where(m.any(axis=0))[0]
    crop = m[ys.min() : ys.max() + 1]
    h = crop.shape[0]
    sc_ = Hn / h
    yy = (np.arange(Hn) / sc_).astype(int).clip(0, h - 1)
    W2 = int(crop.shape[1] * sc_)
    xx = (np.arange(W2) / sc_).astype(int).clip(0, crop.shape[1] - 1)
    out = crop[yy][:, xx]
    cxm = np.where(out[int(Hn * 0.4) : int(Hn * 0.45)].any(axis=0))[0]
    return out, (cxm.min() + cxm.max()) / 2


def overlay(a, b, path):
    (ma, ca), (mb, cb) = norm_mask(a), norm_mask(b)
    W2 = 500
    img = np.ones((600, W2, 3), dtype=np.float32)
    def place(m, c):
        full = np.zeros((600, W2), bool)
        off = int(W2 / 2 - c)
        x0, x1 = max(0, off), min(W2, off + m.shape[1])
        full[:, x0:x1] = m[:, x0 - off : x1 - off]
        return full
    A = place(ma, ca)
    best_s, B = -1, None
    for sh_ in range(-40, 41, 2):  # alineación horizontal que más superpone
        Bt = place(mb, cb + sh_)
        sc2 = (A & Bt).sum()
        if sc2 > best_s:
            best_s, B = sc2, Bt
    img[A & B] = (0.6, 0.6, 0.6)
    img[A & ~B] = (0.9, 0.2, 0.2)
    img[B & ~A] = (0.2, 0.3, 0.9)
    im = bpy.data.images.new("ov", W2, 600)
    im.pixels.foreach_set(np.concatenate([img[::-1], np.ones((600, W2, 1), np.float32)], axis=2).ravel())
    im.filepath_raw = path
    im.file_format = "PNG"
    im.save()


sh.light = "FLAT"
sc.world.color = (0, 0, 0)
mat.diffuse_color = (1, 1, 1, 1)
overlay(f_ref, render_mask(0), os.path.join(OUT, "renders", f"ov-{NAME}-frente.png"))
overlay(s_ref, render_mask(90), os.path.join(OUT, "renders", f"ov-{NAME}-perfil.png"))
log("superposición guardada")
