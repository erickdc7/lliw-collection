"""
Calibra la pose de la mano de MakeHuman contra la hoja de manos de ChatGPT: renderiza la mano
en un marco canónico (antebrazo vertical, pulgar al frente) en las mismas 4 vistas que la hoja
(dorso, lado del pulgar, lado del meñique, palma), para varias variantes de pose.
Uso: blender --background --factory-startup --python recursos/blender/prueba_mano2.py -- '<json de variantes>'
"""
import json
import math
import os
import sys

import addon_utils
import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
sys.path.insert(0, HERE)
VARS = json.loads(sys.argv[sys.argv.index("--") + 1])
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
FIT = json.load(open(os.path.join(OUT, "ajuste-reloj.json")))
gi = body.vertex_groups["body"].index
in_body = {v.index for v in body.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)}
sc = bpy.context.scene
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 0.26
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"
sc.render.resolution_x = sc.render.resolution_y = 400
sc.world = bpy.data.worlds.new("w")
sc.world.color = (1, 1, 1)


def straighten(pb, M, wrist, axis):
    for _ in range(3):
        knuckle = M @ pb["finger3-1.R"].head
        q = (knuckle - wrist).normalized().rotation_difference(axis)
        wb = pb["wrist.R"]
        Mw = wb.matrix.copy()
        h = Mw.translation.copy()
        wb.matrix = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ Mw
        bpy.context.view_layer.update()


for name, var in VARS.items():
    C.HAND.update(var.get("hand", {}))
    C.apply_pose(rig, {k: v for k, v in FIT["params"].items() if k in C.POSE_KEYS})
    C.relax_hands(rig)
    pb = rig.pose.bones
    # Pulgar (base): giro extra en ejes locales, para pegarlo al índice.
    t = pb["finger1-1.R"]
    t.rotation_mode = "XYZ"
    t.rotation_euler = [math.radians(a) for a in var.get("pulgar1", (0, 0, 0))]
    t2 = pb["finger1-2.R"]
    t2.rotation_mode = "XYZ"
    t2.rotation_euler = [math.radians(a) for a in var.get("pulgar2", (0, 0, 0))]
    bpy.context.view_layer.update()
    M = rig.matrix_world
    elbow = M @ pb["lowerarm01.R"].head
    wrist = M @ pb["wrist.R"].head
    axis = (wrist - elbow).normalized()
    straighten(pb, M, wrist, axis)
    thumb = (M @ pb["finger2-1.R"].head) - (M @ pb["finger5-1.R"].head)  # meñique → índice
    thumb = (thumb - axis * thumb.dot(axis)).normalized()
    # Marco canónico: antebrazo hacia -z, pulgar hacia -y, palma hacia +x (mano derecha).
    w = -axis
    v = -thumb
    u = v.cross(w)
    R = Matrix((u, v, w))
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
    bm = bmesh.new()
    bm.from_mesh(me)
    keep = []
    for vv in bm.verts:
        d = vv.co - wrist
        s_ = d.dot(axis)
        if vv.index in in_body and s_ > -0.06 and (d - axis * s_).length < 0.11 and vv.co.x < 0:
            vv.co = R @ d
            keep.append(vv)
    bmesh.ops.delete(bm, geom=[x for x in bm.verts if x not in set(keep)], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("m", me)
    sc.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    body.hide_render = True
    c = Vector((0, 0, -0.07))
    for k, (label, ang) in enumerate((("dorso", 270), ("pulgar", 0), ("menique", 180), ("palma", 90))):
        a = math.radians(ang)
        cam.location = c + Vector((math.sin(a) * 2, -math.cos(a) * 2, 0))
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(OUT, "renders", f"pm-{name}-{k}.png")
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(ob, do_unlink=True)
    body.hide_render = False
    print("[lliw] variante", name)
