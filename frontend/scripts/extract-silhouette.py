"""
Extrae el perfil de una silueta desde una hoja de referencia (frente | perfil | espalda).

Uso (con el entorno del backend, que tiene Pillow y numpy):
  backend/.venv/Scripts/python frontend/scripts/extract-silhouette.py recursos/originales/siluetas/reloj.webp reloj

Mide, fila por fila:
  - de FRENTE: semiancho del torso (el tramo que contiene el eje; en hombros incluye los brazos,
    como el corte del maniquí), y debajo de la entrepierna el semiancho y el centro de cada pierna;
  - de PERFIL: borde delantero y trasero del cuerpo respecto de un eje (el centro a la altura de
    la cintura).
Las alturas se pasan a las del maniquí 3D con las líneas guía (hombros, busto, cintura, cadera,
entrepierna, rodillas, tobillos), porque la figura de referencia tiene otras proporciones.
Todo se guarda en metros para un cuerpo de 1,65 m en frontend/src/data/silhouettes/<nombre>.json.
"""

import json
import os
import sys

import numpy as np
from PIL import Image

src, name = sys.argv[1], sys.argv[2]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
im = np.asarray(Image.open(src).convert("RGB")).astype(int)
H, W, _ = im.shape
r, g, b = im[..., 0], im[..., 1], im[..., 2]

# Líneas guía azules (filas casi completas).
blue = (b - r) > 25
guide_rows = [y for y in range(H) if blue[y].sum() > W * 0.5]
groups = []
for y in guide_rows:
    if groups and y - groups[-1][-1] <= 2:
        groups[-1].append(y)
    else:
        groups.append([y])
guides = [sum(gr) / len(gr) for gr in groups]
assert len(guides) == 8, f"se esperaban 8 líneas guía, hay {len(guides)}: {guides}"
LBL = ["top", "shoulders", "bust", "waist", "hips", "crotch", "knees", "ankles"]
G = dict(zip(LBL, guides))

# Cuerpo: todo lo que no es fondo blanco. Las filas de las guías se reemplazan por la de arriba.
body = (im.sum(axis=2) < 3 * 236) & ~blue
for gr in groups:
    for y in range(gr[0] - 1, gr[-1] + 2):
        body[y] = body[gr[0] - 2]
body[:, int(W * 0.92):] = False  # etiquetas a la derecha

# Figuras: columnas con cuerpo, separadas por huecos anchos.
cols = body[: int(H * 0.93)].any(axis=0)
runs, x = [], 0
while x < W:
    if cols[x]:
        x0 = x
        while x < W and cols[x]:
            x += 1
        runs.append([x0, x])
    x += 1
merged = []
for r0, r1 in runs:
    if merged and r0 - merged[-1][1] < 25:
        merged[-1][1] = r1
    else:
        merged.append([r0, r1])
figs = sorted(merged, key=lambda q: q[1] - q[0], reverse=True)[:3]
figs.sort()
front, side, back = figs

def rows_of(x0, x1):
    ys = np.where(body[: int(H * 0.93), x0:x1].any(axis=1))[0]  # sin las etiquetas de abajo
    return ys.min(), ys.max()

top_f, sole_f = rows_of(*front)
top_s, sole_s = rows_of(*side)
Hpx = sole_f - top_f
M = 1.65 / Hpx  # metros por píxel

def runs_in_row(y, x0, x1):
    row = body[y, x0:x1]
    out, i = [], 0
    while i < len(row):
        if row[i]:
            j = i
            while j < len(row) and row[j]:
                j += 1
            out.append((x0 + i, x0 + j))
            i = j
        else:
            i += 1
    return [q for q in out if q[1] - q[0] > 2]

axis_f = (front[0] + front[1]) / 2

# Altura de referencia (fracción desde los pies) → altura del maniquí, por tramos entre guías.
ref_frac = lambda y: (sole_f - y) / Hpx
# La guía "Shoulders" marca la parte alta del hombro: en el maniquí está a ~84 %.
MANNEQUIN = {"ankles": 0.1, "knees": 0.295, "crotch": 0.53, "hips": 0.55, "waist": 0.67, "bust": 0.745, "shoulders": 0.84, "top": 1.0}
pairs = sorted([(ref_frac(G[k]), MANNEQUIN[k]) for k in MANNEQUIN] + [(0.0, 0.0)])

def to_mannequin(fr):
    for (a0, b0), (a1, b1) in zip(pairs, pairs[1:]):
        if fr <= a1:
            return b0 + (b1 - b0) * (fr - a0) / (a1 - a0)
    return 1.0

crotch_y = G["crotch"]
waist_y = int(round(G["waist"]))

# Eje del perfil: centro del cuerpo a la altura de la cintura.
wr = runs_in_row(waist_y, *side)
side_axis = (min(q[0] for q in wr) + max(q[1] for q in wr)) / 2

rows = []
for y in range(top_f, sole_f):
    fr = ref_frac(y)
    rec = {"f": round(to_mannequin(fr), 4)}
    fr_runs = runs_in_row(y, *front)
    if y < crotch_y:
        # Tramo que contiene el eje (torso; en hombros con brazos pegados).
        c = [q for q in fr_runs if q[0] <= axis_f <= q[1]]
        if c:
            rec["a"] = round((c[0][1] - c[0][0]) / 2 * M, 4)
    else:
        legs = [q for q in fr_runs if abs((q[0] + q[1]) / 2 - axis_f) < (front[1] - front[0]) * 0.3]
        if len(legs) >= 2:
            l, rgt = legs[0], legs[-1]
            rec["legA"] = round(((l[1] - l[0]) + (rgt[1] - rgt[0])) / 4 * M, 4)
            rec["legX"] = round((((rgt[0] + rgt[1]) / 2) - ((l[0] + l[1]) / 2)) / 2 * M, 4)
    # Perfil: el tramo más ancho cerca del eje (el brazo queda adentro o pegado).
    s_runs = runs_in_row(top_s + (y - top_f), *side) if 0 <= top_s + (y - top_f) < H else []
    if s_runs:
        q = max(s_runs, key=lambda q: q[1] - q[0])
        # De perfil la figura mira a la izquierda: frente = borde izquierdo.
        rec["front"] = round((side_axis - q[0]) * M, 4)
        rec["back"] = round((q[1] - side_axis) * M, 4)
    rows.append(rec)

out = {
    "name": name,
    "source": os.path.basename(src),
    "guides": {k: round(to_mannequin(ref_frac(v)), 4) for k, v in G.items()},
    "rows": sorted(rows, key=lambda r: r["f"]),
}
dst = os.path.join(root, "src", "data", "silhouettes", f"{name}.json")
os.makedirs(os.path.dirname(dst), exist_ok=True)
json.dump(out, open(dst, "w", encoding="utf-8"))
print("figuras (x):", figs, "| alto px:", Hpx, "| guías:", {k: round(v) for k, v in G.items()})
for k in ["bust", "waist", "hips"]:
    y = int(round(G[k])) + 3
    rr = next((r for r in rows if r.get("a") and abs(r["f"] - to_mannequin(ref_frac(y))) < 0.004), None)
    print(k, rr)
print("guardado:", dst, len(rows), "filas")
