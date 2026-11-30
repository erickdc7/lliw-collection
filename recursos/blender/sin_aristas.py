"""
Quita las aristas/caras marcadas como "duras" (sharp_edge / sharp_face, vienen del OBJ): dibujan
líneas y hundimientos en la luz aunque la forma sea lisa (mentón, barriga, pezón).
Uso: blender --background <x.blend> --python recursos/blender/sin_aristas.py -- <tag>
"""
import os
import sys

import bpy

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
TAG = sys.argv[sys.argv.index("--") + 1]
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
for name in ("sharp_edge", "sharp_face"):
    a = me.attributes.get(name)
    if a is not None:
        cnt = sum(1 for d in a.data if d.value)
        me.attributes.remove(a)
        print(f"[lliw] {name}: {cnt} quitados")
if me.has_custom_normals:
    bpy.context.view_layer.objects.active = ob
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons:
    p.use_smooth = True
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False, export_normals=False)
print("[lliw] listo")
