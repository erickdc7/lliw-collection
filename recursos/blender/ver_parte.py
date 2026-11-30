"""Renders rápidos de una pieza (4 vistas alrededor). Uso: blender -b -P recursos/blender/ver_parte.py -- <glb> <salida.png>"""
import math, os, sys
import bpy
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.data.objects if x.type == "MESH")
sc = bpy.context.scene
bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
c = sum(bb, Vector()) / 8
size = max((max(v[i] for v in bb) - min(v[i] for v in bb)) for i in range(3))
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = size * 1.2
sc.render.engine = "BLENDER_WORKBENCH"; sc.display.shading.light = "STUDIO"
sc.render.resolution_x = sc.render.resolution_y = 400
sc.world = bpy.data.worlds.new("w"); sc.world.color = (1, 1, 1)
for p in o.data.polygons: p.use_smooth = True
paths = []
for k, ang in enumerate((0, 90, 180, 270)):
    t = math.radians(ang)
    cam.location = c + Vector((math.sin(t) * 5, -math.cos(t) * 5, 0))
    cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
    p = dst.replace(".png", f"-{k}.png"); sc.render.filepath = p; bpy.ops.render.render(write_still=True); paths.append(p)
print("[lliw] ok", o.dimensions[:])
