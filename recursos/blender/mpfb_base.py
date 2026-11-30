"""
Prueba: cuerpo base de MakeHuman (MPFB) en Blender, sin ajustes, con renders ortográficos de
frente, perfil y espalda para compararlo con la hoja de referencia.
Uso: blender --background --factory-startup --python recursos/blender/mpfb_base.py
"""
import math
import os

import addon_utils
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out", "renders")
os.makedirs(OUT, exist_ok=True)

addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.blender_org.mpfb.services.targetservice import TargetService  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
macro = TargetService.get_default_macro_info_dict()
macro.update(gender=0.0, age=0.5, muscle=0.5, weight=0.5, proportions=1.0, cupsize=0.5, firmness=0.5)
body = HumanService.create_human(macro_detail_dict=macro, feet_on_ground=True, scale=0.1)
print("[lliw] creado", body.name, len(body.data.vertices), "vértices", tuple(round(d, 3) for d in body.dimensions))
print("[lliw] grupos", [g.name for g in body.vertex_groups][:60])

sc = bpy.context.scene
m = bpy.data.materials.new("m")
m.diffuse_color = (0.8, 0.8, 0.8, 1)
body.data.materials.append(m)
for p in body.data.polygons:
    p.use_smooth = True
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
H = body.dimensions.z
cam.data.ortho_scale = H * 1.15
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"
sc.display.shading.color_type = "MATERIAL"
sc.render.resolution_x = 700
sc.render.resolution_y = 1000
sc.world = bpy.data.worlds.new("w")
sc.world.color = (1, 1, 1)
sc.view_settings.view_transform = "Standard"
for label, ang in (("frente", 0), ("perfil", 90), ("espalda", 180)):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, H / 2)
    cam.rotation_euler = (Vector((0, 0, H / 2)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"mpfb-{label}.png")
    bpy.ops.render.render(write_still=True)
print("[lliw] ok")
