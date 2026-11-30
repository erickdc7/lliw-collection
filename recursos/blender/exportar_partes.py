"""
Exporta un maniquí de silueta en dos OBJ separados según las etiquetas de partes (renvR-parte.npy):
cuerpo (torso, piernas, cabeza, pies) y brazos (brazos y manos). Así el perfil para la web separa
brazos y torso sin adivinar, aunque la mano toque el muslo o el codo la cintura.
Uso: blender --background <maniqui-156.blend> --python recursos/blender/exportar_partes.py -- <parte.npy> <cuerpo.obj> <brazos.obj>
"""
import sys

import bmesh
import bpy
import numpy as np

A = sys.argv[sys.argv.index("--") + 1:]
PART = np.load(A[0])
ob = next(o for o in bpy.data.objects if o.type == "MESH" and o.name == "Maniqui") if "Maniqui" in bpy.data.objects else next(o for o in bpy.data.objects if o.type == "MESH")
M = np.array(ob.matrix_world)
co = np.empty(len(ob.data.vertices) * 3)
ob.data.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
H = co[:, 2].max() - co[:, 2].min()
z = (co[:, 2] - co[:, 2].min()) / H * 1.65  # alturas en el espacio de 1,65 m (como blazer.py)
arm = (PART == 3) | (np.isin(PART, (1, 2)) & (z > 0.5) & (z < 1.05))


def export(keep, path):
    me = ob.data.copy()
    o = bpy.data.objects.new("parte", me)
    o.matrix_world = ob.matrix_world
    bpy.context.scene.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep[v.index]], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    for x in bpy.context.scene.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.wm.obj_export(filepath=path, export_selected_objects=True, export_materials=False)
    bpy.data.objects.remove(o, do_unlink=True)


export(~arm, A[1])
export(arm, A[2])
print(f"[partes] cuerpo {int((~arm).sum())} · brazos {int(arm.sum())} vértices")
