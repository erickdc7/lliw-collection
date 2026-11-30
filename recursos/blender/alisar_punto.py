"""
Alisado local (Taubin: sin encoger) alrededor de un punto y su espejo (x -> -x): quita pliegues
chicos (cambios bruscos de la normal) sin cambiar el volumen ni la forma de alrededor.
Uso: blender --background <x.blend> --python recursos/blender/alisar_punto.py -- <tag> x,y,z,r0,r1 [iter=40]
  r0: radio donde se alisa del todo · r1: radio donde ya no se toca (transición suave)
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
A = sys.argv[sys.argv.index("--") + 1:]
TAG = A[0]
X, Y, Z, R0, R1 = map(float, A[1].split(","))
IT = int(A[2]) if len(A) > 2 else 40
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


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


w = np.zeros(n)
for sx in (1, -1):
    d = np.linalg.norm(co - np.array([X * sx, Y, Z]), axis=1)
    w = np.maximum(w, 1 - smoothstep(R0, R1, d))
w = w[:, None]
new = co.copy()
for _ in range(IT):
    new = new + w * 0.5 * (lap(new) - new)
    new = new + w * -0.53 * (lap(new) - new)
print(f"[lliw] alisado en {int((w[:, 0] > 0.5).sum())} vértices, cambio máx {np.linalg.norm(new - co, axis=1).max() * 1000:.2f} mm")
me.vertices.foreach_set("co", new.ravel())
me.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
print("[lliw] listo")
