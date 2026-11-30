"""
Quita pezón y areola: en cada seno busca la punta (el punto más adelantado del busto) y
reemplaza un disco alrededor por una superficie lisa ajustada (cuadrática) al anillo de piel
que lo rodea, a lo largo de la normal. Así el seno conserva su volumen y curva (no queda
cráter ni aplanado) y la transición al resto es suave. Después reparte los vértices sobre la
superficie (sin cambiar la forma) para que no queden caras aplastadas.
Uso: blender --background <x.blend> --python recursos/blender/sin_pezon.py -- <tag> [radio=0.028]
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
TAG = ARGS[0]
P = dict(radio=0.028, anillo=2.2, f0=0.66, f1=0.80, x=0.0, z=0.0)
for a in ARGS[1:]:
    k, v = a.split("=")
    P[k] = float(v)
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
M = np.array(ob.matrix_world)
inv = np.linalg.inv(M)
n = len(me.vertices)
co = np.empty(n * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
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


def normals(c):
    me.vertices.foreach_set("co", (c @ inv[:3, :3].T + inv[:3, 3]).ravel())
    me.update()
    nn = np.empty(n * 3)
    me.vertices.foreach_get("normal", nn)
    nn = nn.reshape(-1, 3) @ M[:3, :3].T
    return nn / (np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12)


H = co[:, 2].max()
f = co[:, 2] / H
torso = (np.abs(co[:, 0]) < 0.17) & (f > 0.66) & (f < 0.80)
r = P["radio"]
wt = np.zeros(n)
for sx in (-1, 1):
    side = torso & (co[:, 0] * sx > 0.03) & (co[:, 0] * sx < 0.15)
    nn = normals(co)
    # El pezón es la zona más "puntuda" (curvatura convexa máxima) del seno, no el punto más
    # adelantado: se busca con la curvatura alisada un poco.
    K = -((lap(co) - co) * nn).sum(1)
    Ks = K.copy()
    for _ in range(4):
        Ks = 0.5 * Ks + 0.5 * lap(Ks[:, None])[:, 0]
    sel = side & (nn[:, 1] < -0.3) & (f > P["f0"]) & (f < P["f1"])  # altura del pezón (no el pliegue de abajo)
    i0 = np.where(sel)[0][np.argmax(Ks[sel])]
    if P["x"] > 0:  # posición indicada a mano (x, z en metros): el vértice delantero más cercano
        near = side & (nn[:, 1] < -0.3)
        dd = np.hypot(co[:, 0] - sx * P["x"], co[:, 2] - P["z"])
        i0 = np.where(near)[0][np.argmin(dd[near])]
    tip = co[i0].copy()
    d = np.linalg.norm(co - tip, axis=1)
    nrm = nn[d < r].mean(0)
    nrm /= np.linalg.norm(nrm)
    t1 = np.cross(nrm, [0, 0, 1.0])
    t1 /= np.linalg.norm(t1)
    t2 = np.cross(nrm, t1)
    Pp = co - tip
    u, v, h = Pp @ t1, Pp @ t2, Pp @ nrm
    ring = (d >= r) & (d < r * P["anillo"]) & (h > -r * 2)
    A = np.stack([np.ones(ring.sum()), u[ring], v[ring], u[ring] ** 2, u[ring] * v[ring], v[ring] ** 2], 1)
    coef, *_ = np.linalg.lstsq(A, h[ring], rcond=None)
    inner = d < r * 1.15
    Ai = np.stack([np.ones(inner.sum()), u[inner], v[inner], u[inner] ** 2, u[inner] * v[inner], v[inner] ** 2], 1)
    hf = Ai @ coef
    t = np.clip(1 - d[inner] / (r * 1.15), 0, 1)
    w = np.clip((t * t * (3 - 2 * t)) * 1.8, 0, 1)
    co[inner] += ((hf - h[inner]) * w)[:, None] * nrm
    tt = np.clip(1 - d / (r * 1.6), 0, 1)
    wt = np.maximum(wt, tt * tt * (3 - 2 * tt))
    print(f"[lliw] seno {sx}: punta {np.round(tip * 100, 1)} cm, pezón quitado ({inner.sum()} vértices, máx {np.abs(hf - h[inner]).max() * 1000:.1f} mm)")
# Reparto tangencial (la forma no cambia) + alisado leve sin encoger en el disco.
nn = normals(co)
for _ in range(150):
    L = lap(co) - co
    L -= (L * nn).sum(1)[:, None] * nn
    co += 0.5 * wt[:, None] * L
W = wt[:, None]
for _ in range(10):
    for f_ in (0.5, -0.53):
        co = co + f_ * W * (lap(co) - co)
me.vertices.foreach_set("co", (co @ inv[:3, :3].T + inv[:3, 3]).ravel())
me.update()
if me.has_custom_normals:
    bpy.context.view_layer.objects.active = ob
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons:
    p.use_smooth = True
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
