"""
Alisa (sin encoger) una franja del cuerpo: alturas z0..z1 (metros) y |x| < xmax, con bordes
suaves. Laplaciano (deshace pliegues/escalones) + Taubin (conserva el volumen).
Uso: blender --background <x.blend> --python recursos/blender/alisar_zona.py -- <tag> z0 z1 xmax [lap=40] [taubin=30]
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
A = sys.argv[sys.argv.index("--") + 1:]
TAG, Z0, Z1, XM = A[0], float(A[1]), float(A[2]), float(A[3])
LAP = int(A[4]) if len(A) > 4 else 40
TAU = int(A[5]) if len(A) > 5 else 30
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
n = len(me.vertices)
co = np.empty(n * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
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


def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


w = ss(Z0, Z0 + 0.03, co[:, 2]) * (1 - ss(Z1 - 0.03, Z1, co[:, 2])) * (1 - ss(XM - 0.03, XM, np.abs(co[:, 0])))
W = w[:, None]
for _ in range(LAP):
    co = co + 0.5 * W * (lap(co) - co)
for _ in range(TAU):
    for f in (0.5, -0.53):
        co = co + f * W * (lap(co) - co)
print(f"[lliw] zona alisada: {int((w > 0.5).sum())} vértices")
me.vertices.foreach_set("co", co.ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
