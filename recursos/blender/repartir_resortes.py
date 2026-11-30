"""
Reparte vértices apretados con resortes: cada arista tira o empuja hacia el largo típico de la
zona (las aristas aplastadas se estiran), y en cada paso se vuelve a la superficie original (la
forma no cambia). Para marcas de sombra que vienen de caras aplastadas (aristas < 1 mm), donde el
promedio de vecinos (repartir.py) no alcanza. Zona: círculo (centro, radio) y su espejo x -> -x.
Uso: blender --background <x.blend> --python recursos/blender/repartir_resortes.py -- <tag> x,y,z,radio [iter=800] [mezcla=0.3]
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
A = sys.argv[sys.argv.index("--") + 1:]
TAG = A[0]
X, Y, Z, R = map(float, A[1].split(","))
IT = int(A[2]) if len(A) > 2 else 800
MIX = float(A[3]) if len(A) > 3 else 0.3  # parte de promedio de vecinos (evita que se den vuelta caras)
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
n = len(me.vertices)
co = np.empty(n * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
tree = BVHTree.FromPolygons([Vector(v) for v in co], [list(p.vertices) for p in me.polygons])
ed = np.empty(len(me.edges) * 2, dtype=np.int64)
me.edges.foreach_get("vertices", ed)
ed = ed.reshape(-1, 2)
deg = np.bincount(ed.ravel(), minlength=n).astype(float)
deg[deg == 0] = 1
wt = np.zeros(n)
for c in (np.array([X, Y, Z]), np.array([-X, Y, Z])):
    t = np.clip(1 - np.linalg.norm(co - c, axis=1) / R, 0, 1)
    wt = np.maximum(wt, t * t * (3 - 2 * t))
act = np.where(wt > 0)[0]
L0 = np.linalg.norm(co[ed[:, 0]] - co[ed[:, 1]], axis=1)
sel = (wt[ed[:, 0]] > 0) | (wt[ed[:, 1]] > 0)
target = float(np.median(L0[sel]))
for it in range(IT):
    e = co[ed[:, 1]] - co[ed[:, 0]]
    L = np.linalg.norm(e, axis=1) + 1e-12
    f = ((L - target) / L)[:, None] * e * 0.25  # >0 tira (arista larga), <0 empuja (aplastada)
    d = np.zeros_like(co)
    np.add.at(d, ed[:, 0], f)
    np.add.at(d, ed[:, 1], -f)
    um = np.zeros_like(co)
    np.add.at(um, ed[:, 0], co[ed[:, 1]])
    np.add.at(um, ed[:, 1], co[ed[:, 0]])
    um = um / deg[:, None] - co
    co = co + wt[:, None] * (d * 0.5 + MIX * um)
    if it % 5 == 4 or it == IT - 1:
        for i in act:
            loc, *_ = tree.find_nearest(Vector(co[i]))
            co[i] = loc[:]
# Caras dadas vuelta (la normal de la cara contra la de la superficie): se relajan solo sus vértices
# y su vecindad inmediata hasta que no quede ninguna.
tris = [list(p.vertices) for p in me.polygons]
tri_c = np.array([t[:3] for t in tris])
nbr = [[] for _ in range(n)]
for a_, b_ in ed:
    nbr[a_].append(b_)
    nbr[b_].append(a_)
for rnd in range(12):
    p0, p1, p2 = co[tri_c[:, 0]], co[tri_c[:, 1]], co[tri_c[:, 2]]
    fn = np.cross(p1 - p0, p2 - p0)
    cand = np.where(wt[tri_c].max(1) > 0)[0]
    bad = []
    for fi in cand:
        cen = (p0[fi] + p1[fi] + p2[fi]) / 3
        _, sn, _, _ = tree.find_nearest(Vector(cen))
        if np.dot(fn[fi], np.array(sn)) <= 0:
            bad.append(fi)
    print(f"[lliw] caras dadas vuelta (vuelta {rnd}): {len(bad)}")
    if not bad:
        break
    vs = set()
    for fi in bad:
        for v in tris[fi]:
            vs.add(v)
            vs.update(nbr[v])
    vs = np.array(sorted(vs))
    for _ in range(40):
        avg = np.array([co[nbr[v]].mean(0) for v in vs])
        co[vs] = 0.5 * co[vs] + 0.5 * avg
        for v in vs:
            loc, *_ = tree.find_nearest(Vector(co[v]))
            co[v] = loc[:]
L1 = np.linalg.norm(co[ed[:, 0]] - co[ed[:, 1]], axis=1)
s2 = (wt[ed[:, 0]] > 0.5)
print(f"[lliw] largo típico {target * 1000:.2f} mm; arista mínima: {L0[s2].min() * 1000:.2f} -> {L1[s2].min() * 1000:.2f} mm")
me.vertices.foreach_set("co", co.ravel())
me.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
print("[lliw] listo")
