"""
Evalúa una malla 3D contra la hoja de referencia: la normaliza (1,65 m, pies en el piso,
centrada), prueba orientaciones y mide la coincidencia de siluetas (IoU) de frente y perfil.
Guarda la malla normalizada (OBJ), superposiciones y renders.
Uso: blender --background --factory-startup --python recursos/blender/evaluar_malla.py -- <malla.glb|obj> <nombre> [etiqueta]
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # raíz del repo
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :]
SRC, NAME = ARGS[0], ARGS[1]
TAG = ARGS[2] if len(ARGS) > 2 else os.path.splitext(os.path.basename(SRC))[0]
REF = os.path.join(ROOT, "recursos", "originales", "siluetas", f"{NAME}.webp")
STATURE = 1.65


def log(*a):
    print("[lliw]", *a, flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
before = set(bpy.data.objects)
if SRC.lower().endswith(".obj"):
    bpy.ops.wm.obj_import(filepath=SRC)
else:
    bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
for o in list(bpy.data.objects):
    if o != obj:
        bpy.data.objects.remove(o, do_unlink=True)
obj.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def normalize():
    vs = [v.co for v in obj.data.vertices]
    zs = [v.z for v in vs]
    h = max(zs) - min(zs)
    s = STATURE / h
    cxm = (max(v.x for v in vs) + min(v.x for v in vs)) / 2
    cym = (max(v.y for v in vs) + min(v.y for v in vs)) / 2
    obj.data.transform(Matrix.Translation((-cxm * s, -cym * s, -min(zs) * s)) @ Matrix.Scale(s, 4))
    obj.data.update()


normalize()
mat = bpy.data.materials.new("m")
mat.diffuse_color = (1, 1, 1, 1)
obj.data.materials.clear()
obj.data.materials.append(mat)
for p in obj.data.polygons:
    p.use_smooth = True
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.0
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sc.render.resolution_x = 400
sc.render.resolution_y = 800
sc.world = bpy.data.worlds.new("w")
sc.view_settings.view_transform = "Standard"
TMP = os.path.join(OUT, "tmp-eval.png")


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


def norm_mask(m, Hn=600):
    ys = np.where(m.any(axis=1))[0]
    crop = m[ys.min(): ys.max() + 1]
    h = crop.shape[0]
    s = Hn / h
    yy = (np.arange(Hn) / s).astype(int).clip(0, h - 1)
    xx = (np.arange(int(crop.shape[1] * s)) / s).astype(int).clip(0, crop.shape[1] - 1)
    return crop[yy][:, xx]


def place(m, off, W2=500):
    full = np.zeros((m.shape[0], W2), bool)
    x0, x1 = max(0, off), min(W2, off + m.shape[1])
    if x1 > x0:
        full[:, x0:x1] = m[:, x0 - off: x1 - off]
    return full


def iou(ref, ours, path=None):
    a, b = norm_mask(ref), norm_mask(ours)
    A = place(a, 250 - a.shape[1] // 2)
    best, Bb = -1, None
    for sh_ in range(-40, 41, 1):
        B = place(b, 250 - b.shape[1] // 2 + sh_)
        sc_ = (A & B).sum() / max(1, (A | B).sum())
        if sc_ > best:
            best, Bb = sc_, B
    if path:
        img = np.ones(A.shape + (3,), np.float32)
        img[A & Bb] = (0.6, 0.6, 0.6)
        img[A & ~Bb] = (0.9, 0.2, 0.2)
        img[Bb & ~A] = (0.2, 0.3, 0.9)
        im = bpy.data.images.new("ov", A.shape[1], A.shape[0])
        im.pixels.foreach_set(np.concatenate([img[::-1], np.ones(A.shape + (1,), np.float32)], axis=2).ravel())
        im.filepath_raw = path
        im.file_format = "PNG"
        im.save()
    return best


def mask(ang):
    sh.light = "FLAT"
    sh.color_type = "MATERIAL"
    sc.world.color = (0, 0, 0)
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, 0.82)
    cam.rotation_euler = (Vector((0, 0, 0.82)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = TMP
    bpy.ops.render.render(write_still=True)
    return load_px(TMP).mean(axis=2) > 0.5


f_ref, s_ref, b_ref = ref_masks(REF)
# Orientación: el frente puede venir en cualquier eje. Se prueba girando la malla 0/90/180/270.
best = None
for rot in (0, 90, 180, 270):
    R = Matrix.Rotation(math.radians(rot), 4, "Z")
    obj.data.transform(R)
    obj.data.update()
    sf, ss = iou(f_ref, mask(0)), iou(s_ref, mask(90))
    sb = iou(b_ref, mask(180))
    tot = sf + ss + sb
    log(f"giro {rot}: frente {sf:.3f} perfil {ss:.3f} espalda {sb:.3f}")
    if best is None or tot > best[0]:
        best = (tot, rot)
    obj.data.transform(R.inverted())
    obj.data.update()
rot = best[1]
obj.data.transform(Matrix.Rotation(math.radians(rot), 4, "Z"))
obj.data.update()
normalize()
sf = iou(f_ref, mask(0), os.path.join(OUT, "renders", f"ov-{TAG}-frente.png"))
ss = iou(s_ref, mask(90), os.path.join(OUT, "renders", f"ov-{TAG}-perfil.png"))
sb = iou(b_ref, mask(180), os.path.join(OUT, "renders", f"ov-{TAG}-espalda.png"))
log(f"RESULTADO {TAG}: giro {rot}°, frente {sf * 100:.1f}%, perfil {ss * 100:.1f}%, espalda {sb * 100:.1f}%")

# Renders sombreados (como la hoja) y malla normalizada.
sh.light = "STUDIO"
sc.world.color = (1, 1, 1)
mat.diffuse_color = (0.78, 0.78, 0.78, 1)
cam.data.ortho_scale = STATURE / 0.88
sc.render.resolution_x = 560
sc.render.resolution_y = 1000
zc = STATURE / 2 - 0.02
for label, ang in (("frente", 0), ("perfil", 90), ("espalda", 180), ("tres-cuartos", 45), ("espalda-tres-cuartos", 135)):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, zc)
    cam.rotation_euler = (Vector((0, 0, zc)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, "renders", f"{TAG}-{NAME}-{label}.png")
    bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
log("listo")
