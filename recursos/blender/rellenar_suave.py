"""
Rellena una zona redonda (y su espejo x -> -x) con la superficie más suave posible que empalma
con lo de alrededor (flujo bilaplaciano, «thin plate»): continúa la curvatura del cuerpo sin bordes
ni pliegues. Sirve para borrar marcas chicas (pliegues, hoyitos) sin aplanar ni abultar.
Uso: blender --background <x.blend> --python recursos/blender/rellenar_suave.py -- <tag> x,y,z,radio [x,y,z,radio ...] [iter=3000]
  (varias zonas: se rellena la unión, útil para marcas alargadas)
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
A = sys.argv[sys.argv.index("--") + 1:]
TAG = A[0]
ZONAS = [tuple(map(float, a.split(","))) for a in A[1:] if "," in a]
IT = next((int(a) for a in A[1:] if "," not in a), 3000)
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
    return s / deg[:, None] - f


m = np.zeros(n, bool)
for X, Y, Z, R in ZONAS:
    for sx in (1, -1):
        m |= np.linalg.norm(co - np.array([X * sx, Y, Z]), axis=1) < R
idx = np.where(m)[0]
# Solución directa del bilaplaciano (L² x = 0 en la zona, con los vecinos de afuera fijos): la
# superficie más suave que empalma con el borde. El flujo iterativo convergía muy lento en zonas
# grandes y dejaba la marca a medias.
loc_ = m.copy()
for _ in range(3):
    nb = np.zeros(n, bool)
    nb[ed[loc_[ed[:, 0]], 1]] = True
    nb[ed[loc_[ed[:, 1]], 0]] = True
    loc_ |= nb
lid = np.where(loc_)[0]
pos = -np.ones(n, dtype=np.int64)
pos[lid] = np.arange(len(lid))
Lm = -np.eye(len(lid))
for a_, b_ in ed:
    if loc_[a_] and loc_[b_]:
        Lm[pos[a_], pos[b_]] += 1.0 / deg[a_]
        Lm[pos[b_], pos[a_]] += 1.0 / deg[b_]
Mm = Lm @ Lm
Zi = pos[idx]
Bi = np.setdiff1d(np.arange(len(lid)), Zi)
new = co.copy()
rhs = -Mm[np.ix_(Zi, Bi)] @ co[lid[Bi]]
new[idx] = np.linalg.solve(Mm[np.ix_(Zi, Zi)], rhs)
print(f"[lliw] relleno suave: {len(idx)} vértices, cambio máx {np.linalg.norm(new - co, axis=1).max() * 1000:.2f} mm")
me.vertices.foreach_set("co", new.ravel())
me.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
print("[lliw] listo")
