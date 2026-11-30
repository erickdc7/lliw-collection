"""
Busto por mapa de profundidad (vista de frente): la cara delantera del pecho es y(x, z).
1. Se arma una grilla regular (en metros, no depende de la densidad de la malla) con la
   profundidad actual y se desenfoca (Gaussiana): pecho liso, sin el seno anterior ni pezones.
2. Se suman dos senos analíticos: domo (1-r²)^a con radio vertical largo arriba (pendiente suave
   desde la clavícula) y corto abajo (parte inferior llena, pliegue suave); se desenfoca apenas
   para que no quede ninguna arista.
3. Cada vértice delantero toma la nueva profundidad (mezcla suave en los bordes de la zona).
Uso: blender --background <x.blend> --python recursos/blender/busto3.py -- <tag> [clave=valor ...]
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
TAG = ARGS[0]
P = dict(cz=1.205, sep=0.085, ax=0.08, up=0.12, dn=0.07, pro=0.045, pinf=0.6, psup=1.6,
         sig_base=0.03, campo=40, sig_busto=0.008, out=0.12, xr=0.17, zr0=0.16, zr1=0.15)
for a in ARGS[1:]:
    k, v = a.split("=")
    P[k] = float(v)
CZ = P["cz"]

ob = next(o for o in bpy.data.objects if o.type == "MESH")
me = ob.data
M = np.array(ob.matrix_world)
inv = np.linalg.inv(M)
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
n = len(co)
nn = np.empty(n * 3)
me.vertices.foreach_get("normal", nn)
nrm = nn.reshape(-1, 3) @ M[:3, :3].T
nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def gblur(a, sig, h):
    r = max(1, int(3 * sig / h))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) * h / sig) ** 2)
    k /= k.sum()
    a = np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode="edge"), k, mode="valid"), 0, a)
    return np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode="edge"), k, mode="valid"), 1, a)


# Zona: delante del pecho.
front = smoothstep(0.15, 0.45, -nrm[:, 1])
zone = (np.abs(co[:, 0]) < P["xr"] + 0.04) & (co[:, 2] > CZ - P["zr0"] - 0.05) & (co[:, 2] < CZ + P["zr1"] + 0.05) & (front > 0)
# Grilla de profundidad (frente = y mínimo).
h = 0.004
xs = np.arange(-P["xr"] - 0.06, P["xr"] + 0.06 + h, h)
zs = np.arange(CZ - P["zr0"] - 0.08, CZ + P["zr1"] + 0.08 + h, h)
G = np.full((len(zs), len(xs)), np.nan)
ix = np.clip(np.round((co[:, 0] - xs[0]) / h).astype(int), 0, len(xs) - 1)
iz = np.clip(np.round((co[:, 2] - zs[0]) / h).astype(int), 0, len(zs) - 1)
idx = np.where(zone & (front > 0.5))[0]
for i in idx:
    g = G[iz[i], ix[i]]
    if np.isnan(g) or co[i, 1] < g:
        G[iz[i], ix[i]] = co[i, 1]
# Relleno de huecos (vecinos) y desenfoque normalizado.
mask = ~np.isnan(G)
Gf = np.where(mask, G, 0.0)
num = gblur(Gf, P["sig_base"], h)
den = gblur(mask.astype(float), P["sig_base"], h)
base = num / np.maximum(den, 1e-6)
# Senos analíticos.
X, Z = np.meshgrid(xs, zs)
bust = np.zeros_like(X)
for sx in (-1, 1):
    u = (X - sx * P["sep"]) / P["ax"]
    zv = Z - CZ
    R = P["dn"] + (P["up"] - P["dn"]) * smoothstep(-0.02, 0.03, zv)
    r2 = u ** 2 + (zv / R) ** 2
    a = P["pinf"] + (P["psup"] - P["pinf"]) * smoothstep(-0.03, 0.05, zv)
    hs = np.clip(1 - r2, 0, 1) ** a
    bust = np.maximum(bust, hs)
bust = gblur(bust, P["sig_busto"], h) * P["pro"]
target = base - bust


def sample(A, x, z):
    fx = (x - xs[0]) / h
    fz = (z - zs[0]) / h
    x0 = np.clip(np.floor(fx).astype(int), 0, len(xs) - 2)
    z0 = np.clip(np.floor(fz).astype(int), 0, len(zs) - 2)
    tx = np.clip(fx - x0, 0, 1)
    tz = np.clip(fz - z0, 0, 1)
    return (A[z0, x0] * (1 - tx) * (1 - tz) + A[z0, x0 + 1] * tx * (1 - tz)
            + A[z0 + 1, x0] * (1 - tx) * tz + A[z0 + 1, x0 + 1] * tx * tz)


# Peso: zona central plena, bordes suaves (en x, z y por orientación de la piel).
w = (1 - smoothstep(P["xr"] - 0.04, P["xr"], np.abs(co[:, 0])))
w *= smoothstep(CZ - P["zr0"], CZ - P["zr0"] + 0.05, co[:, 2]) * (1 - smoothstep(CZ + P["zr1"] - 0.05, CZ + P["zr1"], co[:, 2]))
w *= front * zone
# Solo alrededor de los senos (elipse un poco más grande): la axila y el costado no se tocan.
ell = np.zeros(n)
for sx in (-1, 1):
    zv_ = co[:, 2] - CZ
    rr = np.sqrt(((co[:, 0] - sx * P["sep"]) / (P["ax"] + 0.035)) ** 2 + (zv_ / np.where(zv_ > 0, P["up"] + 0.03, P["dn"] + 0.04)) ** 2)
    ell = np.maximum(ell, 1 - smoothstep(0.75, 1.0, rr))
w *= ell
ty = sample(target, co[:, 0], co[:, 2])
# Vecindad de la malla (para alisar el campo de desplazamiento).
ed = np.empty(len(me.edges) * 2, dtype=np.int64)
me.edges.foreach_get("vertices", ed)
ed = ed.reshape(-1, 2)
deg = np.bincount(ed.ravel(), minlength=n).astype(float)
deg[deg == 0] = 1


def lap(f):
    s_ = np.zeros_like(f)
    np.add.at(s_, ed[:, 0], f[ed[:, 1]])
    np.add.at(s_, ed[:, 1], f[ed[:, 0]])
    return s_ / deg[:, None]


# El cambio de profundidad (en y) se calcula, y el CAMPO se alisa sobre la malla antes de
# aplicarlo: se apaga de a poco hacia el costado y la axila (sin tajos) y la punta queda lisa.
dy = np.where(w > 0, (ty - co[:, 1]) * w, 0)[:, None]
peak = np.abs(dy).max()
for _ in range(int(P["campo"])):
    dy = dy + 0.5 * (lap(dy) - dy)
dy *= peak / max(np.abs(dy).max(), 1e-9)
dy = dy[:, 0]
co[:, 1] += dy
print(f"[lliw] busto3: {int((w > 0.5).sum())} vértices, cambio máx {np.abs(dy).max() * 1000:.1f} mm")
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
