"""
Corrección de silueta: ajusta una malla (ya normalizada a 1,65 m) para que su contorno de FRENTE
y de PERFIL coincida con la hoja de referencia.

Fila por fila (cada altura), se comparan los tramos del contorno (brazo, torso o pierna, brazo):
cada tramo del modelo se estira/achica y desplaza para cubrir el tramo de la referencia. De
frente se corrige el ancho (x) y de perfil la profundidad (y). Los cambios se suavizan en altura
para no crear escalones. Se repite unas vueltas (render → corregir).

Uso: blender --background <modelo.blend> --python recursos/blender/corregir_silueta.py -- reloj <etiqueta> [vueltas]
(el .blend lo deja evaluar_malla.py: un objeto de malla ya normalizado y orientado)
"""
import math
import os
import sys

import bpy
import numpy as np

# Altura (m) bajo la cual no se corrige. Para el maniquí envuelto (envolver.py) usar 0.40: su
# pierna de MakeHuman ya viene recta y con el ancho de la referencia.
LOW0 = float(os.environ.get("LLIW_LOW0", "0.11"))
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # raíz del repo
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :]
NAME, TAG = ARGS[0], ARGS[1]
ROUNDS = int(ARGS[2]) if len(ARGS) > 2 else 3
REF = os.path.join(ROOT, "recursos", "originales", "siluetas", f"{NAME}.webp")
STATURE = 1.65
HN = 800  # filas de la máscara normalizada (cuerpo completo)


def log(*a):
    print("[lliw]", *a, flush=True)


sc = bpy.context.scene
obj = next(o for o in bpy.data.objects if o.type == "MESH")
for o in list(bpy.data.objects):
    if o.type == "CAMERA":
        bpy.data.objects.remove(o, do_unlink=True)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.0
RX, RY = 500, 1000
MPP = 2.0 / RY  # metros por píxel del render
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sc.render.resolution_x, sc.render.resolution_y = RX, RY
sc.world = sc.world or bpy.data.worlds.new("w")
sc.view_settings.view_transform = "Standard"
mat = obj.data.materials[0] if obj.data.materials else bpy.data.materials.new("m")
TMP = os.path.join(OUT, "tmp-corr.png")
ZC = 0.82


def load_px(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1][..., :3]


def runs(row):
    d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
    a, b = np.where(d == 1)[0], np.where(d == -1)[0]
    return [(int(x0), int(x1)) for x0, x1 in zip(a, b) if x1 - x0 > 1]


def render_mask(ang):
    sh.light = "FLAT"
    sh.color_type = "MATERIAL"
    mat.diffuse_color = (1, 1, 1, 1)
    sc.world.color = (0, 0, 0)
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, ZC)
    cam.rotation_euler = (Vector((0, 0, ZC)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = TMP
    bpy.ops.render.render(write_still=True)
    return load_px(TMP).mean(axis=2) > 0.5


def ref_masks(path):
    rgb = load_px(path)
    H, W = rgb.shape[:2]
    r, b = rgb[..., 0], rgb[..., 2]
    blue = (b - r) > 0.1
    body = (rgb.sum(axis=2) < 3 * 0.925) & ~blue
    for y in np.where(blue.sum(axis=1) > W * 0.5)[0]:
        body[y] = body[y - 3]
        body[min(H - 1, y + 1)] = body[y - 3]
    body[:, int(W * 0.92):] = False
    body[int(H * 0.93):] = False
    merged = []
    for a, c in runs(body.any(axis=0)):
        if merged and a - merged[-1][1] < 25:
            merged[-1] = (merged[-1][0], c)
        else:
            merged.append((a, c))
    figs = sorted(sorted(merged, key=lambda q: q[1] - q[0], reverse=True)[:3])
    return [body[:, max(0, a - 5): c + 5] for a, c in figs]


def ref_rows(m):
    """Referencia → por fila normalizada (0 = cabeza, HN-1 = pies): tramos en 'unidades de
    estatura' relativos al centro de la figura."""
    ys = np.where(m.any(axis=1))[0]
    top, sole = ys.min(), ys.max()
    h = sole - top
    xs = np.where(m[int(top + h * 0.4): int(top + h * 0.45)].any(axis=0))[0]
    cxp = (xs.min() + xs.max()) / 2
    out = []
    for i in range(HN):
        y = int(round(top + i / (HN - 1) * h))
        out.append([((a - cxp) / h, (b - cxp) / h) for a, b in runs(m[y])])
    return out


def our_rows(m):
    """Render del modelo → lo mismo, pero en metros (x del mundo) y con la altura z de cada fila."""
    ys = np.where(m.any(axis=1))[0]
    top, sole = ys.min(), ys.max()
    h = sole - top
    xs = np.where(m[int(top + h * 0.4): int(top + h * 0.45)].any(axis=0))[0]
    cxp = (xs.min() + xs.max()) / 2
    rows, zs = [], []
    for i in range(HN):
        y = int(round(top + i / (HN - 1) * h))
        rows.append([((a - RX / 2) * MPP, (b - RX / 2) * MPP) for a, b in runs(m[y])])
        zs.append(ZC + (RY / 2 - y) * MPP)
    center = (cxp - RX / 2) * MPP
    return rows, zs, center, h * MPP


def build_maps(ours, ref, center, Hm):
    """Por fila: lista de (o0, o1, r0, r1) en metros, emparejando tramos en orden."""
    maps = []
    for o, r in zip(ours, ref):
        rr = [(center + a * Hm, center + b * Hm) for a, b in r]
        if o and len(o) == len(rr):
            maps.append([(a, b, c, d) for (a, b), (c, d) in zip(o, rr)])
        else:
            # Distinto número de tramos (mano pegada al muslo en una y no en otra): no se toca.
            maps.append([])
    return maps


def blur(a, sig, axis):
    r = int(3 * sig)
    k = np.exp(-(np.arange(-r, r + 1) / sig) ** 2 / 2)
    k /= k.sum()
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), axis, a)


CAP = float(os.environ.get("LLIW_CAP", "0.02"))  # máximo movimiento por vuelta (m)


def apply(axis, maps, zs, strength=1.0, sig_z=18, sig_x=4, cap=CAP):
    """Campo de desplazamiento suave: en una grilla (altura × posición) se anota cuánto hay que
    mover cada punto del contorno para coincidir con la referencia; se difumina en altura y en
    ancho (así no aparecen ondas ni escalones) y cada vértice toma el valor de su celda."""
    me = obj.data
    co = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    ax = 0 if axis == "x" else 1
    X0, DX, NX = -0.45, 0.002, 450
    D = np.zeros((len(maps), NX))
    Wt = np.zeros((len(maps), NX))
    zs = np.array(zs)
    for i, segs in enumerate(maps):
        if zs[i] < 0.10:  # pies: no se tocan
            continue
        for a, b, c, d in segs:
            j0, j1 = int((a - X0) / DX), int((b - X0) / DX)
            for j in range(max(0, j0), min(NX, j1 + 1)):
                x = X0 + j * DX
                t = (x - a) / (b - a) if b - a > 1e-6 else 0.5
                D[i, j] = np.clip((c + t * (d - c)) - x, -cap, cap)
                Wt[i, j] = 1.0
    num = blur(blur(D * Wt, sig_z, 0), sig_x, 1)
    den = blur(blur(Wt, sig_z, 0), sig_x, 1)
    F = np.where(den > 0.05, num / np.maximum(den, 1e-9), 0.0)
    # Hacia los pies la corrección se apaga de a poco (sin escalón en el tobillo).
    ramp = np.clip((zs - LOW0) / (0.07 if LOW0 < 0.2 else 0.12), 0, 1)
    F *= (ramp * ramp * (3 - 2 * ramp))[:, None]
    dz = zs[0] - zs[1]
    ii = np.clip(np.round((zs[0] - co[:, 2]) / dz).astype(int), 0, len(maps) - 1)
    jj = np.clip(np.round((co[:, ax] - X0) / DX).astype(int), 0, NX - 1)
    # Fuera del cuerpo en esa fila (p. ej., el pie o la mano cuando no hay tramo): sin cambio.
    co[:, ax] += strength * F[ii, jj]
    me.vertices.foreach_set("co", co.ravel())
    me.update()


f_ref, s_ref, _ = ref_masks(REF)
RF, RS = ref_rows(f_ref), ref_rows(s_ref)
for rnd in range(ROUNDS):
    of, zs, cf, Hm = our_rows(render_mask(0))
    apply("x", build_maps(of, RF, cf, Hm), zs, 0.8)
    osd, zs2, cs, Hm2 = our_rows(render_mask(90))
    apply("y", build_maps(osd, RS, cs, Hm2), zs2, 0.8)
    log("vuelta", rnd + 1, "lista")

# Alisado leve para quitar marcas del ajuste.
mod = obj.modifiers.new("Alisar", "CORRECTIVE_SMOOTH")
mod.iterations = 3
mod.smooth_type = "LENGTH_WEIGHTED"
mod.use_only_smooth = True
bpy.context.view_layer.objects.active = obj
bpy.ops.object.modifier_apply(modifier="Alisar")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=False, export_materials=False)
log("listo")
