"""
Devuelve la forma del busto cuando la corrección de silueta la aplanó: conserva la forma general
(baja frecuencia) del maniquí y le suma el detalle (alta frecuencia) del busto de MakeHuman,
que tiene la misma malla. Zona: pecho, adelante.
Uso: blender --background <maniqui.blend> --python recursos/blender/detalle_busto.py -- <mh0.blend> <tag> [fuerza]
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
MH0, TAG = ARGS[0], ARGS[1]
K = float(ARGS[2]) if len(ARGS) > 2 else 1.0
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
with bpy.data.libraries.load(MH0) as (src, dst):
    dst.meshes = list(src.meshes)
mh = next(m for m in dst.meshes if m is not None and len(m.vertices) == len(me.vertices))


def get(m):
    c = np.empty(len(m.vertices) * 3)
    m.vertices.foreach_get("co", c)
    return c.reshape(-1, 3)


M = np.array(ob.matrix_world)
co = get(me) @ M[:3, :3].T + M[:3, 3]
hc = get(mh)
n = len(co)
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


def low(c, it=60):
    for _ in range(it):
        c = c + 0.5 * (lap(c) - c)
    return c


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


det_mh = hc - low(hc)
det_co = co - low(co)
H = co[:, 2].max()
f = co[:, 2] / H
cy = (co[:, 1].max() + co[:, 1].min()) / 2
w = smoothstep(0.69, 0.73, f) * (1 - smoothstep(0.78, 0.81, f))  # solo el busto (sin la cintura)
w *= 1 - smoothstep(cy - 0.02, cy + 0.03, co[:, 1])  # adelante
w *= 1 - smoothstep(0.15, 0.19, np.abs(co[:, 0]))  # sin brazos
out = co + K * w[:, None] * (det_mh - det_co)
print(f"[lliw] busto: {int((w > 0.5).sum())} vértices, cambio máx {np.linalg.norm(out - co, axis=1).max() * 1000:.1f} mm")
inv = np.linalg.inv(M)
me.vertices.foreach_set("co", (out @ inv[:3, :3].T + inv[:3, 3]).ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
