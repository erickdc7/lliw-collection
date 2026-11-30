"""
Envuelve la malla limpia de MakeHuman (MPFB) sobre un maniquí ya modelado (Hunyuan + ajustes).

Resultado: el maniquí con la forma del modelo destino pero con la malla de MakeHuman, que es la
MISMA para todas las siluetas (mismos vértices en el mismo orden). Eso permite:
- pasar una prenda de una silueta a otra (y mezclar siluetas para las medidas de la clienta);
- superficies limpias (sin rasgados de cortes ni anillos de remallado).

Cómo: MakeHuman se arma con la forma y pose del ajuste de la silueta (ajustar_silueta.py), con
las mismas manos relajadas, se escala a 1,65 m y se acerca al destino en varias vueltas: cada
vértice va hacia el punto más cercano del destino (con normales compatibles) y el desplazamiento
se alisa sobre la malla (así no se pliega ni se cruza). En zonas donde el destino tiene defectos
(axilas cortadas, tobillos) el desplazamiento se alisa mucho más: la malla sigue la forma general
pero conserva la anatomía limpia de MakeHuman.

Uso: blender --background --factory-startup --python recursos/blender/envolver.py -- <destino.obj> reloj <salida>
"""
import json
import math
import os
import sys

import addon_utils
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :]
TARGET, NAME, TAG = ARGS[0], ARGS[1], ARGS[2]
HANDS_XF = ARGS[3] if len(ARGS) > 3 else None  # <destino>-manos.json de refinar_hy.py
STATURE = 1.65
sys.path.insert(0, HERE)


def log(*a):
    print("[lliw]", *a, flush=True)


addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.blender_org.mpfb.services.targetservice import TargetService  # noqa: E402

import controles as C  # noqa: E402

TARGETS = os.path.join(os.path.dirname(sys.modules["bl_ext.blender_org.mpfb"].__file__), "data", "targets")
bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
FIT = json.load(open(os.path.join(OUT, f"ajuste-{NAME}.json")))
P = FIT["params"]
# Depuración / variantes: LLIW_MACRO="cupsize=0.8,firmness=0.6" y LLIW_SHAPE="busto=0.5".
MACRO = dict(FIT["macro"])
for kv in filter(None, os.environ.get("LLIW_MACRO", "").split(",")):
    k_, v_ = kv.split("=")
    MACRO[k_] = float(v_)
for kv in filter(None, os.environ.get("LLIW_SHAPE", "").split(",")):
    k_, v_ = kv.split("=")
    P[k_] = float(v_)
body = HumanService.create_human(macro_detail_dict=MACRO, feet_on_ground=True, scale=0.1)
C.load_shape_keys(body, TargetService, TARGETS, P)
rig = HumanService.add_builtin_rig(body, "default")
C.apply_pose(rig, P)
C.relax_hands(rig)
pb = rig.pose.bones
for side, sg in (("R", 1), ("L", -1)):
    t1 = pb[f"finger1-1.{side}"]
    t1.rotation_mode = "XYZ"
    t1.rotation_euler = (math.radians(15), math.radians(-25 * sg), 0)
bpy.context.view_layer.update()
# Muñecas rectas (la mano sigue al antebrazo), igual que la mano injertada.
M = rig.matrix_world
for side in ("R", "L"):
    for _ in range(3):
        elbow = M @ pb[f"lowerarm01.{side}"].head
        wrist = M @ pb[f"wrist.{side}"].head
        axis = (wrist - elbow).normalized()
        knuckle = M @ pb[f"finger3-1.{side}"].head
        q = (knuckle - wrist).normalized().rotation_difference(axis)
        wb = pb[f"wrist.{side}"]
        Mw = wb.matrix.copy()
        h = Mw.translation.copy()
        wb.matrix = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ Mw
        bpy.context.view_layer.update()

# Antebrazo girado para que la palma mire al muslo (como la mano injertada): sin este giro la
# muñeca quedaría retorcida media vuelta entre el antebrazo y la mano.
for side in ("R", "L"):
    for _ in range(2):
        elbow = M @ pb[f"lowerarm01.{side}"].head
        wrist = M @ pb[f"wrist.{side}"].head
        axis = (wrist - elbow).normalized()
        fw = (M @ pb[f"finger2-1.{side}"].head) - (M @ pb[f"finger5-1.{side}"].head)
        fw = (fw - axis * fw.dot(axis)).normalized()
        want = Vector((0, -1, 0))
        want = (want - axis * want.dot(axis)).normalized()
        ang = math.atan2(axis.dot(fw.cross(want)), fw.dot(want))
        for bone, part in (("lowerarm01", 0.5), ("lowerarm02", 0.5)):
            pbn = pb[f"{bone}.{side}"]
            Mb = pbn.matrix.copy()
            h = Mb.translation.copy()
            pbn.matrix = Matrix.Translation(h) @ Matrix.Rotation(ang * part, 4, axis) @ Matrix.Translation(-h) @ Mb
            bpy.context.view_layer.update()
    log(f"antebrazo {side}: giro corregido {math.degrees(ang):.0f}° (última vuelta)")

HAND_FRAMES = {}
for side in ("R", "L"):
    elbow = M @ pb[f"lowerarm01.{side}"].head
    wrist = M @ pb[f"wrist.{side}"].head
    axis = (wrist - elbow).normalized()
    fw = (M @ pb[f"finger2-1.{side}"].head) - (M @ pb[f"finger5-1.{side}"].head)
    fw = (fw - axis * fw.dot(axis)).normalized()
    HAND_FRAMES[side] = (np.array(wrist), axis, fw)


def is_hand(name):
    return name.startswith(("wrist", "finger", "metacarpal"))


def is_foot(name):
    return name.startswith(("foot", "toe"))


dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
# Pesos de huesos -> partes (mano / pie), por vértice del cuerpo original.
gnames = {g.index: g.name for g in body.vertex_groups}
part_of = {}
for v in body.data.vertices:
    hw_ = sum(g.weight for g in v.groups if is_hand(gnames[g.group]))
    fw_ = sum(g.weight for g in v.groups if is_foot(gnames[g.group]))
    aw_ = sum(g.weight for g in v.groups if gnames[g.group].startswith(("upperarm", "lowerarm")))
    part_of[v.index] = 1 if hw_ > 0.5 else (2 if fw_ > 0.5 else (3 if aw_ > 0.5 else 0))  # 3 = brazo
gi = body.vertex_groups["body"].index
in_body = {v.index for v in body.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)}
src = bpy.data.objects.new("Maniqui", me)
bpy.context.scene.collection.objects.link(src)
for o in (body, rig):
    bpy.data.objects.remove(o, do_unlink=True)
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
lay = bm.verts.layers.int.new("parte")
for v in bm.verts:
    v[lay] = part_of.get(v.index, 0)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in in_body], context="VERTS")
# Ojos abiertos de MakeHuman: se tapan (mismo resultado para todas las siluetas).
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
bm.to_mesh(me)
bm.free()
# Una subdivisión (determinista: misma malla para todas las siluetas) para captar detalle.
sub = src.modifiers.new("Sub", "SUBSURF")
sub.levels = 1
bpy.context.view_layer.objects.active = src
bpy.ops.object.modifier_apply(modifier="Sub")
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
raw = co.copy()  # coordenadas de MakeHuman sin escalar (las del injerto de manos)
PART = np.array([d.value for d in me.attributes["parte"].data])
z0, z1 = co[:, 2].min(), co[:, 2].max()
SCALE = STATURE / (z1 - z0)
co = (co - [0, 0, z0]) * SCALE
log("MakeHuman:", len(co), "vértices")

# ---------- Destino ----------
before = set(bpy.data.objects)
bpy.ops.wm.obj_import(filepath=TARGET)
tgt = next(o for o in bpy.data.objects if o not in before)
bpy.context.view_layer.objects.active = tgt
tgt.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
tco = np.empty(len(tgt.data.vertices) * 3)
tgt.data.vertices.foreach_get("co", tco)
tco = tco.reshape(-1, 3)
tri = [list(p.vertices) for p in tgt.data.polygons]
# Costuras de los injertos en el destino (tobillo y muñeca): se alisan antes de copiarlo.
ted = np.empty(len(tgt.data.edges) * 2, dtype=np.int64)
tgt.data.edges.foreach_get("vertices", ted)
ted = ted.reshape(-1, 2)
tdeg = np.bincount(ted.ravel(), minlength=len(tco)).astype(float)
tdeg[tdeg == 0] = 1


def tlap(f):
    s_ = np.zeros_like(f)
    np.add.at(s_, ted[:, 0], f[ted[:, 1]])
    np.add.at(s_, ted[:, 1], f[ted[:, 0]])
    return s_ / tdeg[:, None]


tz = tco[:, 2]
tw = np.clip((tz - 0.04) / 0.03, 0, 1) * np.clip((0.2 - tz) / 0.04, 0, 1)
if HANDS_XF:
    for label, x_ in json.load(open(HANDS_XF)).items():
        dist_ = np.linalg.norm(tco - np.array(x_["wc"]), axis=1)
        tw = np.maximum(tw, np.clip((0.06 - dist_) / 0.03, 0, 1))
for _ in range(60):
    tco = tco + 0.5 * tw[:, None] * (tlap(tco) - tco)
for _ in range(30):
    for f_ in (0.5, -0.52):
        tco = tco + f_ * tw[:, None] * (tlap(tco) - tco)
tree = BVHTree.FromPolygons([Vector(v) for v in tco], tri)
bpy.data.objects.remove(tgt, do_unlink=True)
# Mismo centro horizontal (pies en el piso los dos).
SHIFT = np.array([-(co[:, 0].max() + co[:, 0].min()) / 2, ((tco[:, 1].max() + tco[:, 1].min()) / 2) - ((co[:, 1].max() + co[:, 1].min()) / 2), 0])
co += SHIFT
n = len(co)
lock = np.zeros(n, bool)
lockpos = co.copy()
# Pares izquierda/derecha (la malla de MakeHuman es simétrica): para simetrizar al final.
# Se calculan ANTES de mover las manos (la pose de MakeHuman todavía es simétrica).
from mathutils.kdtree import KDTree  # noqa: E402

_kd = KDTree(n)
for i_, p_ in enumerate(co):
    _kd.insert(p_, i_)
_kd.balance()
MIRROR = np.array([_kd.find(p_ * [-1, 1, 1])[1] for p_ in co])
_md = np.linalg.norm(co[MIRROR] * [-1, 1, 1] - co, axis=1)
log(f"pares espejo: desvío máx {_md.max() * 1000:.1f} mm, recíprocos {(MIRROR[MIRROR] == np.arange(n)).mean() * 100:.1f}%")
np.save(os.path.join(OUT, f"{TAG}-espejo.npy"), MIRROR)
np.save(os.path.join(OUT, f"{TAG}-parte.npy"), PART)  # 1 = mano, 2 = pie

# ---------- Manos: misma transformación que el injerto (caen sobre la mano del destino) ----------
if HANDS_XF:
    XF = json.load(open(HANDS_XF))
    for side, label in (("R", "der"), ("L", "izq")):
        if label not in XF:
            continue
        x = XF[label]
        hw, axis, fw = HAND_FRAMES[side]
        w_ = -Vector(axis)
        v_ = -(Vector(fw) - w_ * Vector(fw).dot(w_)).normalized()
        u_ = v_.cross(w_) * (-1 if side == "L" else 1)
        Fh = np.array([u_, v_, w_])
        sel = PART == 1
        sel &= (raw[:, 0] < 0) if side == "R" else (raw[:, 0] > 0)
        sel &= np.linalg.norm(raw - hw, axis=1) < 0.25  # solo cerca de la muñeca (etiquetas sueltas fuera)
        hl = (raw[sel] - hw) @ Fh.T
        q = hl * x["sc"]
        c_, s_ = math.cos(math.radians(x["th"])), math.sin(math.radians(x["th"]))
        q = np.stack([q[:, 0] * c_ - q[:, 1] * s_, q[:, 0] * s_ + q[:, 1] * c_, q[:, 2]], axis=1)
        q -= np.array(x["off"])
        NB = x["nb"]
        ratio = np.array(x["ratio"])
        ang = np.arctan2(q[:, 1] - x["cy"], q[:, 0] - x["cx"])
        b = ((ang + np.pi) / (2 * np.pi) * NB).astype(int) % NB
        t = np.clip((q[:, 2] - (x["cutw"] - 0.04)) / 0.04, 0, 1)
        t = t * t * (3 - 2 * t)
        k = 1 + (ratio[b] - 1) * t
        q[:, 0] = x["cx"] + (q[:, 0] - x["cx"]) * k
        q[:, 1] = x["cy"] + (q[:, 1] - x["cy"]) * k
        world = q @ np.array(x["Fb"]) + np.array(x["wc"])
        idx = np.where(sel)[0]
        below = hl[:, 2] < -0.05  # palma y dedos fijos; la muñeca la acomoda el envolvido
        # Giro rígido que lleva la mano de MakeHuman a la mano injertada (Kabsch), aplicado de a
        # poco desde el codo hasta la muñeca: el antebrazo acompaña y la muñeca no se retuerce.
        P_ = co[idx[below]]
        Q_ = world[below]
        mp, mq = P_.mean(0), Q_.mean(0)
        U, _, Vt = np.linalg.svd((Q_ - mq).T @ (P_ - mp))
        dfix = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))])
        Rk = U @ dfix @ Vt
        from mathutils import Matrix as _M, Quaternion  # noqa: PLC0415

        qk = _M(Rk.tolist()).to_quaternion()
        # Posiciones en la escala del envolvido (co) del codo y la muñeca.
        sideX = (co[:, 0] < 0) if side == "R" else (co[:, 0] > 0)
        wr_c = (np.array(hw) - [0, 0, z0]) * SCALE + SHIFT
        el_c = wr_c - np.array(axis) * 0.24
        ax_c = (wr_c - el_c) / np.linalg.norm(wr_c - el_c)
        tpos = (co - el_c) @ ax_c / np.linalg.norm(wr_c - el_c)
        radial = np.linalg.norm((co - el_c) - np.outer((co - el_c) @ ax_c, ax_c), axis=1)
        arm = sideX & (tpos > -0.05) & (radial < 0.09) & (co[:, 2] > 0.55)
        wgt = np.clip(tpos, 0, 1)
        for i_ in np.where(arm)[0]:
            qi = Quaternion().slerp(qk, float(wgt[i_]))
            Ri = np.array(qi.to_matrix())
            co[i_] = Ri @ (co[i_] - mp) + mp + (mq - mp) * wgt[i_]
        lockpos[idx[below]] = world[below]
        lock[idx[below]] = True
        log(f"mano {label}: giro rígido {math.degrees(qk.angle):.0f}°")
        log(f"mano {label}: {below.sum()} vértices fijados")

from mathutils.kdtree import KDTree  # noqa: E402

# ---------- Pierna baja y pie: anatomía de MakeHuman, solo con el ancho del destino ----------
# De la rodilla para abajo no se copia la superficie del destino (tiene bultos y la costura del
# injerto del pie): se usa la pierna de MakeHuman tal cual, ajustando por altura solo su ancho,
# su profundidad y su centro al contorno del destino (perfiles muy alisados -> pierna recta).
# El pie se encaja por caja; entre pie y pierna se mezclan las dos transformaciones (sin costura).
LEG_TOP, LEG_LOCK, ANK = 0.58, 0.32, 0.22


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)




def gsmooth(a_, sig):
    r_ = int(sig * 3)
    k_ = np.exp(-0.5 * (np.arange(-r_, r_ + 1) / sig) ** 2)
    k_ /= k_.sum()
    pad = np.pad(a_, ((r_, r_), (0, 0)), mode="edge")
    return np.stack([np.convolve(pad[:, j], k_, mode="valid") for j in range(a_.shape[1])], axis=1)


co0 = co.copy()
if os.environ.get("LLIW_MH0"):  # depuración: MakeHuman tal cual, sin envolver
    me.vertices.foreach_set("co", co0.ravel())
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, os.environ["LLIW_MH0"] if os.environ["LLIW_MH0"].endswith(".blend") else "mh0.blend"))
    sys.exit(0)
legfit = np.zeros((n, 3))
legw = np.zeros(n)
for side in (-1, 1):
    sel = (PART == 2) & (co0[:, 0] * side > 0) & (co0[:, 2] < 0.16)
    S = co0[sel]
    FOOT_TOP = 0.075
    sf = S[S[:, 2] < FOOT_TOP]
    tf = tco[(tco[:, 2] < FOOT_TOP) & (tco[:, 0] * side > 0)]
    k = (tf.max(0) - tf.min(0)) / np.maximum(sf.max(0) - sf.min(0), 1e-6)
    bvec = tf.min(0) - sf.min(0) * k
    log(f"pie {side}: escala {np.round(k, 3)}")
    # Perfiles por altura (centro y ancho en x e y) de MakeHuman y del destino.
    zs = np.arange(0.09, LEG_TOP + 0.06, 0.01)
    ms, ts = [], []
    mleg = co0[co0[:, 0] * side > 0]
    tleg = tco[tco[:, 0] * side > 0]
    for zc in zs:
        M_ = mleg[np.abs(mleg[:, 2] - zc) < 0.008][:, :2]
        T_ = tleg[np.abs(tleg[:, 2] - zc) < 0.008][:, :2]
        ml, mh = np.percentile(M_, 1, axis=0), np.percentile(M_, 99, axis=0)
        tl, th = np.percentile(T_, 1, axis=0), np.percentile(T_, 99, axis=0)
        ms.append(np.r_[(ml + mh) / 2, mh - ml])
        ts.append(np.r_[(tl + th) / 2, th - tl])
    ms, ts = gsmooth(np.array(ms), 3.0), gsmooth(np.array(ts), 3.0)
    sxy = ts[:, 2:] / ms[:, 2:]
    bxy = ts[:, :2] - sxy * ms[:, :2]
    # Bajo el tobillo no se copian los anchos del destino (ahí está la costura del pie): se
    # mantiene la transformación de la pierna a la altura ANK, y el pie solo se escala alrededor
    # del centro del tobillo (sin desplazarse respecto de la pierna: sin quiebre).
    j = np.searchsorted(zs, ANK)
    sxy[:j] = sxy[j]
    bxy[:j] = bxy[j]
    ac = np.r_[ms[j, :2], 0.0]  # centro del tobillo de MakeHuman
    sa = np.r_[sxy[j], 1.0]
    ba = np.r_[bxy[j], 0.0]
    kf = sa.copy()  # el pie con la misma escala que el tobillo (un solo campo, sin pliegue)
    bvec = sa * ac + ba - kf * ac  # pie: misma imagen del centro del tobillo
    k = kf
    for zc_, a_, b_ in zip(zs[::3], ms[::3], ts[::3]):
        log(f"  z {zc_:.2f}: MH {np.round(a_ * 100, 1)}  destino {np.round(b_ * 100, 1)}")
    vsel = (co0[:, 0] * side > 0) & (co0[:, 2] < LEG_TOP)  # (hay vértices del tobillo mal etiquetados como mano)
    P_ = co0[vsel]
    zz = P_[:, 2]
    sv = np.stack([np.interp(zz, zs, sxy[:, 0]), np.interp(zz, zs, sxy[:, 1]), np.ones_like(zz)], 1)
    bv = np.stack([np.interp(zz, zs, bxy[:, 0]), np.interp(zz, zs, bxy[:, 1]), np.zeros_like(zz)], 1)
    wf = smoothstep(ANK, 0.09, zz)[:, None]  # 1 en el pie, 0 en la pantorrilla
    sv = wf * k + (1 - wf) * sv
    bv = wf * bvec + (1 - wf) * bv
    fitted = sv * P_ + bv
    idx = np.where(vsel)[0]
    fade = smoothstep(LEG_TOP, LEG_LOCK, zz)[:, None]  # sobre la rodilla vuelve el envolvido
    co[idx] = co[idx] * (1 - fade) + fitted * fade
    low = zz < LEG_LOCK
    legfit[idx] = fitted
    legw[idx] = fade[:, 0]
    lockpos[idx[low]] = fitted[low]
    lock[idx[low]] = True
    log(f"pierna {side}: {low.sum()} vértices de MakeHuman fijados (ancho del destino)")

# ---------- Cabeza: proyección radial desde el centro (sin pliegues) ----------
HEAD0 = 0.875
thead = tco[tco[:, 2] / STATURE > 0.9]
hc = np.array([(thead[:, 0].max() + thead[:, 0].min()) / 2, (thead[:, 1].max() + thead[:, 1].min()) / 2, STATURE * 0.94])
hsel = co[:, 2] / STATURE > HEAD0
me.vertices.foreach_set("co", co.ravel())
me.update()
nn0 = np.empty(n * 3)
me.vertices.foreach_get("normal", nn0)
nn0 = nn0.reshape(-1, 3)
hpoly = [list(p.vertices) for p in me.polygons if all(co[i, 2] / STATURE > HEAD0 - 0.01 for i in p.vertices)]
htree = BVHTree.FromPolygons([Vector(v) for v in co], hpoly)
inner = np.zeros(n, bool)
for i in np.where(hsel)[0]:
    h_ = htree.ray_cast(Vector(co[i]) + Vector(nn0[i]) * 0.0005, Vector(nn0[i]), 0.2)
    inner[i] = h_[0] is not None
outer = hsel & ~inner
for i in np.where(outer)[0]:
    d = Vector(co[i] - hc).normalized()
    h_ = tree.ray_cast(Vector(hc), d, 0.5)
    if h_[0] is not None:
        lockpos[i] = h_[0][:]
        lock[i] = True
# Interiores (boca, cuencas): cada hueco se cierra como una tapa al ras: todos sus vértices van
# al centro de su borde, apoyado en la superficie del destino (no queda línea ni ranura).
inner_idx = np.where(hsel & inner)[0]
inner_set = set(inner_idx.tolist())
nbrs = {}
for a_, b_ in zip(*np.array([[e.vertices[0], e.vertices[1]] for e in me.edges]).T):
    nbrs.setdefault(int(a_), []).append(int(b_))
    nbrs.setdefault(int(b_), []).append(int(a_))
seen = set()
for i in inner_idx:
    if i in seen:
        continue
    comp, stack = [], [int(i)]
    seen.add(int(i))
    while stack:
        a_ = stack.pop()
        comp.append(a_)
        for b_ in nbrs.get(a_, []):
            if b_ in inner_set and b_ not in seen:
                seen.add(b_)
                stack.append(b_)
    rim = {b_ for a_ in comp for b_ in nbrs.get(a_, []) if b_ not in inner_set and lock[b_]}
    if rim:
        c_ = np.mean([lockpos[b_] for b_ in rim], axis=0)
        loc, *_ = tree.find_nearest(Vector(c_))
        if loc is not None:
            c_ = np.array(loc[:])
    else:
        c_ = co[comp].mean(0)
    lockpos[comp] = c_
    lock[comp] = True
log(f"cabeza: {outer.sum()} exteriores, {(hsel & inner).sum()} interiores")
co[lock] = lockpos[lock]

ed = np.empty(len(me.edges) * 2, dtype=np.int64)
me.edges.foreach_get("vertices", ed)
ed = ed.reshape(-1, 2)
deg = np.bincount(ed.ravel(), minlength=n).astype(float)
deg[deg == 0] = 1


def lap(field):
    s = np.zeros_like(field)
    np.add.at(s, ed[:, 0], field[ed[:, 1]])
    np.add.at(s, ed[:, 1], field[ed[:, 0]])
    return s / deg[:, None]


def normals(c):
    me.vertices.foreach_set("co", c.ravel())
    me.update()
    nn = np.empty(n * 3)
    me.vertices.foreach_get("normal", nn)
    return nn.reshape(-1, 3)


# Zonas donde el destino tiene defectos: se respeta más la anatomía de MakeHuman.
def trust_mh(c):
    f = c[:, 2] / STATURE
    ax = np.abs(c[:, 0]) / STATURE
    pit = smoothstep(0.66, 0.69, f) * (1 - smoothstep(0.78, 0.80, f)) * smoothstep(0.05, 0.065, ax) * (1 - smoothstep(0.11, 0.125, ax))
    ankle = (1 - smoothstep(0.30, 0.38, f)) * smoothstep(0.03, 0.05, f)  # pierna baja: anatomía de MakeHuman
    return np.maximum(pit, ankle)


def closest(c, nrm):
    out = c.copy()
    ok = np.ones(n, bool)
    for i in range(n):
        p = Vector(c[i])
        loc, tn, _, d = tree.find_nearest(p)
        if loc is None:
            ok[i] = False
            continue
        if Vector(nrm[i]).dot(tn) < 0.2:
            # Normales opuestas (p. ej., cara interna del muslo hacia la otra pierna): rayo por la normal.
            best = None
            for sgn in (1, -1):
                h = tree.ray_cast(p, Vector(nrm[i]) * sgn, 0.05)
                if h[0] is not None and h[1].dot(Vector(nrm[i])) > 0 and (best is None or h[3] < best[1]):
                    best = (h[0], h[3])
            if best is None:
                ok[i] = False
                continue
            loc = best[0]
        out[i] = loc[:]
    return out, ok


w_mh = trust_mh(co)
for it in range(14):
    nrm = normals(co)
    tgt_p, ok = closest(co, nrm)
    D = np.where(ok[:, None], tgt_p - co, 0)
    # Alisado del desplazamiento: mucho al principio (forma general), poco al final (detalle),
    # y siempre más en las zonas "MakeHuman".
    base_it = max(2, 30 - it * 2)
    for _ in range(base_it):
        D = D * (1 - 0.5) + lap(D) * 0.5
    for _ in range(90):
        L = lap(D)
        D = D + w_mh[:, None] * 0.5 * (L - D)
    step = 0.5 if it < 10 else 0.9
    D[lock] = 0
    co = co + D * step
    co[lock] = lockpos[lock]
    if it % 3 == 2 or it == 13:
        dist = np.linalg.norm(np.where(ok[:, None], tgt_p - co, 0), axis=1)
        log(f"vuelta {it + 1}: distancia media {dist.mean() * 1000:.1f} mm, p95 {np.percentile(dist, 95) * 1000:.1f} mm")

# Rodilla: la pierna de MakeHuman se funde de a poco con lo envolvido (sin escalón).
co = co * (1 - legw[:, None]) + legfit * legw[:, None]

# Relajación final de la malla (reparte los vértices sin cambiar la forma: Taubin leve).
for _ in range(3):
    for f_ in (0.4, -0.42):
        co = co + f_ * (lap(co) - co)
        co[lock & ((PART > 0) | (co[:, 2] < LEG_LOCK))] = lockpos[lock & ((PART > 0) | (co[:, 2] < LEG_LOCK))]  # manos, pies y piernas, exactos
# Empalmes (tobillo y muñeca): franja alrededor del borde de lo fijado, alisada sin encoger.
border = np.zeros(n)
border[lock & (PART == 1)] = 1.0  # muñecas (pie y pierna ya son una sola pieza)
for _ in range(10):  # se propaga unas aristas
    s_ = np.zeros(n)
    np.add.at(s_, ed[:, 0], border[ed[:, 1]])
    np.add.at(s_, ed[:, 1], border[ed[:, 0]])
    border = np.maximum(border, s_ / deg)
band = (border > 0.02) & ~(lock & (PART == 1) & (border >= 0.999))
wb = np.where(band, 1.0, 0.0)[:, None]
for _ in range(45):
    for f_ in (0.5, -0.52):
        co = co + f_ * wb * (lap(co) - co)

# Cara: restos de ojos y boca (caras interiores) -> alisado y vuelta a la superficie del destino.
hface = co[:, 2] / STATURE > 0.86
for _ in range(6):
    for _ in range(12):
        co[hface] = (co + 0.5 * (lap(co) - co))[hface]
    for i in np.where(hface)[0]:
        loc, *_ = tree.find_nearest(Vector(co[i]))
        if loc is not None:
            co[i] = loc[:]
me.vertices.foreach_set("co", co.ravel())
me.update()
for p in me.polygons:
    p.use_smooth = True
bpy.ops.object.select_all(action="DESELECT")
src.select_set(True)
bpy.context.view_layer.objects.active = src
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=True, export_materials=False)
log("listo", len(co), "vértices")
