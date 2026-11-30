"""
Escala un maniquí a una altura dada (los pies quedan en el piso, la forma no cambia) y mide sus
medidas de confección: busto, cintura, cadera (contornos), ancho de hombros (punta a punta),
largo de brazo (hombro a muñeca), talle de espalda (nuca a cintura) y contorno de cuello.
Uso: blender --background <maniqui.blend> --python recursos/blender/medir_cuerpo.py -- <parte.npy> <tag> [altura_m]
  (sin altura: solo mide)
"""
import math
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
A = sys.argv[sys.argv.index("--") + 1:]
PART = np.load(A[0])
TAG = A[1]
HT = float(A[2]) if len(A) > 2 else None
ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
M = np.array(ob.matrix_world)
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
co[:, 2] -= co[:, 2].min()
if HT:
    k = HT / co[:, 2].max()
    co *= k
    inv = np.linalg.inv(M)
    me.vertices.foreach_set("co", (co @ inv[:3, :3].T + inv[:3, 3]).ravel())
    me.update()
H = co[:, 2].max()
torso = (PART == 0) | ((PART == 2) & (co[:, 2] > 0.5 * H))


def cross2(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def hull_perim(p):
    p = np.unique(np.round(p, 5), axis=0)
    p = p[np.lexsort((p[:, 1], p[:, 0]))]

    def half(pts):
        h = []
        for q in pts:
            while len(h) >= 2 and cross2(h[-1] - h[-2], q - h[-2]) <= 0:
                h.pop()
            h.append(q)
        return h

    h = np.array(half(p)[:-1] + half(p[::-1])[:-1])
    return float(np.linalg.norm(np.roll(h, -1, 0) - h, axis=1).sum())


def circ(z, xmax=None):
    s = co[torso & (np.abs(co[:, 2] - z) < 0.004)]
    if xmax:
        s = s[np.abs(s[:, 0]) < xmax]
    return hull_perim(s[:, :2]) if len(s) > 10 else 0.0


zs = np.arange(0.45 * H, 0.85 * H, 0.0025)
wid = np.array([np.ptp(co[torso & (np.abs(co[:, 2] - z) < 0.004), 0]) if (torso & (np.abs(co[:, 2] - z) < 0.004)).sum() > 5 else 0 for z in zs])
cs = np.array([circ(z, 0.2 * H / 1.65 * 1.0) for z in zs])
# cintura: contorno mínimo entre 55 % y 70 % de la altura; cadera: máximo entre 45 % y 58 %;
# busto: máximo entre 68 % y 78 %
def band(a, b):
    return (zs > a * H) & (zs < b * H)


iw = np.where(band(0.58, 0.70))[0][np.argmin(cs[band(0.58, 0.70)])]
ih = np.where(band(0.47, 0.58))[0][np.argmax(cs[band(0.47, 0.58)])]
ib = np.where(band(0.70, 0.78))[0][np.argmax(cs[band(0.70, 0.78)])]
# hombros: ancho máximo del cuerpo (sin manos) cerca del 82 % de la altura
up = co[(PART != 1) & (co[:, 2] > 0.78 * H) & (co[:, 2] < 0.86 * H)]
shoulder = float(np.ptp(up[:, 0]))
# cuello: contorno mínimo entre 85 % y 88 %
zn = np.arange(0.84 * H, 0.89 * H, 0.002)
cn = [circ(z, 0.08 * H / 1.65) for z in zn]
neck = min(c for c in cn if c > 0)
# nuca (7.ª cervical aprox.): donde el cuello se une a la espalda = base del cuello
nape = float(zn[int(np.argmin([abs(c - neck) for c in cn]))]) - 0.01 * H / 1.65
# brazo: de la punta del hombro a la muñeca (por el eje del brazo derecho)
arm = co[(PART == 3) & (co[:, 0] < 0)]
hand = co[(PART == 1) & (co[:, 0] < -0.1) & (co[:, 2] > 0.4 * H) & (co[:, 2] < 0.6 * H)]
top = arm[np.argmax(arm[:, 2] - 0.3 * np.abs(arm[:, 0]))]
wr = hand[np.argmax(hand[:, 2])]
arm_len = float(np.linalg.norm(top - wr))
print(f"[med] {TAG}: altura {H * 100:.1f} cm")
print(f"[med] busto {cs[ib] * 100:.1f} cm (a {zs[ib] * 100:.0f} cm) | cintura {cs[iw] * 100:.1f} cm (a {zs[iw] * 100:.0f} cm) | cadera {cs[ih] * 100:.1f} cm (a {zs[ih] * 100:.0f} cm)")
print(f"[med] hombros {shoulder * 100:.1f} cm | brazo {arm_len * 100:.1f} cm | cuello {neck * 100:.1f} cm | talle espalda {(nape - zs[iw]) * 100:.1f} cm (nuca a {nape * 100:.0f} cm)")
if HT:
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
    bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
