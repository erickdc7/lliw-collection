"""
Deja el maniquí exactamente simétrico (izquierda = derecha en espejo) usando los pares de
vértices que guarda envolver.py (<tag_envolver>-espejo.npy). Guarda <tag>.blend y <tag>.obj.
Uso: blender --background out/env2.blend --python recursos/blender/simetrizar.py -- <espejo.npy> <tag> [<parte.npy>]
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
MIRROR = np.load(ARGS[0])
TAG = ARGS[1]
ob = next(o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) == len(MIRROR))
me = ob.data
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
cx = (co[:, 0].max() + co[:, 0].min()) / 2
co[:, 0] -= cx
sym = (co + co[MIRROR] * [-1, 1, 1]) / 2
# Manos: promediar dos manos un poco distintas deforma los dedos; se copia la derecha (x<0) en
# espejo, entera, sobre la izquierda.
if len(ARGS) > 2:
    PART = np.load(ARGS[2])
    hand_l = (PART == 1) & (co[:, 0] > 0) & (co[:, 2] > 0.5)  # (hay tobillos mal etiquetados como mano)
    hand_r_src = MIRROR[hand_l]
    sym[hand_l] = co[hand_r_src] * [-1, 1, 1]
    sym[hand_r_src] = co[hand_r_src]
    print(f"[lliw] manos copiadas en espejo: {hand_l.sum()} vértices")
print(f"[lliw] simetría: cambio medio {np.linalg.norm(sym - co, axis=1).mean() * 1000:.2f} mm, máx {np.linalg.norm(sym - co, axis=1).max() * 1000:.1f} mm")
me.vertices.foreach_set("co", sym.ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
