"""
Borra una marca chica (pliegue, hoyito) tratando la zona como un relieve sobre un plano: se ajusta
una superficie suave (thin-plate spline con un poco de regularización) a los puntos del ANILLO de
alrededor y los vértices de adentro se mueven solo en la dirección de la normal media hasta caer
sobre ella. No hay corrimiento lateral de vértices (a diferencia del bilaplaciano con pesos
uniformes), así que las caras aplastadas no vuelven a armar el pliegue. Se aplica en la zona y en su
espejo (x -> -x). Solo toca el torso si se pasa la tabla de partes.
Uso: blender --background <x.blend> --python recursos/blender/alisar_altura.py -- <tag> x,y,z,r [x,y,z,r ...]
       [anillo=1.8] [lambda=1e-6] [parte.npy]
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
A = sys.argv[sys.argv.index("--") + 1:]
TAG = A[0]
ZONAS = [tuple(map(float, a.split(","))) for a in A[1:] if a.count(",") == 3]
NUM = [float(a) for a in A[1:] if "," not in a and not a.endswith(".npy")]
ANILLO = NUM[0] if len(NUM) > 0 else 1.8
LAM = NUM[1] if len(NUM) > 1 else 1e-6
PARTE = next((a for a in A[1:] if a.endswith(".npy")), None)

ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
n = len(me.vertices)
co = np.empty(n * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
nn = np.empty(n * 3)
me.vertices.foreach_get("normal", nn)
nn = nn.reshape(-1, 3)
ok = np.ones(n, bool)
if PARTE:
    ok = np.load(PARTE) == 0


def phi(r):
    with np.errstate(divide="ignore", invalid="ignore"):
        v = r * r * np.log(r)
    return np.nan_to_num(v)


new = co.copy()
for X, Y, Z, R in ZONAS:
    for sx in (1, -1):
        c = np.array([X * sx, Y, Z])
        d = np.linalg.norm(new - c, axis=1)
        zona = ok & (d < R)
        apoyo = ok & (d >= R) & (d < R * ANILLO)
        n0 = nn[zona | apoyo].mean(0)
        n0 /= np.linalg.norm(n0)
        t1 = np.cross(n0, [0, 0, 1.0])
        t1 /= np.linalg.norm(t1)
        t2 = np.cross(n0, t1)
        P = new[apoyo] - c
        if len(P) > 900:
            P = P[np.linspace(0, len(P) - 1, 900).astype(int)]
        uv = np.c_[P @ t1, P @ t2]
        h = P @ n0
        k = len(uv)
        K = phi(np.linalg.norm(uv[:, None] - uv[None], axis=2)) + LAM * np.eye(k)
        Pm = np.c_[np.ones(k), uv]
        M = np.zeros((k + 3, k + 3))
        M[:k, :k], M[:k, k:], M[k:, :k] = K, Pm, Pm.T
        sol = np.linalg.solve(M, np.r_[h, np.zeros(3)])
        w, a = sol[:k], sol[k:]
        iz = np.where(zona)[0]
        Q = new[iz] - c
        uq = np.c_[Q @ t1, Q @ t2]
        hq = Q @ n0
        hf = phi(np.linalg.norm(uq[:, None] - uv[None], axis=2)) @ w + a[0] + uq @ a[1:]
        # Peso: 1 en el centro, baja suave hacia el borde de la zona (empalma con lo que no se toca).
        t = np.clip(d[iz] / R, 0, 1)
        t = np.clip((t - 0.6) / 0.4, 0, 1)
        wt = 1 - t * t * (3 - 2 * t)
        new[iz] += (wt * (hf - hq))[:, None] * n0
        print(f"[lliw] zona {c.round(3)}: {len(iz)} vértices, apoyo {k}, cambio máx {np.abs(wt * (hf - hq)).max() * 1000:.2f} mm")
me.vertices.foreach_set("co", new.ravel())
me.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
print("[lliw] listo")
