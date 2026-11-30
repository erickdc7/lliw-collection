"""
Prototipo: ropa con simulación de tela real sobre el maniquí.

Cada prenda se corta de una copia de la superficie del maniquí (así torso y mangas son UNA pieza
con su sisa natural), se le da holgura, se alisa como tela tensa (puentea los huecos: bajo el
busto, la columna) sin quedar nunca dentro del cuerpo, y luego la física de tela de Blender la
deja caer con gravedad, chocando con el cuerpo y con las capas de abajo:
pantalón → blusa → saco. Cada capa simulada se guarda (out/sim-*.obj) para no repetirla.

Uso (desde la raíz del repo; antes: node recursos/blender/export-mannequin.mjs reloj):
  blender --background --factory-startup --python recursos/blender/prototipo.py -- reloj [rehacer] [render] [hasta]
    rehacer: capas a volver a simular: "pantalon", "blusa,saco", "todas" (por defecto, las que
             no tienen resultado guardado).
    render:  "rapido" (Workbench) o "final" (EEVEE).
    hasta:   última capa a incluir (por defecto "saco").
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SHAPE = ARGS[0] if len(ARGS) > 0 else "reloj"
REDO = set((ARGS[1] if len(ARGS) > 1 else "").split(",")) - {""}
RENDER = ARGS[2] if len(ARGS) > 2 else "rapido"
UPTO = ARGS[3] if len(ARGS) > 3 else "saco"
FRAMES = int(os.environ.get("LLIW_FRAMES", "40"))
REN = os.path.join(OUT, "renders")
os.makedirs(REN, exist_ok=True)


def log(*a):
    print("[lliw]", *a, flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start = 1
scene.frame_end = FRAMES
scene.render.fps = 24


def import_obj(path):
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=path, forward_axis="NEGATIVE_Z", up_axis="Y")
    objs = [o for o in bpy.data.objects if o not in before]
    # El giro Y-arriba → Z-arriba queda en la transformación: se aplica a los vértices.
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return objs


def export_obj(obj, path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.wm.obj_export(
        filepath=path, export_selected_objects=True, forward_axis="NEGATIVE_Z", up_axis="Y",
        export_materials=False, export_uv=False, apply_modifiers=False,
    )


def smooth_shading(o):
    for p in o.data.polygons:
        p.use_smooth = True


# ---------- Maniquí ----------
body = import_obj(os.path.join(OUT, f"maniqui-{SHAPE}.obj"))[0]
body.name = "Maniqui"
smooth_shading(body)
PARTS = json.load(open(os.path.join(OUT, f"maniqui-{SHAPE}.parts.json")))
assert len(PARTS) == len(body.data.vertices), "el OBJ cambió el orden de los vértices"
H = max(v.co.z for v in body.data.vertices)
# Alturas del maniquí (fracción de la estatura; mismas que la web).
F = dict(ankle=0.1, knee=0.295, crotch=0.53, hip=0.55, waist=0.67, bust=0.745, shoulder=0.8, neck=0.855, wrist=0.53)
Z = {k: v * H for k, v in F.items()}
log("maniquí", len(body.data.vertices), "vértices, alto", round(H, 3))


def collider(obj, thick=0.004):
    obj.modifiers.new("Collision", "COLLISION")
    obj.collision.thickness_outer = thick
    obj.collision.thickness_inner = 0.002
    obj.collision.cloth_friction = 10.0
    obj.collision.damping = 0.7


collider(body, 0.002)


def bvh_of(objs):
    verts, polys = [], []
    for o in objs:
        off = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        polys += [[off + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, polys)


def push_out(bm, tree, margin):
    """Ningún punto de la tela queda a menos de `margin` de las capas de abajo."""
    n = 0
    for v in bm.verts:
        loc, nor, _, _ = tree.find_nearest(v.co)
        if loc is not None and (v.co - loc).dot(nor) < margin:
            v.co = loc + nor * margin
            n += 1
    return n


# ---------- Corte de prendas desde el cuerpo ----------
def cut_from_body(keep, name):
    """Copia de las caras del maniquí cuyos vértices cumplen keep(parte, punto)."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    lay = bm.verts.layers.int.new("part")
    for v in bm.verts:
        v[lay] = PARTS[v.index]
    ok = [keep(PARTS[v.index], v.co) for v in bm.verts]
    dead = [f for f in bm.faces if not all(ok[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    # El maniquí trae costuras internas duplicadas (de la conversión): se unen, si no la tela
    # tendría cortes invisibles que se abren al simular.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    # Quedarse con la pieza conectada más grande (descarta islas sueltas: dedos, etc.).
    seen, best = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        comp, stack = [], [v]
        seen.add(v)
        while stack:
            a = stack.pop()
            comp.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen:
                    seen.add(b)
                    stack.append(b)
        if len(comp) > len(best):
            best = comp
    keepset = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keepset], context="VERTS")
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    smooth_shading(o)
    return o


def relax_edges(bm, iters=12, axes="z"):
    """Bordes (bastas, puños, abertura) parejos: cada vértice del borde se acerca al promedio de
    sus vecinos del mismo borde. Las bastas además quedan a una misma altura."""
    border = [v for v in bm.verts if v.is_boundary]
    for _ in range(iters):
        new = {}
        for v in border:
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) == 2:
                new[v] = (nb[0].co + nb[1].co) * 0.5
        # Solo en los ejes pedidos: alisar el contorno en planta lo encogería (cuello, puños).
        for v, c in new.items():
            for i, ax in enumerate("xyz"):
                if ax in axes:
                    v.co[i] = v.co[i] * 0.4 + c[i] * 0.6


def tailor(o, trees, ease, iters, extra=None):
    """Holgura + tela tensa, sin pliegues raros.

    Cada punto de la tela solo se mueve sobre la recta normal del cuerpo en ese punto
    (p = base + normal · t). Así:
    - nunca queda dentro del cuerpo (t ≥ holgura) ni de las capas de abajo (t ≥ capa + margen,
      medido con un rayo por esa misma normal);
    - al alisar, en los huecos (bajo el busto, columna) t crece: la tela pasa por encima como
      puente, en lugar de deslizarse por la superficie y doblarse.
    """
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.normal_update()
    base = {v: v.co.copy() for v in bm.verts}
    nor = {v: v.normal.copy() for v in bm.verts}
    tmin = {}
    for v in bm.verts:
        t = ease
        for k, tr in enumerate(trees[1:]):
            # Solo capas pegadas a este punto (≤ 3 cm): un rayo desde el brazo que llega a la
            # cadera no es una capa de abajo.
            hit = tr.ray_cast(base[v] + nor[v] * 0.001, nor[v], 0.03)
            if hit[0] is not None:
                t = max(t, hit[3] + 0.001 + 0.007)
        tmin[v] = t
        v.co = base[v] + nor[v] * t
    # Tope del puente: en la axila (entre brazo y torso) la tela no debe formar una aleta.
    lay = bm.verts.layers.int.get("part")
    def cap(v):
        p = base[v]
        arm = lay is not None and v[lay] in (3, 4)
        side = abs(p.x) > 0.09 and Z["hip"] < p.z < Z["shoulder"] + 0.01  # costado junto al brazo
        return tmin[v] + (0.004 if (arm or side) else 0.03)
    tmax = {v: cap(v) for v in bm.verts}
    for _ in range(iters):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for v in bm.verts:
            t = min(tmax[v], max(tmin[v], (v.co - base[v]).dot(nor[v])))
            v.co = base[v] + nor[v] * t
    if extra:
        extra(bm)
        push_out(bm, trees[0], ease * 0.8)
    relax_edges(bm, 10)
    bm.normal_update()
    bm.to_mesh(o.data)
    bm.free()


def pin(o, weight):
    """Peso de fijación por vértice (0 = libre, 1 = fijo): weight(parte, punto)."""
    vg = o.vertex_groups.new(name="pin")
    parts = o.data.attributes["part"].data
    for v in o.data.vertices:
        w = weight(parts[v.index].value, v.co)
        if w > 0:
            vg.add([v.index], min(1.0, w), "REPLACE")


def top_weight(shoulder_drop, sleeve=0.9):
    """Prendas de arriba: cuelgan de los hombros; las mangas siguen al brazo (si no, la tela
    queda atrapada entre brazo y torso y la simulación explota)."""
    def w(part, p):
        if p.z > Z["shoulder"] - shoulder_drop:
            return 1.0
        if part in (3, 4):
            return sleeve
        # Axila y costados altos: firmes, para que la sisa no se desarme.
        if p.z > Z["bust"] - 0.03 and abs(p.x) > 0.1:
            return 0.6
        return 0.0
    return w


FABRIC = {
    "algodon": dict(mass=0.18, tension=15, bending=0.4),
    "gabardina": dict(mass=0.3, tension=25, bending=1.5),
    "lana": dict(mass=0.4, tension=40, bending=12.0),
}


def simulate(o, fabric, label):
    c = o.modifiers.new("Cloth", "CLOTH")
    s = c.settings
    f = FABRIC[fabric]
    s.quality = 8
    s.mass = f["mass"]
    s.tension_stiffness = s.compression_stiffness = f["tension"]
    s.shear_stiffness = f["tension"] * 0.5
    s.bending_stiffness = f["bending"]
    s.air_damping = 2.0
    s.vertex_group_mass = "pin"
    s.pin_stiffness = 2.0
    cs = c.collision_settings
    cs.collision_quality = 3
    cs.distance_min = 0.002
    c.point_cache.frame_start = 1
    c.point_cache.frame_end = FRAMES
    t = time.time()
    for fr in range(1, FRAMES + 1):
        scene.frame_set(fr)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.modifier_apply(modifier="Cloth")
    o.vertex_groups.clear()
    scene.frame_set(1)
    zs = [v.co.z for v in o.data.vertices]
    log(f"{label}: {len(o.data.vertices)} vért., {FRAMES} cuadros en {time.time() - t:.1f}s, alto {min(zs) / H:.3f}–{max(zs) / H:.3f}")


def straight_legs(bm, r_min):
    """Pantalón recto: bajo la rodilla la pierna no se ciñe al tobillo; cae recta."""
    bins = {}
    for v in bm.verts:
        if v.co.z < Z["crotch"]:
            k = (v.co.x > 0, round(v.co.z / 0.02))
            bins.setdefault(k, []).append(v)
    for (side, _), vs in bins.items():
        cx = sum(v.co.x for v in vs) / len(vs)
        cy = sum(v.co.y for v in vs) / len(vs)
        for v in vs:
            r = r_min(v.co.z)
            d = Vector((v.co.x - cx, v.co.y - cy, 0))
            if 0 < d.length < r:
                d = d.normalized() * r
                v.co.x = cx + d.x
                v.co.y = cy + d.y


def flat_crotch(bm):
    """Entre las piernas la tela no entra: el tiro va como un panel plano delante y detrás."""
    lo, hi = Z["crotch"] - 0.09, Z["crotch"] + 0.05
    rows = {}
    for v in bm.verts:
        if lo < v.co.z < hi:
            rows.setdefault(round(v.co.z / 0.015), []).append(v)
    for vs in rows.values():
        thigh = [v for v in vs if 0.035 < abs(v.co.x) < 0.1]
        if not thigh:
            continue
        yf = min(v.co.y for v in thigh)  # frente (−Y)
        yb = max(v.co.y for v in thigh)  # espalda
        cy = (yf + yb) / 2
        for v in vs:
            w = max(0.0, 1 - abs(v.co.x) / 0.06)  # 1 en el centro, 0 a 6 cm
            if w <= 0:
                continue
            target = yf + 0.012 if v.co.y < cy else yb - 0.012
            if (v.co.y < cy and v.co.y > target) or (v.co.y >= cy and v.co.y < target):
                v.co.y += (target - v.co.y) * w


def front_gap(o, z_btn, z_top, half_top):
    """Abertura delantera del saco (en V desde el botón hasta el cuello)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    dead = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.y < 0 and c.z > z_btn:
            t = min(1, (c.z - z_btn) / (z_top - z_btn))
            if abs(c.x) < half_top * t ** 0.8:
                dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    # Sin aristas ni vértices sueltos (la simulación se vuelve inestable con ellos).
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context="EDGES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.dissolve_degenerate(bm, dist=0.0005, edges=bm.edges)
    relax_edges(bm, 20, "xz")
    bm.to_mesh(o.data)
    bm.free()


GARMENTS = {}


def garment(fn):
    GARMENTS[fn.__name__] = fn
    return fn


@garment
def pantalon(tree):
    top = Z["waist"] + 0.01
    o = cut_from_body(lambda part, p: p.z < top and p.z > Z["ankle"] + 0.005 and part in (0, 1, 2), "pantalon")
    top_leg = Z["crotch"] - 0.06
    def legs(bm):
        # Recto: desde el muslo la pierna cae derecha (no se ciñe a rodilla ni tobillo).
        straight_legs(bm, lambda z: 0.0 if z > top_leg else 0.062 * min(1, (top_leg - z) / 0.1))
        flat_crotch(bm)
    tailor(o, tree, 0.008, 6, legs)
    pin(o, lambda part, p: 1.0 if p.z > top - 0.035 else 0.0)
    return o, "gabardina"


@garment
def blusa(tree):
    hem = Z["hip"] + 0.04
    neck = Z["neck"] - 0.012
    o = cut_from_body(
        lambda part, p: (part == 0 and hem < p.z < neck) or (part in (3, 4) and p.z > Z["wrist"] + 0.03 and p.z < neck),
        "blusa",
    )
    tailor(o, tree, 0.009, 8)
    pin(o, top_weight(0.01))
    return o, "algodon"


@garment
def saco(tree):
    hem = Z["crotch"] + 0.005
    neck = Z["neck"] - 0.02
    o = cut_from_body(
        lambda part, p: (part == 0 and hem < p.z < neck) or (part in (3, 4) and p.z > Z["wrist"] + 0.02 and p.z < neck),
        "saco",
    )
    tailor(o, tree, 0.012, 10)
    front_gap(o, Z["waist"] - 0.01, neck, 0.055)
    base = top_weight(0.015)
    # Delanteros con entretela: firmes junto a la abertura (no se arrugan hacia adentro).
    pin(o, lambda part, p: max(base(part, p), 0.45 if (p.y < 0 and abs(p.x) < 0.11 and p.z > Z["waist"] - 0.03) else 0.0))
    return o, "lana"


# ---------- Capas ----------
below = [body]
done = {}
for name in ("pantalon", "blusa", "saco"):
    cached = os.path.join(OUT, f"sim-{name}-{SHAPE}.obj")
    if not ("todas" in REDO or name in REDO) and os.path.exists(cached):
        o = import_obj(cached)[0]
        o.name = name
        smooth_shading(o)
        log(name, "(guardada)")
    else:
        o, fabric = GARMENTS[name]([bvh_of([b]) for b in below])
        simulate(o, fabric, name)
        export_obj(o, cached)
    if not os.environ.get("LLIW_SOLO_CUERPO"):
        collider(o, 0.002)
    below.append(o)
    done[name] = o
    if name == UPTO:
        break


# ---------- Materiales ----------
def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def material(name, hexcol, rough=0.7, sheen=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*srgb(hexcol), 1)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*srgb(hexcol), 1)
    bsdf.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    return m


COLORS = {"pantalon": "#3a3d44", "blusa": "#f2efe9", "saco": "#7B0D26"}
body.data.materials.append(material("Maniqui", "#cfc8c2", 0.45, 0))
for name, o in done.items():
    if "Collision" in o.modifiers:
        o.modifiers.remove(o.modifiers["Collision"])
    o.data.materials.append(material(name, COLORS[name]))
    sol = o.modifiers.new("Grosor", "SOLIDIFY")
    sol.thickness = 0.002
    sol.offset = 1
    if RENDER == "final":
        sub = o.modifiers.new("Suave", "SUBSURF")
        sub.levels = sub.render_levels = 1

# ---------- Luz, cámara y renders ----------
world = bpy.data.worlds.new("Estudio")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*srgb("#f3e6e8"), 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35


def light(name, loc, energy, size):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = energy
    d.size = size
    ob = bpy.data.objects.new(name, d)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector((0, 0, H * 0.6)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


E = 1.0 if RENDER != "final" else 0.2
light("Clave", (-1.6, -2.4, 2.6), 600 * E, 2.5)
light("Relleno", (2.2, -1.6, 1.4), 250 * E, 3)
light("Contra", (0.5, 2.6, 2.4), 400 * E, 2)

cam = bpy.data.objects.new("Camara", bpy.data.cameras.new("Camara"))
cam.data.lens = 60
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.resolution_x = 700
scene.render.resolution_y = 1050
scene.view_settings.view_transform = "Standard"
if RENDER == "final":
    scene.render.engine = "BLENDER_EEVEE"
else:
    scene.render.engine = "BLENDER_WORKBENCH"
    sh = scene.display.shading
    sh.light = "STUDIO"
    sh.color_type = "MATERIAL"
    sh.show_cavity = True

target = Vector((0, 0, H * 0.53))
for label, ang in (("frente", 0), ("tres-cuartos", 35), ("perfil", 90), ("espalda", 180)):
    a = math.radians(ang)
    cam.location = (math.sin(a) * 4.1, -math.cos(a) * 4.1, H * 0.55)
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(REN, f"{SHAPE}-{label}.png")
    bpy.ops.render.render(write_still=True)
log("renders listos")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"prototipo-{SHAPE}.blend"))
log("listo")
