"""
Rehace el busto del maniquí desde cero (cuando la corrección de silueta lo deformó):
1. Alisa el pecho (quita los senos deformados) con Laplaciano ponderado.
2. Modela dos senos redondeados: pendiente suave arriba, parte inferior más llena con un pliegue
   suave, separación al centro y leve orientación hacia afuera. Desplazamiento hacia adelante
   (mezcla de la normal y del eje frontal), perfil de campana coseno.
Uso: blender --background <x.blend> --python recursos/blender/busto.py -- <tag> [alto_m] [separación_m]
     [proyección_m] [radio_ancho] [radio_arriba] [radio_abajo]
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
TAG = ARGS[0]
num = [float(a) for a in ARGS[1:]]
CZ, SEP, A, RX, RUP, RDN = (num + [None] * 6)[:6]
CZ = CZ or 1.218  # altura del pezón (línea "Bust" de la hoja)
SEP = SEP or 0.075  # distancia de cada seno al centro
A = A or 0.035  # proyección máxima
RX = RX or 0.075
RUP = RUP or 0.11
RDN = RDN or 0.065

ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
M = np.array(ob.matrix_world)
inv = np.linalg.inv(M)
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
n = len(co)
ed = np.empty(len(me.edges) * 2, dtype=np.int64)
me.edges.foreach_get("vertices", ed)
ed = ed.reshape(-1, 2)
deg = np.bincount(ed.ravel(), minlength=n).astype(float)
deg[deg == 0] = 1


def lap(f):
    s = np.zeros_like(f)
    np.add.at(s, ed[:, 0], f[ed[:, 1]])
    np.add.at(s, ed[:, 1], f[ed[:, 0]])
    return s / deg[:, None]


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def normals(c):
    me.vertices.foreach_set("co", (c @ inv[:3, :3].T + inv[:3, 3]).ravel())
    me.update()
    nn = np.empty(n * 3)
    me.vertices.foreach_get("normal", nn)
    nn = nn.reshape(-1, 3) @ M[:3, :3].T
    return nn / (np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12)


nrm = normals(co)
band = (np.abs(co[:, 2] - CZ) < 0.15) & (np.abs(co[:, 0]) < 0.16)
cy = (co[band, 1].max() + co[band, 1].min()) / 2
front = nrm[:, 1] < -0.15
# 1. Pecho liso: zona de los senos (elipse amplia), solo por delante.
r0 = np.zeros(n)
for sx in (-1, 1):
    dx = (co[:, 0] - sx * SEP) / (RX * 1.6)
    dz = (co[:, 2] - CZ) / np.where(co[:, 2] > CZ, RUP * 1.4, RDN * 1.9)
    r0 = np.maximum(r0, 1 - smoothstep(0.7, 1.0, np.sqrt(dx ** 2 + dz ** 2)))
r0 *= 1 - smoothstep(cy - 0.01, cy + 0.03, co[:, 1])
W = r0[:, None]
for _ in range(int(os.environ.get("LLIW_ALISAR", "80"))):
    co = co + 0.5 * W * (lap(co) - co)
for _ in range(20):
    for f_ in (0.5, -0.53):
        co = co + f_ * W * (lap(co) - co)
nrm = normals(co)
front = smoothstep(0.0, 0.5, -nrm[:, 1])  # transición gradual (sin cortes)
# 2. Senos: campana coseno elíptica (más larga hacia arriba, más corta y llena abajo).
disp = np.zeros((n, 3))
for sx in (-1, 1):
    dx = (co[:, 0] - sx * SEP) / RX
    # Radio vertical que cambia de a poco (sin "codo" en la línea del centro): corto abajo
    # (parte inferior llena y pliegue suave), largo arriba (pendiente suave desde el pecho).
    zr = co[:, 2] - CZ
    Rz = RDN + (RUP - RDN) * smoothstep(-0.04, 0.05, zr)
    r = np.sqrt(dx ** 2 + (zr / Rz) ** 2)
    bell = 0.5 + 0.5 * np.cos(np.pi * np.clip(r, 0, 1))
    d = np.array([0.15 * sx, -1.0, 0.0])  # adelante y un poco hacia afuera
    d /= np.linalg.norm(d)
    disp += (A * bell * front)[:, None] * d[None, :]
co = co + disp
# Alisado leve del resultado (sin encoger) para que no queden aristas.
w2 = (np.linalg.norm(disp, axis=1) > 1e-4) | (r0 > 0.01)
W2 = w2[:, None].astype(float)
for _ in range(12):
    for f_ in (0.5, -0.53):
        co = co + f_ * W2 * (lap(co) - co)
print(f"[lliw] busto rehecho: alto {CZ} m, separación {SEP} m, proyección {A * 100:.1f} cm")
me.vertices.foreach_set("co", (co @ inv[:3, :3].T + inv[:3, 3]).ravel())
me.update()
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
if me.has_custom_normals:
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons:
    p.use_smooth = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
