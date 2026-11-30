"""
Renders de una prenda puesta (colores de los materiales): frente, perfil (mirando a la derecha,
como las hojas), espalda (ortográficas) y 3/4 delante y detrás (perspectiva).
Uso: blender --background <prenda.blend> --python recursos/blender/ver_prenda.py -- <prefijo> [escala=1.9 centro=0.85]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "renders")
A = sys.argv[sys.argv.index("--") + 1:]
PRE = A[0]
P = dict(escala=1.9, centro=0.85, cresta=1.5)
for a in A[1:]:
    k, v = a.split("=")
    P[k] = float(v)
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "STUDIO"
sh.color_type = "MATERIAL"
sh.show_specular_highlight = False
sh.show_cavity = True
sh.cavity_type = "BOTH"
sh.cavity_valley_factor = 2.0
sh.cavity_ridge_factor = P["cresta"]
sh.curvature_valley_factor = 2.0
sh.curvature_ridge_factor = P["cresta"]
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.color = (1, 1, 1)
sc.view_settings.view_transform = "Standard"
cam = bpy.data.objects.new("cv", bpy.data.cameras.new("cv"))
sc.collection.objects.link(cam)
sc.camera = cam
zc = P["centro"]
views = [("frente", 0, "ORTHO"), ("perfil", 270, "ORTHO"), ("espalda", 180, "ORTHO"), ("34", 35, "PERSP"), ("34-espalda", 145, "PERSP")]
for label, ang, kind in views:
    a = math.radians(ang)
    cam.data.type = kind
    if kind == "ORTHO":
        cam.data.ortho_scale = P["escala"]
        sc.render.resolution_x, sc.render.resolution_y = 560, int(560 * 1.75)
        d = 6
    else:
        cam.data.lens = 75
        sc.render.resolution_x, sc.render.resolution_y = 560, 1000
        d = 4.2 * P["escala"] / 1.9
    cam.location = (math.sin(a) * d, -math.cos(a) * d, zc + (0.05 if kind == "PERSP" else 0))
    cam.rotation_euler = (Vector((0, 0, zc)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"{PRE}-{label}.png")
    bpy.ops.render.render(write_still=True)
print("[lliw] renders listos")
