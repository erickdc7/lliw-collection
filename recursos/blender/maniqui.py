"""
Construye el maniquí final de una silueta a partir del ajuste (out/ajuste-<nombre>.json):
cuerpo MPFB con esos targets y esa pose → se "hornea" (targets + pose aplicados) → acabado de
maniquí (cabeza lisa en forma de huevo, sin rasgos; pecho, ombligo y espalda alisados) → 1,65 m.
Guarda out/maniqui-mpfb-<nombre>.glb/.blend y renders como la hoja de referencia.

Uso: blender --background --factory-startup --python recursos/blender/maniqui.py -- reloj
"""
import json
import math
import os
import sys

import addon_utils
import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
NAME = ARGS[0] if ARGS else "reloj"
FIT = json.load(open(os.path.join(OUT, f"ajuste-{NAME}.json")))
STATURE = 1.65


def log(*a):
    print("[lliw]", *a, flush=True)


addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.blender_org.mpfb.services.targetservice import TargetService  # noqa: E402

TARGETS = os.path.join(os.path.dirname(sys.modules["bl_ext.blender_org.mpfb"].__file__), "data", "targets")
sys.path.insert(0, HERE)
bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)

import controles as C  # noqa: E402

body = HumanService.create_human(macro_detail_dict=FIT["macro"], feet_on_ground=True, scale=0.1)
P = FIT["params"]
C.load_shape_keys(body, TargetService, TARGETS, P)
rig = HumanService.add_builtin_rig(body, "default")
C.apply_pose(rig, P)
C.relax_hands(rig)
bpy.context.view_layer.update()

# ---------- Hornear: malla final con targets y pose aplicados, solo el cuerpo ----------
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
log("depuración: shape keys activas", sum(1 for k in body.data.shape_keys.key_blocks if k.value > 0), "modificadores", [m.type for m in body.modifiers], "vértices eval", len(me.vertices), "malla", len(body.data.vertices), "ancho eval", round(max(v.co.x for v in me.vertices) - min(v.co.x for v in me.vertices), 3))
in_body = set()
gi = body.vertex_groups["body"].index
for v in body.data.vertices:
    if any(g.group == gi and g.weight > 0.5 for g in v.groups):
        in_body.add(v.index)
mann = bpy.data.objects.new("Maniqui", me)
bpy.context.scene.collection.objects.link(mann)
for o in (body, rig):
    bpy.data.objects.remove(o, do_unlink=True)
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in in_body], context="VERTS")
zs = [v.co.z for v in bm.verts]
z0, z1 = min(zs), max(zs)
H = z1 - z0
log("cuerpo horneado:", len(bm.verts), "vértices, alto", round(H, 3))


def frac(v):
    return (v.co.z - z0) / H


# ---------- Cabeza de maniquí: huevo liso ----------
# Base del cráneo: debajo del mentón empieza el cuello.
NECK = 0.865
# Boca y cuencas de los ojos: superficies que miran hacia adentro de la cabeza. Un rayo desde
# cada vértice por su normal que vuelve a chocar con la cabeza = está adentro. Se borran, se
# tapan los agujeros y después todo se proyecta al huevo.
from mathutils.bvhtree import BVHTree  # noqa: E402

bm.normal_update()
hf = [f for f in bm.faces if all(frac(v) > NECK - 0.01 for v in f.verts)]
tree = BVHTree.FromPolygons([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in hf])
inner = []
for v in bm.verts:
    if frac(v) > NECK + 0.01:
        hit = tree.ray_cast(v.co + v.normal * 0.0005, v.normal, 0.25)
        if hit[0] is not None:
            inner.append(v)
log("cabeza: vértices interiores", len(inner))
bmesh.ops.delete(bm, geom=inner, context="VERTS")
for _ in range(3):  # sueltos o colgando
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if len(v.link_faces) < 2 and frac(v) > NECK], context="VERTS")
edges = [e for e in bm.edges if e.is_boundary and all(frac(v) > NECK for v in e.verts)]
res = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
tri = bmesh.ops.triangulate(bm, faces=res["faces"])
# Los parches nuevos son triángulos grandes: se subdividen para que la cabeza quede pareja.
fill_edges = list({e for f in tri["faces"] for e in f.edges})
bmesh.ops.subdivide_edges(bm, edges=fill_edges, cuts=2, use_grid_fill=True)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
bm.verts.ensure_lookup_table()
head = [v for v in bm.verts if frac(v) > NECK - 0.01]
core = [v for v in head if abs(v.co.x) < 0.06]  # sin orejas para medir el cráneo
hz0 = min(v.co.z for v in head)
hz1 = max(v.co.z for v in head)
cz = hz0 + (hz1 - hz0) * 0.55
top = [v for v in head if v.co.z > cz]
cx = 0.0
yf = min(v.co.y for v in top if abs(v.co.x) < 0.03)  # frente
yb = max(v.co.y for v in top if abs(v.co.x) < 0.03)  # nuca
cy = (yf + yb) / 2
ry = (yb - yf) / 2
xs = sorted(abs(v.co.x) for v in top)
rx = xs[int(len(xs) * 0.97)]  # sin orejas
log("cabeza y", round(yf, 3), round(yb, 3))
rz = hz1 - cz
CHIN = 0.872  # el huevo llega hasta el mentón (si no, el cuello queda colgando de una punta)
rz_bot = cz - (z0 + CHIN * H)
log("cabeza", [round(x, 3) for x in (cx, cy, cz, rx, ry, rz, hz0, hz1)], len(head), len(core))


def egg_radius(d):
    """Radio del huevo en la dirección d (unitaria): más angosto hacia el mentón."""
    # Afinado cuadrático hacia el mentón: sin quiebre en el ecuador del huevo.
    taper = 1.0 if d.z >= 0 else 1.0 - 0.18 * d.z * d.z
    q = (d.x / (rx * taper)) ** 2 + (d.y / (ry * taper)) ** 2 + (d.z / (rz if d.z >= 0 else rz_bot)) ** 2
    return 1 / math.sqrt(q)


NECK_SET = set()
EGG = 0.8  # cuánto se acerca el cráneo al huevo (el resto lo da el alisado fuerte)


def project_head():
    for v in bm.verts:
        if v in NECK_SET:
            continue
        t = EGG * min(1.0, max(0.0, (frac(v) - 0.858) / 0.035))  # cráneo y mentón → huevo
        if t <= 0:
            continue
        off = v.co - Vector((cx, cy, cz))
        if off.length < 1e-6:
            continue
        d = off.normalized()
        t = t * t * (3 - 2 * t)
        v.co = v.co.lerp(Vector((cx, cy, cz)) + d * egg_radius(d), t)


project_head()


# ---------- Superficie de maniquí: alisado sin perder volumen ----------
def smooth_region(weight, iters, factor=0.5, taubin=True):
    vs = [v for v in bm.verts if weight(v) > 0]
    w = {v: weight(v) for v in vs}
    for _ in range(iters):
        new = {}
        for v in vs:
            nb = [e.other_vert(v) for e in v.link_edges]
            if not nb:
                continue
            avg = sum((n.co for n in nb), Vector()) / len(nb)
            new[v] = v.co.lerp(avg, factor * w[v])
        # Taubin (lambda/mu): alisa sin encoger.
        for v, c in new.items():
            v.co = c
        if not taubin:
            continue
        new = {}
        for v in vs:
            nb = [e.other_vert(v) for e in v.link_edges]
            avg = sum((n.co for n in nb), Vector()) / len(nb)
            new[v] = v.co.lerp(avg, -(factor + 0.03) * w[v])  # μ un poco mayor que λ: no encoge
        for v, c in new.items():
            v.co = c


def torso_w(v):
    f = frac(v)
    if f < 0.45 or f > 0.9:
        return 0.0
    return 1.0 if abs(v.co.x) < 0.16 else 0.0


def body_w(v):
    """Todo el cuerpo salvo manos y pies (dedos)."""
    f = frac(v)
    if f < 0.07:
        return 0.2
    if abs(v.co.x) > 0.2 and f < 0.58:  # manos
        return 0.15
    return 1.0


smooth_region(body_w, 8)  # superficie pareja de maniquí (sin escalones del remallado)
smooth_region(torso_w, 12)  # pezones, ombligo, costillas

# Busto liso de maniquí: se alisa fuerte alrededor del punto más adelantado de cada pecho.
for sg in (-1, 1):
    cand = [v for v in bm.verts if 0.70 < frac(v) < 0.79 and 0.03 < sg * v.co.x < 0.14]
    apex = min(cand, key=lambda v: v.co.y).co.copy()
    log("pezón", sg, [round(c, 3) for c in apex], "frac", round((apex.z - z0) / H, 3))
    # Domo liso: se ajusta una superficie cuadrática al anillo exterior del pecho (3,5–6,5 cm del
    # centro, sin pezón) y el centro se apoya sobre ella. Solo cambia la profundidad (y): los
    # vértices no se amontonan (eso dejaba una punta pellizcada).
    import numpy as np  # noqa: PLC0415

    front = [v for v in bm.verts if v.co.y < apex.y + 0.05 and abs(v.co.x - apex.x) < 0.07 and abs(v.co.z - apex.z) < 0.07]
    def rxz(v):
        return math.hypot(v.co.x - apex.x, v.co.z - apex.z)
    ring = [v for v in front if 0.035 < rxz(v) < 0.065]
    A = np.array([[1, v.co.x - apex.x, v.co.z - apex.z, (v.co.x - apex.x) ** 2, (v.co.z - apex.z) ** 2, (v.co.x - apex.x) * (v.co.z - apex.z)] for v in ring])
    coef, *_ = np.linalg.lstsq(A, np.array([v.co.y for v in ring]), rcond=None)
    for v in front:
        r = rxz(v)
        if r >= 0.055:
            continue
        dx, dz = v.co.x - apex.x, v.co.z - apex.z
        yf = float(coef @ np.array([1, dx, dz, dx * dx, dz * dz, dx * dz]))
        w = 1.0 if r < 0.035 else 1 - (r - 0.035) / 0.02
        w = w * w * (3 - 2 * w)
        v.co.y = v.co.y + (yf - v.co.y) * w
    smooth_region(lambda v, a=apex: max(0.0, 1 - math.hypot(v.co.x - a.x, v.co.z - a.z) / 0.06) if v.co.y < a.y + 0.05 else 0.0, 6)

# Brazos: el giro del antebrazo deja una línea en el codo; se alisa el brazo entero.
smooth_region(lambda v: 1.0 if abs(v.co.x) > 0.15 and 0.5 < frac(v) < 0.8 else 0.0, 30)

# Ombligo: se rellena (un maniquí no lo tiene). Se ajusta una superficie suave al vientre y
# todo punto hundido respecto de ella sube hasta ella.
import numpy as np  # noqa: E402

belly = [v for v in bm.verts if 0.55 < frac(v) < 0.68 and abs(v.co.x) < 0.07 and v.co.y < -0.02]
cz_b = sum(v.co.z for v in belly) / len(belly)
def basis(v):
    x, z = v.co.x, v.co.z - cz_b
    return [1, x, z, x * x, z * z, x * z, z ** 3, x * x * z]
coef, *_ = np.linalg.lstsq(np.array([basis(v) for v in belly]), np.array([v.co.y for v in belly]), rcond=None)
filled = 0
for v in belly:
    yf = float(coef @ np.array(basis(v)))
    if v.co.y > yf + 0.0008:  # hundido (y mayor = más atrás)
        v.co.y = yf
        filled += 1
log("ombligo: vértices rellenados", filled)
smooth_region(lambda v: 1.0 if 0.56 < frac(v) < 0.67 and abs(v.co.x) < 0.05 and v.co.y < -0.02 else 0.0, 6)

# Hombros de maniquí: la pendiente entre cuello y hombro (trapecio) se rellena hasta una línea
# casi horizontal, como en la referencia.
bm.normal_update()
band = [v for v in bm.verts if 0.82 < frac(v) < 0.84 and abs(v.co.x) < 0.1]
yc = sum(v.co.y for v in band) / len(band)
neck_ring = [v for v in bm.verts if abs(frac(v) - 0.855) < 0.004]
rn = max(abs(v.co.x) for v in neck_ring)
sh_ring = [v for v in bm.verts if 0.79 < frac(v) < 0.81 and abs(v.co.y - yc) < 0.08]
x_a = 0.78 * max(abs(v.co.x) for v in sh_ring)
ztop = {}
for v in bm.verts:
    if 0.75 < frac(v) < 0.9 and abs(v.co.y - yc) < 0.05:
        k = round(abs(v.co.x) / 0.005)
        ztop[k] = max(ztop.get(k, -9), v.co.z)


def z_top(x):
    k = round(x / 0.005)
    for d in (0, 1, -1, 2, -2):
        if k + d in ztop:
            return ztop[k + d]
    return None


z_a = z_top(x_a)
z_n = z_top(rn + 0.02)
log("hombros: cuello", round(rn, 3), "acromion", round(x_a, 3), "caída", round((z_n - z_a) * 100, 1), "cm")
# Se levanta la punta del hombro (y el arranque del brazo) para que la línea cuello-hombro
# caiga solo ~1 cm, como en la referencia. Sube más afuera y nada junto al cuello.
lift = max(0.0, (z_n - z_a) - 0.01)
moved = 0
for v in bm.verts:
    x = abs(v.co.x)
    if not (rn + 0.01 < x and 0.74 < frac(v) < 0.88):
        continue
    t = min(1.0, (x - rn - 0.01) / (x_a - rn - 0.01))
    t = t * t * (3 - 2 * t)
    # Solo la parte alta: se desvanece hacia la axila.
    zt = z_top(min(x, x_a)) or z_a
    fall = max(0.0, 1 - (zt - v.co.z) / 0.09)
    if t > 0 and fall > 0:
        v.co.z += lift * t * fall
        moved += 1
log("hombros: subida", round(lift * 100, 1), "cm,", moved, "vértices")
smooth_region(lambda v: 1.0 if 0.78 < frac(v) < 0.88 and abs(v.co.x) > 0.03 else 0.0, 8)
# Cabeza sin rasgos: alisado fuerte (borra nariz, labios, ojos y orejas; conserva cráneo y
# mandíbula). Peso en rampa para que el cuello no cambie.
smooth_region(lambda v: min(1.0, max(0.0, (frac(v) - 0.855) / 0.02)), 120)
# Restos de labios y orejas: alisado simple (sin Taubin) en la cara y los costados de la cabeza.
smooth_region(lambda v: 1.0 if frac(v) > 0.87 and (v.co.y < cy - 0.03 or abs(v.co.x) > rx * 0.8) else 0.0, 30, 0.5, taubin=False)
smooth_region(lambda v: 1.0 if NECK - 0.02 < frac(v) < NECK + 0.06 else 0.0, 25)  # unión mentón-cuello
# Relajar + volver al huevo, varias veces: los vértices se reparten parejos sobre la cabeza.
for _ in range(4):
    smooth_region(lambda v: 1.0 if frac(v) > NECK - 0.015 else 0.0, 8)
    project_head()
smooth_region(lambda v: 1.0 if 0.83 < frac(v) < 0.9 else 0.0, 20)  # cuello y unión con la cabeza
project_head()



bm.normal_update()
bm.to_mesh(me)
bm.free()
for p in me.polygons:
    p.use_smooth = True

# ---------- Suavidad: una subdivisión (malla de cuadriláteros limpia de MakeHuman) ----------
sub = mann.modifiers.new("Suave", "SUBSURF")
sub.levels = sub.render_levels = 1
bpy.context.view_layer.objects.active = mann
bpy.ops.object.modifier_apply(modifier="Suave")
me = mann.data
for p in me.polygons:
    p.use_smooth = True

# ---------- Escala a 1,65 m, pies en el piso ----------
s = STATURE / H
mann.scale = (s, s, s)
mann.location.z = -z0 * s
bpy.context.view_layer.objects.active = mann
mann.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f"maniqui-mpfb-{NAME}.glb"), use_selection=True, export_apply=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"maniqui-mpfb-{NAME}.blend"))

# ---------- Renders como la hoja de referencia ----------
sc = bpy.context.scene
mat = bpy.data.materials.new("gris")
mat.diffuse_color = (0.78, 0.78, 0.78, 1)
me.materials.append(mat)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = STATURE / 0.88  # misma proporción figura/cuadro que la hoja
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"
sc.display.shading.color_type = "MATERIAL"
sc.render.resolution_x = 560
sc.render.resolution_y = 1000
sc.world = bpy.data.worlds.new("w")
sc.world.color = (1, 1, 1)
sc.view_settings.view_transform = "Standard"
zc = STATURE / 2 - 0.02
for label, ang in (("frente", 0), ("perfil", 90), ("espalda", 180), ("tres-cuartos", 45), ("espalda-tres-cuartos", 135)):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 5, -math.cos(a) * 5, zc)
    cam.rotation_euler = (Vector((0, 0, zc)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, "renders", f"man-{NAME}-{label}.png")
    bpy.ops.render.render(write_still=True)
log("listo", len(me.vertices), "vértices")
