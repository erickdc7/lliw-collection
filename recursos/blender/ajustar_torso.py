"""
Ajuste preciso del torso a la hoja (frente: ancho de cintura/abdomen/cadera; perfil: borde
delantero de busto, bajo busto y abdomen). Fila por fila se mide el contorno del maniquí y el de
la hoja (en metros), se suaviza en altura y se aplica como escala suave:
  frente: x' = x * ancho_hoja / ancho_maniquí   (solo torso, los brazos no se tocan)
  perfil: solo la mitad delantera, y' = yc - (yc - y) * prof_hoja / prof_maniquí
Uso: blender --background <x.blend> --python recursos/blender/ajustar_torso.py -- <nombre_hoja> <tag>
     [fz0=0.80 fz1=1.17 pz0=0.85 pz1=1.33 sig=0.015 k=1.0]
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # raíz del repo
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
NAME, TAG = ARGS[0], ARGS[1]
P = dict(fz0=0.80, fz1=1.17, pz0=0.85, pz1=1.33, sig=0.015, k=1.0, solo="")
for a in ARGS[2:]:
    k_, v_ = a.split("=")
    P[k_] = v_ if k_ == "solo" else float(v_)
REF = os.path.join(ROOT, "recursos", "originales", "siluetas", f"{NAME}.webp")
STATURE = 1.65
RES, OS_ = 1600, 2.0
PX = OS_ / RES  # metros por píxel del render
ZC = 0.82


def log(*a):
    print("[lliw]", *a, flush=True)


sc = bpy.context.scene
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
M = np.array(ob.matrix_world)
inv = np.linalg.inv(M)
cam = bpy.data.objects.new("cm", bpy.data.cameras.new("cm"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = OS_
sc.render.engine = "BLENDER_WORKBENCH"
sc.render.resolution_x, sc.render.resolution_y = RES // 2, RES
sc.display.shading.light = "FLAT"
sc.display.shading.color_type = "SINGLE"
sc.display.shading.single_color = (1, 1, 1)
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.color = (0, 0, 0)
sc.view_settings.view_transform = "Standard"
for o in bpy.data.objects:
    if o.type == "MESH" and o is not ob:
        o.hide_render = True
TMP = os.path.join(OUT, "tmp-torso.png")


def load_px(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1][..., :3]


def our_mask(ang):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, ZC)
    cam.rotation_euler = (Vector((0, 0, ZC)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = TMP
    bpy.ops.render.render(write_still=True)
    return load_px(TMP).mean(axis=2) > 0.5


def runs(row):
    d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
    a, b = np.where(d == 1)[0], np.where(d == -1)[0]
    return [(x0, x1) for x0, x1 in zip(a, b) if x1 - x0 > 1]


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


def to_world(m):
    """Máscara del render -> lista de filas (z, tramos en metros sobre el eje horizontal)."""
    H, W = m.shape
    out = {}
    for r in range(H):
        z = ZC + (H / 2 - r - 0.5) * PX
        out[r] = (z, [((a - W / 2 + 0.5) * PX, (b - W / 2 - 0.5) * PX) for a, b in runs(m[r])])
    return out


def ref_to_world(m):
    ys = np.where(m.any(axis=1))[0]
    y0, y1 = ys.min(), ys.max()
    s = STATURE / (y1 - y0 + 1)
    cols = np.where(m.any(axis=0))[0]
    out = []
    for r in range(y0, y1 + 1):
        z = STATURE - (r - y0 + 0.5) * s
        out.append((z, [((a + 0.5) * s, (b - 0.5) * s) for a, b in runs(m[r])]))
    return out, s


def interp_rows(rows, zq):
    """rows: lista (z, tramos) ordenada por z decreciente -> tramos de la fila más cercana."""
    zs = np.array([r[0] for r in rows])
    i = int(np.argmin(np.abs(zs - zq)))
    return rows[i][1]


def gsmooth(vals, valid, sig_n):
    r = max(1, int(sig_n * 3))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sig_n) ** 2)
    num = np.convolve(np.where(valid, vals, 0), k, mode="same")
    den = np.convolve(valid.astype(float), k, mode="same")
    return num / np.maximum(den, 1e-9), den


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


f_ref, s_ref, _ = ref_masks(REF)
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
zg = np.arange(0.70, 1.42, 0.0025)
# Brazos (etiqueta 3 de envolver.py): nunca se escalan.
ARM = np.zeros(len(co), bool)
if os.environ.get("LLIW_PARTE"):
    ARM = np.load(os.environ["LLIW_PARTE"]) == 3
    log(f"brazos excluidos: {ARM.sum()} vértices")

# ---------- Frente ----------
if P["solo"] != "perfil":
    ours = to_world(our_mask(0))
    orows = sorted(ours.values(), key=lambda q: -q[0])
    rrows, s = ref_to_world(f_ref)
    # centro horizontal de la hoja: promedio del centro del tramo central entre z 0.85 y 1.05
    cs = []
    for z, tr in rrows:
        if 0.85 < z < 1.05 and tr:
            mid = (tr[0][0] + tr[-1][1]) / 2
            c_ = min(tr, key=lambda t: abs((t[0] + t[1]) / 2 - mid))
            cs.append((c_[0] + c_[1]) / 2)
    cx_ref = float(np.median(cs))
    hw_o, hw_r, gap_o = [], [], []
    for z in zg:
        to = interp_rows(orows, z)
        tr = [(a - cx_ref, b - cx_ref) for a, b in interp_rows(rrows, z)]
        co_ = [t for t in to if t[0] < 0 < t[1]]
        cr_ = [t for t in tr if t[0] < 0 < t[1]]
        if not co_ or not cr_:
            hw_o.append(np.nan), hw_r.append(np.nan), gap_o.append(np.nan)
            continue
        a, b = co_[0]
        hwo = (b - a) / 2
        right = [t for t in to if t[0] > b]
        gap = (b + right[0][0]) / 2 if right else np.nan
        ar, br = cr_[0]
        hwr = (br - ar) / 2
        # si en la hoja el tramo central incluye los brazos (pegados), no sirve esa fila
        ok = len(to) >= 3 and len(tr) >= 3 and hwr < hwo * 1.25
        hw_o.append(hwo if ok else np.nan)
        hw_r.append(hwr if ok else np.nan)
        gap_o.append(gap)
    hw_o, hw_r, gap_o = map(np.array, (hw_o, hw_r, gap_o))
    valid = ~np.isnan(hw_o) & ~np.isnan(hw_r)
    ratio, den = gsmooth(np.where(valid, hw_r / np.where(valid, hw_o, 1), 1), valid, P["sig"] / 0.0025)
    ratio = 1 + (ratio - 1) * P["k"] * smoothstep(P["fz0"], P["fz0"] + 0.04, zg) * (1 - smoothstep(P["fz1"] - 0.04, P["fz1"], zg))
    ratio = np.where(den > 0.2, ratio, 1)
    gapv = ~np.isnan(gap_o)
    gap_s = np.interp(zg, zg[gapv], gap_o[gapv]) if gapv.any() else np.full_like(zg, 0.2)
    hw_s = np.interp(zg, zg[~np.isnan(hw_o)], hw_o[~np.isnan(hw_o)])
    for z in np.arange(0.80, 1.20, 0.04):
        i = int(np.argmin(np.abs(zg - z)))
        log(f"frente z {z:.2f}: maniquí {hw_o[i] * 200 if not np.isnan(hw_o[i]) else float('nan'):.1f} cm, hoja {hw_r[i] * 200 if not np.isnan(hw_r[i]) else float('nan'):.1f} cm, escala {ratio[i]:.3f}")
    z = co[:, 2]
    rv = np.interp(z, zg, ratio, left=1, right=1)
    hwv = np.interp(z, zg, hw_s)
    gv = np.interp(z, zg, gap_s)
    if ARM.any():
        wx = (~ARM).astype(float)
    else:
        wx = 1 - smoothstep(hwv * 1.02, np.maximum(gv, hwv * 1.05), np.abs(co[:, 0]))
    co[:, 0] *= 1 + (rv - 1) * wx

# ---------- Perfil (borde delantero) ----------
if P["solo"] != "frente":
    me.vertices.foreach_set("co", (co @ inv[:3, :3].T + inv[:3, 3]).ravel())
    me.update()
    ours = to_world(our_mask(90))
    orows = sorted(ours.values(), key=lambda q: -q[0])
    rrows, s = ref_to_world(s_ref)
    # alineación horizontal de la hoja: mejor coincidencia del borde trasero entre z 0.9 y 1.3
    def edges(rows, z):
        tr = interp_rows(rows, z)
        return (tr[0][0], tr[-1][1]) if tr else (np.nan, np.nan)
    zb = np.arange(0.95, 1.35, 0.01)
    ob_ = np.array([edges(orows, z)[1] for z in zb])
    rb_ = np.array([edges(rrows, z)[1] for z in zb])
    shift = float(np.nanmedian(ob_ - rb_))
    fo, fr, yc = [], [], []
    for z in zg:
        a, b = edges(orows, z)
        ar, br = edges(rrows, z)
        fo.append(a), fr.append(ar + shift), yc.append((a + b) / 2)
    fo, fr, yc = map(np.array, (fo, fr, yc))
    valid = ~np.isnan(fo) & ~np.isnan(fr)
    dfr, den = gsmooth(np.where(valid, fr - fo, 0), valid, P["sig"] / 0.0025)
    dfr *= P["k"] * smoothstep(P["pz0"], P["pz0"] + 0.04, zg) * (1 - smoothstep(P["pz1"] - 0.04, P["pz1"], zg))
    for z in np.arange(0.85, 1.36, 0.04):
        i = int(np.argmin(np.abs(zg - z)))
        log(f"perfil z {z:.2f}: borde delantero maniquí {fo[i] * 100:.1f}, hoja {fr[i] * 100:.1f} cm -> mover {dfr[i] * 100:.1f} cm")
    z = co[:, 2]
    dv = np.interp(z, zg, dfr, left=0, right=0)
    ycv = np.interp(z, zg, yc)
    fov = np.interp(z, zg, fo)
    depth = np.maximum(ycv - fov, 0.02)
    t = np.clip((ycv - co[:, 1]) / depth, 0, 1)  # 0 en el centro, 1 en el borde delantero
    wt = t * t * (3 - 2 * t) * ((~ARM) if ARM.any() else (np.abs(co[:, 0]) < 0.22))
    co[:, 1] += dv * wt

me.vertices.foreach_set("co", (co @ inv[:3, :3].T + inv[:3, 3]).ravel())
me.update()
bpy.data.objects.remove(cam, do_unlink=True)
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
log("listo")
