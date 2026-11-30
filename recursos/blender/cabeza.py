"""
Copia la cabeza (y el cuello alto) de otra silueta con la MISMA malla, desplazada para que
calce en el cuello del destino, con transición suave. Sirve cuando la corrección de silueta
deformó la cabeza (p. ej., con una hoja cuya cabeza es más ancha o cuadrada).
Uso: blender --background <destino.blend> --python recursos/blender/cabeza.py -- <fuente.blend> <tag> [z0=0.86 z1=0.895] (fracción de la altura)
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
SRC, TAG = ARGS[0], ARGS[1]
P = dict(z0=0.86, z1=0.895)
for a in ARGS[2:]:
    k, v = a.split("=")
    P[k] = float(v)
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
n = len(me.vertices)
with bpy.data.libraries.load(SRC) as (s, d):
    d.meshes = list(s.meshes)
sm = next(m for m in d.meshes if m is not None and len(m.vertices) == n)


def get(m):
    c = np.empty(n * 3)
    m.vertices.foreach_get("co", c)
    return c.reshape(-1, 3)


T, S = get(me), get(sm)
H = T[:, 2].max()
f = T[:, 2] / H
band = (f > P["z0"] - 0.01) & (f < P["z0"] + 0.01)
off = (T[band] - S[band]).mean(0)
t = np.clip((f - P["z0"]) / (P["z1"] - P["z0"]), 0, 1)
w = (t * t * (3 - 2 * t))[:, None]
out = T * (1 - w) + (S + off) * w
print(f"[lliw] cabeza copiada: desplazamiento {np.round(off * 1000, 1)} mm, {int((w[:, 0] > 0.5).sum())} vértices")
me.vertices.foreach_set("co", out.ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
