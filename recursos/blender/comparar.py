"""
Renders ortográficos del maniquí (frente, perfil, espalda) en el mismo encuadre que la hoja de
referencia, para compararlos lado a lado.
Uso: blender --background --factory-startup --python recursos/blender/comparar.py -- reloj
"""
import math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
SHAPE = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "reloj"
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.wm.obj_import(filepath=os.path.join(OUT, f"maniqui-{SHAPE}.obj"), forward_axis="NEGATIVE_Z", up_axis="Y")
body = bpy.context.selected_objects[0]
for p in body.data.polygons:
    p.use_smooth = True
m = bpy.data.materials.new("m"); m.diffuse_color = (0.8, 0.8, 0.8, 1); body.data.materials.append(m)
H = body.dimensions.z if body.dimensions.z > 1 else body.dimensions.y
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = 1.9
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "MATERIAL"
sc.render.resolution_x = 700; sc.render.resolution_y = 1000
sc.world = bpy.data.worlds.new("w"); sc.world.color = (1, 1, 1)
sc.view_settings.view_transform = "Standard"
for label, ang in (("frente", 0), ("perfil", 90), ("espalda", 180)):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, 0.84)
    cam.rotation_euler = (Vector((0, 0, 0.84)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, "renders", f"cmp-{SHAPE}-{label}.png")
    bpy.ops.render.render(write_still=True)
print("[lliw] ok")
