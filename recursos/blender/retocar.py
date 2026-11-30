"""
Retoque final del maniquí (no cambia la malla: mismos vértices, sirve para las prendas):
1. Franja de la mandíbula (debajo del mentón): ahí se juntan la cabeza proyectada y el cuello y
   queda un pliegue fino; se alisa con Laplaciano (deshace el pliegue) y luego Taubin.
2. Marcas señaladas a mano en un render de detalle.py, a ambos lados (en espejo).
   Cada marca: "ángulo,escala,centro_z,px,py,radio" (px/py en el render de 700x700; radio en m).
3. Borra las normales guardadas en el OBJ (dejan líneas aunque la forma sea lisa).
Uso: blender --background <x.blend> --python recursos/blender/retocar.py -- <tag> [<marca>...]
(una marca también puede ser "p:x,y,z,radio" en metros)
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
TAG = ARGS[0]
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
M = np.array(ob.matrix_world)
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
n = len(co)
tree = BVHTree.FromPolygons([Vector(v) for v in co], [list(p.vertices) for p in me.polygons])
ed = np.empty(len(me.edges) * 2, dtype=np.int64)
me.edges.foreach_get("vertices", ed)
ed = ed.reshape(-1, 2)
deg = np.bincount(ed.ravel(), minlength=n).astype(float)
deg[deg == 0] = 1


def lap(f):
    s = np.zeros_like(f)
    np.add.at(s, ed[:, 0], f[ed[:, 1]])
    np.add.at(s, ed[:, 1], f[ed[:, 0]])
    return s / deg[:, None]


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# 1. Mandíbula: franja de altura bajo el mentón, solo adelante y cerca del centro.
H = co[:, 2].max()
head = co[co[:, 2] > H * 0.9]
hy = (head[:, 1].max() + head[:, 1].min()) / 2
f = co[:, 2] / H
wj = smoothstep(0.850, 0.865, f) * (1 - smoothstep(0.895, 0.910, f))
wj *= 1 - smoothstep(hy - 0.01, hy + 0.02, co[:, 1])  # parte delantera
wj *= 1 - smoothstep(0.055, 0.075, np.abs(co[:, 0]))
if os.environ.get("LLIW_MANDIBULA") != "1":  # experimental: hoy jala el interior de la boca
    wj[:] = 0
W = wj[:, None]
for _ in range(60):
    co = co + 0.5 * W * (lap(co) - co)
for _ in range(20):
    for f_ in (0.5, -0.53):
        co = co + f_ * W * (lap(co) - co)
print(f"[lliw] mandíbula: {int((wj > 0.5).sum())} vértices alisados")

# 1b. Franja del torso por delante (pliegues horizontales del abdomen), si se pide:
#     LLIW_TORSO="z0,z1" en metros.
if os.environ.get("LLIW_TORSO"):
    z0, z1 = map(float, os.environ["LLIW_TORSO"].split(","))
    band = (co[:, 2] > z0) & (co[:, 2] < z1) & (np.abs(co[:, 0]) < 0.15)
    cy = (co[band, 1].max() + co[band, 1].min()) / 2  # centro del torso a esa altura
    wt = smoothstep(z0, z0 + 0.04, co[:, 2]) * (1 - smoothstep(z1 - 0.04, z1, co[:, 2]))
    wt *= 1 - smoothstep(cy - 0.02, cy + 0.04, co[:, 1])
    wt *= 1 - smoothstep(0.15, 0.19, np.abs(co[:, 0]))
    Wt = wt[:, None]
    for _ in range(40):  # Laplaciano: deshace el pliegue
        co = co + 0.5 * Wt * (lap(co) - co)
    for _ in range(40):
        for f_ in (0.5, -0.53):
            co = co + f_ * Wt * (lap(co) - co)
    print(f"[lliw] torso: {int((wt > 0.5).sum())} vértices alisados")

# 2. Marcas a mano.
w = np.zeros(n)
for m in ARGS[1:]:
    if m.startswith("p:"):  # punto en metros: "p:x,y,z,radio" (y su espejo)
        x_, y_, z_, rad = map(float, m[2:].split(","))
        for p in (np.array([x_, y_, z_]), np.array([-x_, y_, z_])):
            t = np.clip(1 - np.linalg.norm(co - p, axis=1) / rad, 0, 1)
            w = np.maximum(w, t * t * (3 - 2 * t))
        print(f"[lliw] punto en {x_ * 100:.1f}, {y_ * 100:.1f}, {z_ * 100:.1f} cm")
        continue
    ang, scale, zc, px, py, rad = map(float, m.split(","))
    a = math.radians(ang)
    view = Vector((-math.sin(a), math.cos(a), 0))  # de la cámara hacia el cuerpo
    right = Vector((math.cos(a), math.sin(a), 0))
    u = (px - 350) / 700 * scale
    v = (350 - py) / 700 * scale
    origin = Vector((0, 0, zc)) - view * 5 + right * u + Vector((0, 0, v))
    hit = tree.ray_cast(origin, view, 10)
    if hit[0] is None:
        print("[lliw] marca sin superficie:", m)
        continue
    for p in (np.array(hit[0]), np.array(hit[0]) * [-1, 1, 1]):
        d = np.linalg.norm(co - p, axis=1)
        t = np.clip(1 - d / rad, 0, 1)
        w = np.maximum(w, t * t * (3 - 2 * t))
    print(f"[lliw] marca en {np.round(np.array(hit[0]) * 100, 1)} cm")
W = w[:, None]
for _ in range(int(os.environ.get("LLIW_ITER", "30"))):
    co = co + 0.5 * W * (lap(co) - co)
for _ in range(40):
    for f_ in (0.5, -0.53):
        co = co + f_ * W * (lap(co) - co)

inv = np.linalg.inv(M)
me.vertices.foreach_set("co", (co @ inv[:3, :3].T + inv[:3, 3]).ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
if me.has_custom_normals:
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons:
    p.use_smooth = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
