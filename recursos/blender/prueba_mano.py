"""Prueba rápida: mano en primer plano con una pose de dedos (para calibrar ejes)."""
import json, math, os, sys
import addon_utils, bpy
from mathutils import Matrix, Vector
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "out")
sys.path.insert(0, HERE)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService
import controles as C
bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
FIT = json.load(open(os.path.join(OUT, "ajuste-reloj.json")))
body = HumanService.create_human(macro_detail_dict=FIT["macro"], feet_on_ground=True, scale=0.1)
rig = HumanService.add_builtin_rig(body, "default")
C.apply_pose(rig, FIT["params"])
VAR = [(0, 1), (0, 1), (0, 1), (0, 1)]
sc = bpy.context.scene
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = 0.32
sc.render.engine = "BLENDER_WORKBENCH"; sc.display.shading.light = "STUDIO"
sc.render.resolution_x = 500; sc.render.resolution_y = 500
sc.world = bpy.data.worlds.new("w"); sc.world.color = (1, 1, 1)


for k, (eje, sg) in enumerate(VAR):
  C.HAND["eje"] = eje; C.HAND["signo"] = sg; C.HAND["junta"] = 0; C.HAND["flex"] = 8; C.FIXED["muneca"] = 12; C.FIXED["muneca_dentro"] = [0, 15, 30, -15][k]
  C.relax_hands(rig)
  bpy.context.view_layer.update()
  pb = rig.pose.bones["wrist.L"]; c = rig.matrix_world @ pb.tail + Vector((0, 0, -0.06))
  for label, ang in (("frente", 0), ("lado", 90)):
    a = math.radians(ang)
    cam.location = c + Vector((math.sin(a) * 2, -math.cos(a) * 2, 0))
    cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, "renders", f"mano-{k}-{label}.png")
    bpy.ops.render.render(write_still=True)
print("[lliw] ok")
