"""
Imagen de un maniquí de silueta para la web: de frente, fondo transparente, tono claro cálido y
luz de estudio suave (como las tarjetas de la web). Misma escala para todos (1,56 m).
Uso: blender --background <maniqui-156.blend> --python recursos/blender/render_siluetas_web.py -- <salida.png> [vista]
  vista: frente (por defecto), perfil, 34
"""
import math
import sys

import bpy
from mathutils import Vector

A = sys.argv[sys.argv.index("--") + 1:]
OUTP = A[0]
VISTA = A[1] if len(A) > 1 else "frente"
sc = bpy.context.scene
for o in bpy.data.objects:
    if o.type == "MESH" and o.name != "Maniqui":
        o.hide_render = True
man = next(o for o in bpy.data.objects if o.type == "MESH" and not o.hide_render)
for p in man.data.polygons:
    p.use_smooth = True
m = bpy.data.materials.new("Web")
m.diffuse_color = (0.97, 0.95, 0.93, 1)
m.roughness = 0.55
man.data.materials.clear()
man.data.materials.append(m)

sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "STUDIO"
sh.color_type = "MATERIAL"
sh.show_specular_highlight = True
sh.show_cavity = True
sh.cavity_type = "WORLD"
sh.cavity_valley_factor = 0.6
sh.cavity_ridge_factor = 0.4
sh.show_shadows = False
sc.render.film_transparent = True
sc.view_settings.view_transform = "Standard"
sc.view_settings.exposure = 0.45
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"

cam = bpy.data.objects.new("cw", bpy.data.cameras.new("cw"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.72
ang = {"frente": 0, "perfil": 270, "34": 30}[VISTA]
a = math.radians(ang)
zc = 0.79
cam.location = (math.sin(a) * 6, -math.cos(a) * 6, zc)
cam.rotation_euler = (Vector((0, 0, zc)) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.resolution_x, sc.render.resolution_y = 900, 1800
sc.render.filepath = OUTP
bpy.ops.render.render(write_still=True)
