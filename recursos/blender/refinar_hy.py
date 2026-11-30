"""
Refina el maniquí generado (Hunyuan3D + corrección de silueta):
1. Alisado por zonas que conserva el volumen (Taubin): espalda (sin "músculos"), axilas y las
   marcas horizontales que dejaron las líneas guía de la hoja.
2. Injerto de pies: el pie generado aparte (más detallado, con dedos) se escala al grosor de la
   pierna en el tobillo, se coloca, se espeja para el otro lado y se une (remallado).
3. Guarda <salida>.blend / .obj / .glb.

Uso: blender --background <entrada.blend> --python recursos/blender/refinar_hy.py -- <salida> [pie.glb] [mano.glb]
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :]
TAG = ARGS[0]
FOOT = ARGS[1] if len(ARGS) > 1 and ARGS[1] != "-" else None
HAND = ARGS[2] if len(ARGS) > 2 and ARGS[2] != "-" else None  # OBJ de mano_mpfb.py (+ .json)
STATURE = 1.65


def log(*a):
    print("[lliw]", *a, flush=True)


def close_holes(bm):
    """Cierra todos los agujeros (para que el remallado vea volúmenes cerrados)."""
    for _ in range(3):
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bad = [v for v in bm.verts if v.is_boundary and len([e for e in v.link_edges if e.is_boundary]) > 2]
        if bad:
            bmesh.ops.delete(bm, geom=bad, context="VERTS")
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    left = {e for e in bm.edges if e.is_boundary}
    while left:
        e0 = left.pop()
        loop = [e0.verts[0], e0.verts[1]]
        ok = True
        while loop[-1] is not loop[0]:
            nxt = [e for e in loop[-1].link_edges if e in left]
            if not nxt:
                ok = False
                break
            e = nxt[0]
            left.discard(e)
            loop.append(e.other_vert(loop[-1]))
        if not ok or len(loop) < 4:
            continue
        ring_ = loop[:-1]
        c = bm.verts.new(sum((v.co for v in ring_), Vector()) / len(ring_))
        for a_, b_ in zip(ring_, ring_[1:] + ring_[:1]):
            try:
                bm.faces.new((a_, b_, c))
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return sum(1 for e in bm.edges if e.is_boundary)


body = next(o for o in bpy.data.objects if o.type == "MESH")
for o in list(bpy.data.objects):
    if o is not body:
        bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.objects.active = body


# ---------- Alisado por zonas (numpy, rápido para mallas grandes) ----------
def taubin(obj, weight, iters, lam=0.5, mu=-0.53):
    me = obj.data
    n = len(me.vertices)
    co = np.empty(n * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(n, 3)
    ed = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get("vertices", ed)
    ed = ed.reshape(-1, 2)
    deg = np.bincount(ed.ravel(), minlength=n).astype(float)
    deg[deg == 0] = 1
    w = weight(co)
    if not np.any(w > 0):
        return
    for _ in range(iters):
        for f in (lam, mu):
            s = np.zeros_like(co)
            np.add.at(s, ed[:, 0], co[ed[:, 1]])
            np.add.at(s, ed[:, 1], co[ed[:, 0]])
            lap = s / deg[:, None] - co
            co = co + f * w[:, None] * lap
    me.vertices.foreach_set("co", co.ravel())
    me.update()


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


H = STATURE
f = lambda z: z / H  # noqa: E731


def back_w(co):
    # Mitad trasera del torso (detrás del centro de cada altura), sin brazos.
    z = f(co[:, 2])
    w = smoothstep(0.48, 0.53, z) * (1 - smoothstep(0.84, 0.87, z))
    # Detrás del centro de cada altura (no del origen): se compara con el punto medio delantero/trasero.
    zb = np.round(co[:, 2] / 0.01).astype(int)
    mid = np.zeros_like(co[:, 1])
    for k in np.unique(zb):
        m = (zb == k) & (np.abs(co[:, 0]) < 0.1)
        if m.any():
            mid[zb == k] = (co[m, 1].min() + co[m, 1].max()) / 2
    w *= (np.abs(co[:, 0]) < 0.16) * smoothstep(-0.01, 0.02, co[:, 1] - mid)
    return w


def armpit_w(co):
    z = f(co[:, 2])
    zone = smoothstep(0.66, 0.70, z) * (1 - smoothstep(0.80, 0.83, z))
    ax = np.abs(co[:, 0])
    return zone * smoothstep(0.09, 0.11, ax) * (1 - smoothstep(0.19, 0.22, ax))


def torso_w(co):
    z = f(co[:, 2])
    return smoothstep(0.5, 0.55, z) * (1 - smoothstep(0.84, 0.86, z)) * (np.abs(co[:, 0]) < 0.17)


taubin(body, back_w, 25, lam=0.5, mu=0.0)  # alisado simple: borra omóplatos y músculos marcados
taubin(body, back_w, 40)
# Espalda alta (trapecios y omóplatos): en la referencia es lisa.
taubin(body, lambda c: back_w(c) * smoothstep(0.66, 0.72, f(c[:, 2])), 220, lam=0.5, mu=0.0)
taubin(body, lambda c: back_w(c) * smoothstep(0.68, 0.74, f(c[:, 2])), 30)
taubin(body, armpit_w, 40)
taubin(body, torso_w, 15)
# Surcos de las líneas guía de la hoja (la IA las leyó como marcas en el cuerpo): se alisan en
# una franja angosta a cada altura de guía (fracción de la estatura, medidas en la hoja).
GUIDES = [0.8335, 0.7353, 0.6365, 0.5335, 0.4605, 0.2713]


def guides_w(co):
    z = f(co[:, 2])
    w = np.zeros(len(co))
    for g in GUIDES:
        w = np.maximum(w, 1 - smoothstep(0.004, 0.012, np.abs(z - g)))
    return w


taubin(body, guides_w, 12, lam=0.5, mu=0.0)
taubin(body, guides_w, 10)
log("alisado listo")

# ---------- Busto de maniquí: dos domos redondos con escote ----------
def mid_y(co):
    """Punto medio delantero/trasero del torso a cada altura (para saber qué es 'frente')."""
    zb = np.round(co[:, 2] / 0.01).astype(int)
    mid = np.zeros(len(co))
    for k in np.unique(zb):
        m = (zb == k) & (np.abs(co[:, 0]) < 0.1)
        if m.any():
            mid[zb == k] = (co[m, 1].min() + co[m, 1].max()) / 2
    return mid


def edges_of(obj):
    ed = np.empty(len(obj.data.edges) * 2, dtype=np.int64)
    obj.data.edges.foreach_get("vertices", ed)
    return ed.reshape(-1, 2)


def harmonic_fill(co, region, ed, iters):
    """Rellena la zona con una superficie lisa que se apoya en su borde (como una membrana)."""
    out = co.copy()
    n = len(co)
    deg = np.bincount(ed.ravel(), minlength=n).astype(float)
    deg[deg == 0] = 1
    for _ in range(iters):
        s_ = np.zeros_like(out)
        np.add.at(s_, ed[:, 0], out[ed[:, 1]])
        np.add.at(s_, ed[:, 1], out[ed[:, 0]])
        avg = s_ / deg[:, None]
        out[region] = avg[region]
    return out


me = body.data
co = mesh_co = None
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
ed = edges_of(body)
mid = mid_y(co)
z = co[:, 2] / H
front = co[:, 1] < mid - 0.02
region = front & (z > 0.665) & (z < 0.815) & (np.abs(co[:, 0]) < 0.15)
apexes = []
for side in (-1, 1):
    m = region & (co[:, 0] * side > 0.02) & (z > 0.7) & (z < 0.79)
    a = co[np.where(m)[0][np.argmin(co[m, 1])]]
    apexes.append(a.copy())
chest = harmonic_fill(co, region, ed, 400)
RB = 0.078  # radio de influencia del pecho (en el plano frontal)
new_y = chest[:, 1].copy()
for a, side in zip(apexes, (-1, 1)):
    c = np.array([a[0] * 0.95, a[2] + 0.008])  # un poco más alto y apenas más al centro
    i0 = np.argmin(np.hypot(co[:, 0] - c[0], co[:, 2] - c[1]) + (~region) * 9)
    h = chest[i0, 1] - a[1]  # misma proyección que ahora (el perfil ya coincide)
    r = np.hypot(co[:, 0] - c[0], (co[:, 2] - c[1]) * np.where(co[:, 2] < c[1], 0.85, 1.15))
    # Perfil de campana (coseno): redondo arriba y sin borde donde se une con el pecho.
    u = np.clip(r / RB, 0, 1)
    dome = h * (0.5 * (1 + np.cos(np.pi * u))) ** 0.55
    new_y = np.minimum(new_y, chest[:, 1] - dome)
    log(f"pecho {side}: centro x {c[0]:.3f} z {c[1]:.3f}, proyección {h * 100:.1f} cm")
co[region, 1] = new_y[region]
me.vertices.foreach_set("co", co.ravel())
me.update()
# Bordes de la zona (bajo el busto, costados): sin marcas.
reg_soft = region.astype(float)
for _ in range(6):
    s_ = np.zeros(len(reg_soft))
    np.add.at(s_, ed[:, 0], reg_soft[ed[:, 1]])
    np.add.at(s_, ed[:, 1], reg_soft[ed[:, 0]])
    reg_soft = np.maximum(reg_soft, s_ / np.maximum(np.bincount(ed.ravel(), minlength=len(reg_soft)), 1))
taubin(body, lambda c: reg_soft, 8, lam=0.5, mu=0.0)
taubin(body, lambda c: reg_soft, 15)

# ---------- Hombros: sin trapecios abultados (cuello largo, caída suave) ----------
def trap_w(c):
    zz = c[:, 2] / H
    ax = np.abs(c[:, 0])
    w = smoothstep(0.785, 0.805, zz) * (1 - smoothstep(0.835, 0.85, zz))  # debajo del mentón
    return w * smoothstep(0.05, 0.065, ax) * (1 - smoothstep(0.15, 0.17, ax))


taubin(body, trap_w, 80, lam=0.5, mu=0.0)
taubin(body, trap_w, 20)
log("busto y hombros listos")





# ---------- Injerto de pies ----------
def mesh_co(obj):
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def section(co, z, half, side=None):
    """Vértices en la franja de altura z (±half), del lado indicado (x<0 derecha, x>0 izquierda)."""
    m = np.abs(co[:, 2] - z) < half
    if side is not None:
        m &= (co[:, 0] * side) > 0.01
    return co[m]


if FOOT:
    CUT = 0.15  # m: altura del corte (pierna limpia, encima del empeine del pie viejo)
    co = mesh_co(body)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=FOOT)
    foot = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
    for o in list(bpy.data.objects):
        if o not in before and o is not foot:
            bpy.data.objects.remove(o, do_unlink=True)
    foot.parent = None
    bpy.context.view_layer.objects.active = foot
    foot.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    fc = mesh_co(foot)
    fc[:, 2] -= fc[:, 2].min()  # suela en 0
    parts = []
    for side, label in ((-1, "der"), (1, "izq")):
        ring = section(co, CUT, 0.006, side)
        bw = ring[:, 0].max() - ring[:, 0].min()
        bd = ring[:, 1].max() - ring[:, 1].min()
        bc = Vector(((ring[:, 0].max() + ring[:, 0].min()) / 2, (ring[:, 1].max() + ring[:, 1].min()) / 2, 0))
        # Escala: el ancho de la pierna del pie generado a la altura del corte = ancho del cuerpo.
        lo, hi = 0.01, 2.0
        for _ in range(40):
            s = (lo + hi) / 2
            fr = section(fc * s, CUT, 0.006)
            fw = fr[:, 0].max() - fr[:, 0].min() if len(fr) else 0
            if fw < bw:
                lo = s
            else:
                hi = s
        s = (lo + hi) / 2
        p = fc * s
        fr = section(p, CUT, 0.006)
        fcen = Vector(((fr[:, 0].max() + fr[:, 0].min()) / 2, (fr[:, 1].max() + fr[:, 1].min()) / 2, 0))
        p[:, 0] += bc.x - fcen.x
        p[:, 1] += bc.y - fcen.y
        # Empalme exacto: el contorno del pie a la altura del corte se iguala, dirección por
        # dirección, al contorno de la pierna del cuerpo; desde 5 cm más abajo se va acercando.
        NB = 72

        def polar(pts, c):
            ang = np.arctan2(pts[:, 1] - c.y, pts[:, 0] - c.x)
            rad = np.hypot(pts[:, 0] - c.x, pts[:, 1] - c.y)
            b = ((ang + np.pi) / (2 * np.pi) * NB).astype(int) % NB
            r = np.zeros(NB)
            np.maximum.at(r, b, rad)
            for _ in range(NB):  # huecos: vecino
                z_ = r == 0
                if not z_.any():
                    break
                r[z_] = np.maximum(np.roll(r, 1), np.roll(r, -1))[z_]
            return r

        rb = polar(ring, bc)
        rf = polar(section(p, CUT, 0.004), bc)
        ratio = np.where(rf > 1e-4, rb / np.maximum(rf, 1e-4), 1.0)
        ratio = (ratio + np.roll(ratio, 1) + np.roll(ratio, -1)) / 3
        ang = np.arctan2(p[:, 1] - bc.y, p[:, 0] - bc.x)
        b = ((ang + np.pi) / (2 * np.pi) * NB).astype(int) % NB
        t = np.clip((p[:, 2] - (CUT - 0.05)) / 0.05, 0, 1)
        t = t * t * (3 - 2 * t)
        k = 1 + (ratio[b] - 1) * t
        p[:, 0] = bc.x + (p[:, 0] - bc.x) * k
        p[:, 1] = bc.y + (p[:, 1] - bc.y) * k
        if side > 0:  # pie izquierdo: espejo del derecho
            p[:, 0] = 2 * bc.x - p[:, 0]
        fdepth = fr[:, 1].max() - fr[:, 1].min()
        log(f"pie {label}: escala {s:.3f}, pierna cuerpo {bw * 100:.1f}×{bd * 100:.1f} cm, pie {fdepth * 100:.1f} cm de fondo, largo {(p[:, 1].max() - p[:, 1].min()) * 100:.1f} cm")
        me = foot.data.copy()
        me.vertices.foreach_set("co", p.ravel())
        if side > 0:
            me.flip_normals()
        ob = bpy.data.objects.new(f"pie-{label}", me)
        bpy.context.scene.collection.objects.link(ob)
        parts.append(ob)
    bpy.data.objects.remove(foot, do_unlink=True)
    # Cuerpo: se quita el pie viejo (debajo del corte, menos un solapamiento) y se une todo.
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < CUT - 0.003], context="VERTS")
    # Tapar las piernas cortadas: el remallado necesita volúmenes cerrados.
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(body.data)
    bm.free()
    # Del pie nuevo: solo hasta un poco arriba del corte (queda adentro de la pierna).
    for ob in parts:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > CUT + 0.003], context="VERTS")
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
    # ---------- Injerto de manos (MakeHuman, pose relajada) ----------
    if HAND:
        import json  # noqa: PLC0415

        meta = json.load(open(HAND.replace(".obj", ".json")))
        hw, hax, hin = Vector(meta["wrist"]), Vector(meta["axis"]).normalized(), Vector(meta["inward"])
        before = set(bpy.data.objects)
        bpy.ops.wm.obj_import(filepath=HAND, forward_axis="Y", up_axis="Z")
        hand = next(o for o in bpy.data.objects if o not in before)
        hco = mesh_co(hand)

        def frame(axis_down, forward, mirror=False):
            """Marco anatómico: w sube por el antebrazo, v hacia atrás (opuesto al pulgar / al
            frente del cuerpo), u completa (hacia el muslo en la mano derecha)."""
            w = -axis_down
            v = -(forward - w * forward.dot(w)).normalized()
            u = v.cross(w) * (-1 if mirror else 1)  # espejo para la mano izquierda
            return np.array([u, v, w])

        Fh = frame(hax, Vector(meta["thumb"]))
        hl = (hco - np.array(hw)) @ Fh.T  # mano en su marco local (w=0 en la muñeca)
        CUTW = 0.025  # el injerto empieza 2,5 cm arriba de la muñeca
        WRISTS = []
        HAND_XF = {}
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bm.verts.ensure_lookup_table()
        allco = np.array([v.co[:] for v in bm.verts])
        dead = set()
        for side, label in ((-1, "der"), (1, "izq")):
            # Brazo: afuera de la cadera y a la altura de las manos (los muslos quedan adentro).
            arm = allco[(allco[:, 0] * side > 0.2) & (allco[:, 2] > 0.6) & (allco[:, 2] < 1.05)]
            tip = arm[:, 2].min()
            # Muñeca: a un largo de mano por encima de la punta de los dedos.
            wz = tip + meta["length"] * 1.03
            band = lambda z0, z1: arm[(arm[:, 2] > z0) & (arm[:, 2] < z1)]  # noqa: E731
            cs = [band(wz + k * 0.01, wz + k * 0.01 + 0.01) for k in range(0, 10)]
            cs = np.array([c.mean(axis=0) for c in cs if len(c) > 5])
            d = cs[0] - cs[-1]
            axis_down = Vector(d / np.linalg.norm(d))
            wc = Vector(cs[0])
            forward = Vector((0, -1, 0))  # el pulgar apunta al frente del cuerpo
            log("depuración mano", label, "punta", round(tip, 3), "muñeca", round(wz, 3), "centro", [round(x, 3) for x in wc], "eje", [round(x, 2) for x in axis_down], "n brazo", len(arm))
            Fb = frame(axis_down, forward, mirror=side > 0)
            WRISTS.append(Vector(wc) - axis_down * (-CUTW))
            bl = (allco - np.array(wc)) @ Fb.T
            # Mano vieja: debajo del corte, cerca del eje y conectada a la muñeca.
            cand = set(np.where((bl[:, 2] < CUTW) & (np.hypot(bl[:, 0], bl[:, 1]) < 0.07) & (bl[:, 2] > -0.25))[0])
            start = min(cand, key=lambda i: abs(bl[i, 2] - CUTW + 0.004) + np.hypot(bl[i, 0], bl[i, 1]))
            comp, stack = {start}, [start]
            while stack:
                a = stack.pop()
                for e in bm.verts[a].link_edges:
                    b = e.other_vert(bm.verts[a]).index
                    if b in cand and b not in comp:
                        comp.add(b)
                        stack.append(b)
            dead |= {i for i in comp if bl[i, 2] < CUTW - 0.003}
            ring = bl[(np.abs(bl[:, 2] - CUTW) < 0.004) & (np.hypot(bl[:, 0], bl[:, 1]) < 0.07)]
            # Orientación y tamaño: se prueban giros alrededor del antebrazo y escalas, y gana la que
            # mejor calza con la mano que generó la IA desde la foto (que trae la pose correcta).
            from mathutils.kdtree import KDTree  # noqa: PLC0415

            blob = np.array([bl[i] for i in comp if bl[i, 2] < CUTW - 0.003])
            kb = KDTree(len(blob))
            for i, c in enumerate(blob):
                kb.insert(c, i)
            kb.balance()
            sub = hl[(hl[:, 2] < CUTW)][:: max(1, len(hl) // 600)]
            bsub = blob[:: max(1, len(blob) // 600)]
            best = None
            for sc_ in (1.0,):  # tamaño anatómico (MakeHuman 1,60 m ≈ esta estatura)
                for th in (0,):
                    c_, s_ = math.cos(math.radians(th)), math.sin(math.radians(th))
                    qq = sub * sc_
                    qq = np.stack([qq[:, 0] * c_ - qq[:, 1] * s_, qq[:, 0] * s_ + qq[:, 1] * c_, qq[:, 2]], axis=1)
                    d1 = np.mean([kb.find(p_)[2] for p_ in qq])
                    kq = KDTree(len(qq))
                    for i, c in enumerate(qq):
                        kq.insert(c, i)
                    kq.balance()
                    d2 = np.mean([kq.find(p_)[2] for p_ in bsub])
                    if best is None or d1 + d2 < best[0]:
                        best = (d1 + d2, sc_, th)
            _, sc_, th = best
            c_, s_ = math.cos(math.radians(th)), math.sin(math.radians(th))
            q = hl * sc_
            q = np.stack([q[:, 0] * c_ - q[:, 1] * s_, q[:, 0] * s_ + q[:, 1] * c_, q[:, 2]], axis=1)
            bwid = ring[:, 0].max() - ring[:, 0].min()
            log(f"mano {label}: mejor giro {th}°, escala {sc_:.2f}, distancia media {best[0] * 500:.1f} mm")
            # Contorno exacto en el corte (igual que los pies), en el plano u-v.
            NB = 72

            def polar2(pts):
                ang = np.arctan2(pts[:, 1], pts[:, 0])
                rad = np.hypot(pts[:, 0], pts[:, 1])
                b = ((ang + np.pi) / (2 * np.pi) * NB).astype(int) % NB
                r = np.zeros(NB)
                np.maximum.at(r, b, rad)
                for _ in range(NB):
                    z_ = r == 0
                    if not z_.any():
                        break
                    r[z_] = np.maximum(np.roll(r, 1), np.roll(r, -1))[z_]
                return r

            rb = polar2(ring - [ring[:, 0].mean(), ring[:, 1].mean(), 0])
            qc = q[np.abs(q[:, 2] - CUTW) < 0.004]
            off = np.array([qc[:, 0].mean() - ring[:, 0].mean(), qc[:, 1].mean() - ring[:, 1].mean(), 0])
            q -= off
            rf = polar2(q[np.abs(q[:, 2] - CUTW) < 0.004] - [ring[:, 0].mean(), ring[:, 1].mean(), 0])
            ratio = np.where(rf > 1e-4, rb / np.maximum(rf, 1e-4), 1.0)
            ratio = (ratio + np.roll(ratio, 1) + np.roll(ratio, -1)) / 3
            cx_, cy_ = ring[:, 0].mean(), ring[:, 1].mean()
            ang = np.arctan2(q[:, 1] - cy_, q[:, 0] - cx_)
            b = ((ang + np.pi) / (2 * np.pi) * NB).astype(int) % NB
            t = np.clip((q[:, 2] - (CUTW - 0.04)) / 0.04, 0, 1)
            t = t * t * (3 - 2 * t)
            k = 1 + (ratio[b] - 1) * t
            q[:, 0] = cx_ + (q[:, 0] - cx_) * k
            q[:, 1] = cy_ + (q[:, 1] - cy_) * k
            world = q @ Fb + np.array(wc)
            # Se guarda la transformación del injerto: envolver.py la reaplica a la mano de la
            # malla común, así cae exactamente sobre esta mano.
            HAND_XF[label] = {"Fb": Fb.tolist(), "wc": list(wc), "sc": float(sc_), "th": float(th), "off": off.tolist(),
                              "ratio": ratio.tolist(), "cx": float(cx_), "cy": float(cy_), "cutw": CUTW, "nb": NB}
            me = hand.data.copy()
            me.vertices.foreach_set("co", world.ravel())
            if side > 0:
                me.flip_normals()
            ob = bpy.data.objects.new(f"mano-{label}", me)
            bpy.context.scene.collection.objects.link(ob)
            bmh = bmesh.new()
            bmh.from_mesh(me)
            loc = (np.array([v.co[:] for v in bmh.verts]) - np.array(wc)) @ Fb.T
            bmesh.ops.delete(bmh, geom=[v for v, l in zip(bmh.verts, loc) if l[2] > CUTW + 0.003], context="VERTS")
            bmesh.ops.holes_fill(bmh, edges=[e for e in bmh.edges if e.is_boundary], sides=0)
            bmesh.ops.recalc_face_normals(bmh, faces=bmh.faces)
            bmh.to_mesh(me)
            bmh.free()
            parts.append(ob)
            log(f"mano {label}: escala {sc_:.3f}, muñeca z {wz:.3f}, eje {[round(x, 2) for x in axis_down]}, antebrazo {bwid * 100:.1f} cm")
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in dead], context="VERTS")
        # Limpieza para que el cuerpo quede cerrado: sin vértices/aristas sueltos ni "moños".
        for _ in range(3):
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
            bad = [v for v in bm.verts if v.is_boundary and len([e for e in v.link_edges if e.is_boundary]) > 2]
            if bad:
                bmesh.ops.delete(bm, geom=bad, context="VERTS")
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        # Lo que holes_fill no cierra (bordes enredados): abanico desde el centro de cada borde.
        left = {e for e in bm.edges if e.is_boundary}
        while left:
            e0 = left.pop()
            loop = [e0.verts[0], e0.verts[1]]
            ok = True
            while loop[-1] is not loop[0]:
                nxt = [e for e in loop[-1].link_edges if e in left]
                if not nxt:
                    ok = False
                    break
                e = nxt[0]
                left.discard(e)
                loop.append(e.other_vert(loop[-1]))
            if not ok or len(loop) < 4:
                continue
            ring_ = loop[:-1]
            c = bm.verts.new(sum((v.co for v in ring_), Vector()) / len(ring_))
            for a_, b_ in zip(ring_, ring_[1:] + ring_[:1]):
                try:
                    bm.faces.new((a_, b_, c))
                except ValueError:
                    pass
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        nb = sum(1 for e in bm.edges if e.is_boundary)
        log("cuerpo sin manos: aristas abiertas", nb)
        bm.to_mesh(body.data)
        bm.free()
        bpy.data.objects.remove(hand, do_unlink=True)
        json.dump(HAND_XF, open(os.path.join(OUT, f"{TAG}-manos.json"), "w"))

    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    # Unión: remallado por vóxeles (cierra y funde la costura) y reducción para la web.
    rem = body.modifiers.new("Remallar", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.0022
    bpy.ops.object.modifier_apply(modifier="Remallar")
    log("remallado:", len(body.data.vertices), "vértices")

    def seam_w(c):
        return smoothstep(CUT - 0.04, CUT - 0.015, c[:, 2]) * (1 - smoothstep(CUT + 0.015, CUT + 0.04, c[:, 2]))

    if HAND and WRISTS:
        W_ = np.array([w[:] for w in WRISTS])

        def wrist_w(c):
            d = np.min(np.linalg.norm(c[:, None, :] - W_[None, :, :], axis=2), axis=1)
            return 1 - smoothstep(0.025, 0.05, d)

        seam_w0 = seam_w
        seam_w = lambda c: np.maximum(seam_w0(c), wrist_w(c))  # noqa: E731
    taubin(body, seam_w, 30, lam=0.5, mu=0.0)  # costuras de tobillo y muñeca
    taubin(body, seam_w, 20)
    taubin(body, lambda c: np.ones(len(c)), 10)  # escalones del vóxel (anillos), conserva volumen

    # ---------- Axilas: corte con una "hoja" con la forma del hueco de la foto ----------
    # Hueco medido en la hoja de frente (fracción de estatura): borde del torso t y borde interno
    # del brazo a. En 0,755 se juntan (axila); abajo se abre. Se resta del volumen (booleano).
    GAP = [(0.757, 0.0818, 0.0818), (0.75, 0.0815, 0.0826), (0.74, 0.0820, 0.0845), (0.73, 0.0785, 0.0878),
           (0.72, 0.0755, 0.0908), (0.71, 0.0730, 0.0938), (0.70, 0.0705, 0.0968), (0.68, 0.0660, 0.1015)]
    for side in (-1, 1):
        verts, faces = [], []
        prof = [(f_ * H, t_ * H, a_ * H) for f_, t_, a_ in GAP]
        # Polígono en el plano x-z (borde torso de arriba abajo, borde brazo de abajo arriba).
        poly = [(side * t_, z_) for z_, t_, a_ in prof] + [(side * a_, z_) for z_, t_, a_ in reversed(prof)]
        n = len(poly)
        for y_ in (-0.35, 0.35):
            for x_, z_ in poly:
                verts.append((x_, y_, z_))
        faces.append(list(range(n)))
        faces.append(list(range(2 * n - 1, n - 1, -1)))
        for k in range(n):
            faces.append([k, (k + 1) % n, n + (k + 1) % n, n + k])
        cm = bpy.data.meshes.new("cuchilla")
        cm.from_pydata(verts, [], faces)
        cm.validate()
        bmc = bmesh.new()
        bmc.from_mesh(cm)
        bmesh.ops.recalc_face_normals(bmc, faces=bmc.faces)
        bmc.to_mesh(cm)
        bmc.free()
        cut = bpy.data.objects.new("cuchilla", cm)
        bpy.context.scene.collection.objects.link(cut)
        mod = body.modifiers.new("Axila", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = cut
        mod.solver = "EXACT"
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier="Axila")
        bpy.data.objects.remove(cut, do_unlink=True)
    log("axilas cortadas:", len(body.data.vertices), "vértices")

    # Parte baja de las piernas: sin "rollos" (la silueta recta la impone después la corrección).
    def shin_w(c):
        zz = c[:, 2] / H
        return smoothstep(0.06, 0.09, zz) * (1 - smoothstep(0.26, 0.30, zz)) * (np.abs(c[:, 0]) < 0.16)

    taubin(body, shin_w, 40, lam=0.5, mu=0.0)
    taubin(body, shin_w, 20)

    # Unión pie-pierna (tobillo): franja angosta, alisado fuerte (el contorno lo repone la corrección).
    def ankle_w(c):
        zz = c[:, 2]
        return smoothstep(0.09, 0.11, zz) * (1 - smoothstep(0.24, 0.28, zz)) * (np.abs(c[:, 0]) < 0.16)

    taubin(body, ankle_w, 120, lam=0.5, mu=0.0)
    taubin(body, ankle_w, 30)
    # Axilas: bordes del corte, lisos.
    def pit_w(c):
        zz = c[:, 2] / H
        ax = np.abs(c[:, 0]) / H
        return smoothstep(0.66, 0.68, zz) * (1 - smoothstep(0.77, 0.79, zz)) * smoothstep(0.055, 0.065, ax) * (1 - smoothstep(0.105, 0.115, ax))

    taubin(body, pit_w, 100, lam=0.5, mu=0.0)  # bordes del corte de la axila, redondeados
    taubin(body, pit_w, 25)

# Simetría: un maniquí es simétrico (como la referencia). Se copia la mitad derecha del
# cuerpo (x < 0, la que quedó mejor) sobre la izquierda.
bpy.context.view_layer.objects.active = body
body.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.symmetrize(direction="NEGATIVE_X", threshold=0.0005)
bpy.ops.object.mode_set(mode="OBJECT")
log("simetría aplicada:", len(body.data.vertices), "vértices")

dec = body.modifiers.new("Reducir", "DECIMATE")
dec.ratio = min(1.0, 300000 / max(1, len(body.data.polygons)))
bpy.ops.object.modifier_apply(modifier="Reducir")
for p in body.data.polygons:
    p.use_smooth = True
log("final:", len(body.data.vertices), "vértices")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.wm.obj_export(filepath=os.path.join(OUT, f"{TAG}.obj"), export_selected_objects=False, export_materials=False)
log("listo")
