"""
Reparte vértices apretados (caras aplastadas, aristas < 1 mm que dan sombras raras): relajación
tangencial uniforme en un círculo (y su espejo), proyectando a la superficie original en cada
paso (la forma no cambia). Después conviene parche.py para alisar.
Uso: blender --background <x.blend> --python recursos/blender/repartir.py -- <tag> x,y,z,radio [iter]
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
TAG = ARGS[0]
x, y, z, r = map(float, ARGS[1].split(","))
IT = int(ARGS[2]) if len(ARGS) > 2 else 1500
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
wt = np.zeros(n)
for c in (np.array([x, y, z]), np.array([-x, y, z])):
    d = np.linalg.norm(co - c, axis=1)
    t = np.clip(1 - d / r, 0, 1)
    wt = np.maximum(wt, t * t * (3 - 2 * t))
act = np.where(wt > 0)[0]
L0 = np.linalg.norm(co[ed[:, 0]] - co[ed[:, 1]], axis=1)
for it in range(IT):
    s_ = np.zeros_like(co)
    np.add.at(s_, ed[:, 0], co[ed[:, 1]])
    np.add.at(s_, ed[:, 1], co[ed[:, 0]])
    co = co + 0.5 * wt[:, None] * (s_ / deg[:, None] - co)
    if it % 10 == 9 or it == IT - 1:
        for i in act:
            loc, *_ = tree.find_nearest(Vector(co[i]))
            co[i] = loc[:]
L1 = np.linalg.norm(co[ed[:, 0]] - co[ed[:, 1]], axis=1)
sel = (wt[ed[:, 0]] > 0.5)
print(f"[lliw] arista mínima: {L0[sel].min() * 1000:.2f} -> {L1[sel].min() * 1000:.2f} mm")
me.vertices.foreach_set("co", co.ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
