"""
Parche liso: en un círculo (centro, radio) la piel se reemplaza por una superficie cuadrática
ajustada al anillo de alrededor (sin encoger ni hundir, a diferencia del alisado). Se aplica
también en espejo (x -> -x).
Uso: blender --background <x.blend> --python recursos/blender/parche.py -- <tag> x,y,z,radio [...]
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
TAG = ARGS[0]
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
n = len(me.vertices)
co = np.empty(n * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
nn = np.empty(n * 3)
me.vertices.foreach_get("normal", nn)
nn = nn.reshape(-1, 3)
for a in ARGS[1:]:
    x, y, z, r = map(float, a.split(","))
    for c in (np.array([x, y, z]), np.array([-x, y, z])):
        d = np.linalg.norm(co - c, axis=1)
        near = d < r * 2.0
        nrm = nn[near & (d < r)].mean(0)
        nrm /= np.linalg.norm(nrm)
        t1 = np.cross(nrm, [0, 0, 1.0])
        t1 /= np.linalg.norm(t1)
        t2 = np.cross(nrm, t1)
        P = co - c
        u, v, h = P @ t1, P @ t2, P @ nrm
        ring = near & (d >= r)
        A = np.stack([np.ones(ring.sum()), u[ring], v[ring], u[ring] ** 2, u[ring] * v[ring], v[ring] ** 2], 1)
        coef, *_ = np.linalg.lstsq(A, h[ring], rcond=None)
        inner = d < r
        Ai = np.stack([np.ones(inner.sum()), u[inner], v[inner], u[inner] ** 2, u[inner] * v[inner], v[inner] ** 2], 1)
        hf = Ai @ coef
        t = np.clip(1 - d[inner] / r, 0, 1)
        wgt = t * t * (3 - 2 * t)
        wgt = np.clip(wgt * 1.6, 0, 1)
        co[inner] += ((hf - h[inner]) * wgt)[:, None] * nrm
        print(f"[lliw] parche {np.round(c * 100, 1)}: {inner.sum()} vértices, máx {np.abs(hf - h[inner]).max() * 1000:.1f} mm")
# Desenredar: relajación TANGENCIAL (los vértices se reparten sobre la superficie, sin
# cambiar la forma), para caras plegadas de lado.
ed = np.empty(len(me.edges) * 2, dtype=np.int64)
me.edges.foreach_get("vertices", ed)
ed = ed.reshape(-1, 2)
deg = np.bincount(ed.ravel(), minlength=n).astype(float)
deg[deg == 0] = 1
wt = np.zeros(n)
for a in ARGS[1:]:
    x, y, z, r = map(float, a.split(","))
    for c in (np.array([x, y, z]), np.array([-x, y, z])):
        d = np.linalg.norm(co - c, axis=1)
        t = np.clip(1 - d / (r * 1.6), 0, 1)
        wt = np.maximum(wt, t * t * (3 - 2 * t))
for _ in range(300):
    s_ = np.zeros_like(co)
    np.add.at(s_, ed[:, 0], co[ed[:, 1]])
    np.add.at(s_, ed[:, 1], co[ed[:, 0]])
    L = s_ / deg[:, None] - co
    L -= (L * nn).sum(1)[:, None] * nn
    co += 0.5 * wt[:, None] * L
me.vertices.foreach_set("co", co.ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
