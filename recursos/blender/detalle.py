"""Primeros planos del maniquí guardado (busto, hombros) para revisar detalles.
Uso: blender --background out/maniqui-mpfb-reloj.blend --python recursos/blender/detalle.py -- reloj"""
import math, os, sys
import bpy
from mathutils import Vector
NAME = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "reloj"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "renders")
sc = bpy.context.scene
man = next(o for o in bpy.data.objects if o.type == "MESH")
mat = bpy.data.materials.new("gris")
mat.diffuse_color = (0.78, 0.78, 0.78, 1)
man.data.materials.clear()
man.data.materials.append(mat)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = float(dict(enumerate(sys.argv[sys.argv.index("--") + 1:])).get(1, 0.75))
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"
sc.display.shading.color_type = "MATERIAL"
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.color = (1, 1, 1)
sc.view_settings.view_transform = "Standard"
sc.render.resolution_x = 700
sc.render.resolution_y = 700
c = Vector((0, 0, float(dict(enumerate(sys.argv[sys.argv.index("--") + 1:])).get(2, 1.28))))
for label, ang in (("frente", 0), ("perfil", 90), ("tres-cuartos", 40), ("espalda", 180)):
    a = math.radians(ang)
    cam.location = c + Vector((math.sin(a) * 5, -math.cos(a) * 5, 0))
    cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"det-{NAME}-{label}.png")
    bpy.ops.render.render(write_still=True)
print("[lliw] ok")
