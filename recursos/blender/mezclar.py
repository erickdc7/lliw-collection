"""
Mezcla dos versiones del maniquí con la MISMA malla (mismos vértices): de una altura para abajo
usa la segunda (p. ej., piernas rectas de envolver.py) y arriba la primera, con transición suave.
Uso: blender --background --factory-startup --python recursos/blender/mezclar.py -- <arriba.obj> <abajo.obj> <z0> <z1> <tag>
(debajo de z0 todo es <abajo>, encima de z1 todo es <arriba>; alturas en metros)
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
A_, B_, Z0, Z1, TAG = sys.argv[sys.argv.index("--") + 1:]
Z0, Z1 = float(Z0), float(Z1)
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(p):
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=p)
    o = next(x for x in bpy.data.objects if x not in before)
    c = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", c)
    return o, c.reshape(-1, 3) @ np.array(o.matrix_world)[:3, :3].T + np.array(o.matrix_world)[:3, 3]


oa, A = load(A_)
ob, B = load(B_)
assert len(A) == len(B), "las mallas no tienen los mismos vértices"
d = np.linalg.norm(A - B, axis=1)
print(f"[lliw] diferencia entre versiones: media {d.mean() * 1000:.1f} mm, mediana {np.median(d) * 1000:.1f} mm")
t = np.clip((A[:, 2] - Z0) / (Z1 - Z0), 0, 1)
w = (t * t * (3 - 2 * t))[:, None]  # 0 abajo, 1 arriba
C = A * w + B * (1 - w)
oa.matrix_world.identity()
oa.data.vertices.foreach_set("co", C.ravel())
oa.data.update()
bpy.data.objects.remove(ob, do_unlink=True)
for p in oa.data.polygons:
    p.use_smooth = True
bpy.ops.object.select_all(action="DESELECT")
oa.select_set(True)
bpy.context.view_layer.objects.active = oa
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
