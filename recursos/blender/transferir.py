"""
Transfiere una zona limpia (busto y axilas) de otra silueta con la MISMA malla:
  nuevo = fuente + baja_frecuencia(destino - fuente)
La forma general es la del destino (ancho, volumen de la silueta) y el detalle fino (forma del
busto, axila sin arrugas) es el de la fuente. Opcional: agranda el busto (detalle de la fuente
respecto de su versión alisada, multiplicado por `k` solo en los senos).
Uso: blender --background <destino.blend> --python recursos/blender/transferir.py -- <fuente.blend> <tag> [k] [iter]
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
SRC, TAG = ARGS[0], ARGS[1]
K = float(ARGS[2]) if len(ARGS) > 2 else 1.0
IT = int(ARGS[3]) if len(ARGS) > 3 else 150

ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
n = len(me.vertices)
with bpy.data.libraries.load(SRC) as (src, dst):
    dst.meshes = list(src.meshes)
sm = next(m for m in dst.meshes if m is not None and len(m.vertices) == n)


def get(m):
    c = np.empty(n * 3)
    m.vertices.foreach_get("co", c)
    return c.reshape(-1, 3)


T, S = get(me), get(sm)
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


def low(f, it):
    for _ in range(it):
        f = f + 0.5 * (lap(f) - f)
    return f


H = T[:, 2].max()
f = T[:, 2] / H
# Zona: torso alto (pecho, axilas, parte alta de la espalda), transición suave.
F0 = float(os.environ.get("LLIW_F0", "0.60"))
F1 = float(os.environ.get("LLIW_F1", "0.80"))
w = smoothstep(F0, F0 + 0.05, f) * (1 - smoothstep(F1, F1 + 0.04, f))
fS = S[:, 2] / S[:, 2].max()
if os.environ.get("LLIW_SIN_CUELLO"):  # el cuello no se toca (la fuente lo tiene más fino)
    zc0, xc0 = map(float, os.environ["LLIW_SIN_CUELLO"].split(","))
    w *= 1 - (1 - smoothstep(xc0, xc0 + 0.03, np.abs(T[:, 0]))) * smoothstep(zc0 - 0.02, zc0, f)
w *= 1 - smoothstep(F1, F1 + 0.04, fS)  # también por la altura en la fuente (boca/ojos de la fuente fuera)
w *= 1 - smoothstep(float(os.environ.get("LLIW_X0", "0.20")), float(os.environ.get("LLIW_X1", "0.26")), np.abs(T[:, 0]))  # sin brazos
# Brazos y manos (etiquetas de envolver.py, LLIW_PARTE): no se tocan; borde suave.
if os.environ.get("LLIW_PARTE"):
    PART = np.load(os.environ["LLIW_PARTE"])
    aw = np.isin(PART, (1, 3)).astype(float)[:, None]
    for _ in range(8):
        aw = np.maximum(aw, 0.5 * (aw + lap(aw)))
    w *= 1 - aw[:, 0]
if os.environ.get("LLIW_SOLO_FRENTE"):  # solo la mitad delantera (la espalda queda igual)
    zc_ = (f > 0.6) & (f < 0.84) & (np.abs(T[:, 0]) < 0.15)
    cyz = np.median(T[zc_, 1])
    w *= 1 - smoothstep(cyz - 0.04, cyz + 0.0, T[:, 1])
D = T - S
# Zona de los senos: la diferencia se rellena (armónico) desde el borde, así el busto deformado
# del destino no se copia; queda el busto de la fuente desplazado con la forma de alrededor.
cy = np.median(S[(np.abs(f - 0.73) < 0.02) & (np.abs(S[:, 0]) < 0.15), 1])
bz = (f > 0.655) & (f < 0.80) & (np.abs(S[:, 0]) < 0.175) & (S[:, 1] < cy)


def harm(F, m, it=4000):
    F = F.copy()
    for _ in range(it):
        L = lap(F)
        F[m] = L[m]
    return F


if os.environ.get("LLIW_HOMBRO"):  # hombros y base del cuello: forma de la fuente (anatomía limpia)
    z0_, z1_, xm_ = map(float, os.environ["LLIW_HOMBRO"].split(","))
    bz = bz | ((f > z0_) & (f < z1_) & (np.abs(S[:, 0]) < xm_))
D = harm(D, bz)
D = low(D, IT)
new = S + D
if K != 1.0:  # busto más lleno: altura de los senos de la fuente (sobre su pecho sin senos) x K
    # Elipse alrededor de cada seno (centro = punto más adelantado de cada lado).
    el = np.zeros(n, bool)
    wq = np.zeros(n)
    for sx in (-1, 1):
        side = (np.abs(f - 0.735) < 0.04) & (S[:, 0] * sx > 0.03) & (S[:, 0] * sx < 0.15)
        tip = S[np.where(side)[0][np.argmin(S[side, 1])]]
        rr = np.sqrt(((S[:, 0] - tip[0]) / 0.085) ** 2 + ((S[:, 2] - tip[2]) / np.where(S[:, 2] > tip[2], 0.10, 0.075)) ** 2)
        el |= (rr < 1) & (S[:, 1] < cy)
        wq = np.maximum(wq, 1 - smoothstep(0.6, 1.0, rr))
        print(f"[lliw] seno {sx}: punta {np.round(tip * 100, 1)} cm")
    B = (S - harm(S, el)) * ((S[:, 1] < cy) * wq)[:, None]
    new = new + (K - 1) * B
if False:
    det = S - low(S, 60)
    cy = np.median(S[(np.abs(f - 0.73) < 0.02) & (np.abs(S[:, 0]) < 0.15), 1])
    wb = smoothstep(0.68, 0.70, f) * (1 - smoothstep(0.76, 0.79, f))
    wb *= (1 - smoothstep(0.15, 0.19, np.abs(S[:, 0]))) * (1 - smoothstep(cy - 0.03, cy + 0.01, S[:, 1]))
    new = new + ((K - 1) * wb)[:, None] * det
out = T * (1 - w[:, None]) + new * w[:, None]
print(f"[lliw] transferido: {int((w > 0.5).sum())} vértices, cambio máx {np.linalg.norm(out - T, axis=1).max() * 1000:.1f} mm")
me.vertices.foreach_set("co", out.ravel())
me.update()
if me.has_custom_normals:
    bpy.context.view_layer.objects.active = ob
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons:
    p.use_smooth = True
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
print("[lliw] listo")
