"""
Busto como VOLUMEN (no como bulto pegado): cada seno es un elipsoide; la piel del pecho que
queda dentro se empuja hasta su superficie (radialmente desde el centro), con una mezcla suave
(softplus) en el borde: transición amplia arriba (pendiente desde la clavícula) y pliegue
definido abajo. Antes se alisa el pecho (quita el seno anterior, puntas y aristas).
Uso: blender --background <x.blend> --python recursos/blender/busto2.py -- <tag> [k=v ...]
     claves: cz sep ax ay up dn pro ksup kinf
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
TAG = ARGS[0]
P = dict(suave=25, nucleo=4000, alisar_mh=0, hx=0.135, hy=-0.068, hz=1.223, hr=0.045, pinf=0.55, psup=1.8, cz=1.205, sep=0.082, ax=0.072, ay=0.065, up=0.10, dn=0.068, pro=0.05, ksup=0.014, kinf=0.003, alisar=220)
for a in ARGS[1:]:
    k, v = a.split("=")
    P[k] = float(v)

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


CZ = P["cz"]
nrm = normals(co)
# 1. Pecho liso (zona amplia del busto, por delante; sin brazos).
torso = (np.abs(co[:, 2] - CZ) < 0.2) & (np.abs(co[:, 0]) < 0.2)
xmax = np.percentile(np.abs(co[torso & (np.abs(co[:, 2] - CZ) < 0.02) & (nrm[:, 1] < 0.3)][:, 0]), 97)
wz = smoothstep(CZ - 0.15, CZ - 0.10, co[:, 2]) * (1 - smoothstep(CZ + 0.12, CZ + 0.17, co[:, 2]))
wx = 1 - smoothstep(xmax - 0.03, xmax + 0.005, np.abs(co[:, 0]))
wf = smoothstep(-0.1, 0.4, -nrm[:, 1])
w0 = wz * wx * wf
W = w0[:, None]
# Pecho reconstruido con la estructura limpia de MakeHuman (misma malla, sin pliegues):
# x_i = promedio(vecinos) + w·delta_MH_i, con el borde fijo. delta_MH alisado = sin pezón.
with bpy.data.libraries.load(os.path.join(OUT, "mh0.blend")) as (src_, dst_):
    dst_.meshes = list(src_.meshes)
mhm = next(m for m in dst_.meshes if m is not None and len(m.vertices) == n)
mh = np.empty(n * 3)
mhm.vertices.foreach_get("co", mh)
mh = mh.reshape(-1, 3)
for _ in range(int(P["alisar_mh"])):
    mh = mh + 0.5 * W * (lap(mh) - mh)  # sin el busto ni pezón de MakeHuman
delta = mh - lap(mh)
# Sin el seno de MakeHuman: dentro de una elipse amplia alrededor de cada seno, delta = 0
# (superficie lisa/armónica ahí; el seno se modela después).
bm_ = np.zeros(n)
for sx in (-1, 1):
    rr = np.sqrt(((co[:, 0] - sx * P["sep"]) / 0.11) ** 2 + ((co[:, 2] - CZ) / 0.11) ** 2)
    bm_ = np.maximum(bm_, 1 - smoothstep(0.6, 1.0, rr))
delta *= (1 - bm_)[:, None]
inside = w0 > 0.02
for _ in range(int(P["alisar"])):
    co = np.where(inside[:, None], (1 - W) * co + W * (lap(co) + delta), co)
# Pezón de MakeHuman (malla muy densa, tarda en alisarse): vueltas extra solo ahí.
core = (bm_ > 0.3) & inside
for _ in range(int(P["nucleo"])):
    L_ = lap(co)
    co[core] = L_[core]
nrm = normals(co)
# 2. Senos: altura h(x, z) empujada por la normal de la piel ya alisada.
#    Abajo: domo lleno (1-r²)^0.55 -> parte inferior redonda con pliegue suave.
#    Arriba: (1-r²)^1.8 -> pendiente larga y suave desde la clavícula.
nrm = normals(co)
band_ = torso & (np.abs(co[:, 2] - CZ) < 0.03)
cy_ = (co[band_, 1].max() + co[band_, 1].min()) / 2
front_ = 1 - smoothstep(cy_ - 0.03, cy_ + 0.01, co[:, 1])
D = np.zeros((n, 3))
for sx in (-1, 1):
    u = (co[:, 0] - sx * P["sep"]) / P["ax"]
    zv = co[:, 2] - CZ
    R = P["dn"] + (P["up"] - P["dn"]) * smoothstep(-0.02, 0.03, zv)
    r2 = u ** 2 + (zv / R) ** 2
    a = P["pinf"] + (P["psup"] - P["pinf"]) * smoothstep(-0.03, 0.05, zv)
    hs = np.clip(1 - r2, 0, 1) ** a
    d = np.array([0.12 * sx, -1.0, 0.0])
    d /= np.linalg.norm(d)
    dirv = 0.5 * nrm + 0.5 * d
    dirv /= np.linalg.norm(dirv, axis=1, keepdims=True)
    D += (P["pro"] * hs * front_)[:, None] * dirv
# El campo de desplazamiento se alisa (no la piel): sin aristas ni pliegues, misma forma.
peak0 = np.linalg.norm(D, axis=1).max()
for _ in range(int(P["suave"])):
    D = D + 0.5 * (lap(D) - D)
D *= peak0 / max(np.linalg.norm(D, axis=1).max(), 1e-9)
co = co + D
# 3. Alisado leve sin encoger en toda la zona.
for _ in range(int(P.get("final", 8))):
    for f_ in (0.5, -0.53):
        co = co + f_ * W * (lap(co) - co)
print(f"[lliw] busto (volumen): {P}")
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
