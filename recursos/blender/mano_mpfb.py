"""
Exporta la mano DERECHA de MakeHuman (MPFB) en pose relajada (palma hacia el muslo, dedos
juntos y apenas flexionados), con 4 cm de antebrazo, para injertarla en el maniquí.
Guarda out/mano-mpfb.obj y out/mano-mpfb.json (muñeca, eje del antebrazo y dirección de la palma).
Uso: blender --background --factory-startup --python recursos/blender/mano_mpfb.py
"""
import json
import math
import os
import sys

import addon_utils
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
sys.path.insert(0, HERE)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.blender_org.mpfb.services.targetservice import TargetService  # noqa: E402

import controles as C  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
macro = TargetService.get_default_macro_info_dict()
macro.update(gender=0.0, age=0.5, muscle=0.3, weight=0.45, proportions=1.0)
body = HumanService.create_human(macro_detail_dict=macro, feet_on_ground=True, scale=0.1)
rig = HumanService.add_builtin_rig(body, "default")
# Brazo colgando como en el maniquí (pose del ajuste de la silueta), mano relajada.
FIT = json.load(open(os.path.join(OUT, "ajuste-reloj.json")))
C.apply_pose(rig, {k: v for k, v in FIT["params"].items() if k in C.POSE_KEYS})
C.relax_hands(rig)
# Pulgar recostado junto al índice (calibrado contra la hoja de manos con prueba_mano2.py).
t1 = rig.pose.bones["finger1-1.R"]
t1.rotation_mode = "XYZ"
t1.rotation_euler = (math.radians(15), math.radians(-25), 0)
bpy.context.view_layer.update()
pb = rig.pose.bones
M = rig.matrix_world
elbow = M @ pb["lowerarm01.R"].head
wrist = M @ pb["wrist.R"].head
axis = (wrist - elbow).normalized()  # hacia la mano
# Muñeca recta: la mano sigue la línea del antebrazo (en la foto no se dobla), con un leve
# quiebre de 6° hacia la palma.
from mathutils import Matrix  # noqa: E402

for _ in range(3):
    knuckle = M @ pb["finger3-1.R"].head
    hand_dir = (knuckle - wrist).normalized()
    q = hand_dir.rotation_difference(axis)
    R = q.to_matrix().to_4x4()
    wb = pb["wrist.R"]
    Mw = wb.matrix.copy()
    h = Mw.translation.copy()
    wb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ Mw
    bpy.context.view_layer.update()
log_dir = (M @ pb["finger3-1.R"].head - wrist).normalized()
print("[lliw] ángulo mano-antebrazo", round(math.degrees(log_dir.angle(axis)), 1))
# "Adelante" de la mano: línea de nudillos del meñique al índice (con la palma hacia el muslo,
# el índice queda adelante). El pulgar no sirve: su punta queda frente a la palma.
thumb = (M @ pb["finger2-1.R"].head) - (M @ pb["finger5-1.R"].head)
thumb = (thumb - axis * thumb.dot(axis)).normalized()

dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
gi = body.vertex_groups["body"].index
in_body = {v.index for v in body.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)}
import bmesh  # noqa: E402

bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
STUB = 0.04  # antebrazo que se conserva arriba de la muñeca
keep = set()
for v in bm.verts:
    if v.index not in in_body:
        continue
    d = v.co - wrist
    s = d.dot(axis)
    rad = (d - axis * s).length
    if s > -STUB and rad < 0.11 and v.co.x < 0:
        keep.add(v)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context="VERTS")
# Solo la pieza conectada a la muñeca (deja afuera el muslo, que puede quedar cerca).
start = min(bm.verts, key=lambda v: (v.co - wrist).length)
best, stack, seen = [], [start], {start}
while stack:
    a = stack.pop()
    best.append(a)
    for e in a.link_edges:
        b = e.other_vert(a)
        if b not in seen:
            seen.add(b)
            stack.append(b)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in set(best)], context="VERTS")
# Palma: dirección perpendicular al eje que apunta hacia el lado del pulgar/palma = hacia el
# centro del cuerpo cuando cuelga (x creciente para la mano derecha).
cen = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
inward = Vector((1, 0, 0))
inward = (inward - axis * inward.dot(axis)).normalized()
out_me = bpy.data.meshes.new("mano")
bm.to_mesh(out_me)
bm.free()
ob = bpy.data.objects.new("mano", out_me)
bpy.context.scene.collection.objects.link(ob)
for o in (body, rig):
    bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.data.objects):
    if o is not ob:
        bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, "mano-mpfb.obj"), export_selected_objects=True, export_materials=False, forward_axis="Y", up_axis="Z")
json.dump(
    {"wrist": list(wrist), "axis": list(axis), "inward": list(inward), "thumb": list(thumb), "stub": STUB, "length": max((v.co - wrist).dot(axis) for v in out_me.vertices)},
    open(os.path.join(OUT, "mano-mpfb.json"), "w"),
    indent=1,
)
print("[lliw] mano", len(out_me.vertices), "vértices, largo", round(max((v.co - wrist).dot(axis) for v in out_me.vertices), 3))
