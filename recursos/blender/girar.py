"""
Vistas de giro (como en el visor 3D de la web): cámara en perspectiva alrededor del maniquí.
Uso: blender --background <x.blend> --python recursos/blender/girar.py -- <prefijo> [ángulos...]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out", "renders")
ARGS = sys.argv[sys.argv.index("--") + 1:]
PRE = ARGS[0]
ANGS = [float(a) for a in ARGS[1:]] or [0, 30, 60, 90, 150, 180, 210, 270, 330]
sc = bpy.context.scene
cam = sc.camera
cam.data.type = "PERSP"
cam.data.lens = 75
sc.render.resolution_x, sc.render.resolution_y = 500, 900
zc = 0.85
for ang in ANGS:
    a = math.radians(ang)
    cam.location = (math.sin(a) * 4.2, -math.cos(a) * 4.2, 0.9)
    cam.rotation_euler = (Vector((0, 0, zc)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"{PRE}-{int(ang):03d}.png")
    bpy.ops.render.render(write_still=True)
print("[lliw] giro listo")
