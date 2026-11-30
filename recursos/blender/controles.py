"""
Controles compartidos del cuerpo MPFB: targets (forma) y pose (esqueleto).
Los usan ajustar_silueta.py (búsqueda) y maniqui.py (maniquí final), así son idénticos.
"""
import math
import os

from mathutils import Matrix

PAIR = lambda d, b, lo="decr", hi="incr": (f"{d}/{b}-{lo}", f"{d}/{b}-{hi}")

# Forma: nombre → (target "menos", target "más"); valor en [-1, 1].
SHAPE = {
    "busto": PAIR("torso", "measure-bust-circ"),
    "bajo_busto": PAIR("torso", "measure-underbust-circ"),
    "cintura": PAIR("torso", "measure-waist-circ"),
    "cadera": PAIR("torso", "measure-hips-circ"),
    "hombros": PAIR("torso", "measure-shoulder-dist"),
    "torso_prof": PAIR("torso", "torso-scale-depth"),
    "torso_ancho": PAIR("torso", "torso-scale-horiz"),
    "pelvis_ancho": PAIR("hip", "hip-scale-horiz"),
    "pelvis_prof": PAIR("hip", "hip-scale-depth"),
    "gluteos": PAIR("buttocks", "buttocks-volume"),
    "vientre": PAIR("stomach", "stomach-pregnant"),
    "muslo": PAIR("legs", "measure-thigh-circ"),
    "rodilla": PAIR("legs", "measure-knee-circ"),
    "pantorrilla": PAIR("legs", "measure-calf-circ"),
    "largo_muslo": PAIR("legs", "measure-upperleg-height"),
    "largo_pierna": PAIR("legs", "measure-lowerleg-height"),
    "nuca_cintura": PAIR("torso", "measure-napetowaist-dist"),
    "cintura_cadera": PAIR("torso", "measure-waisttohip-dist"),
    "cuello_grosor": PAIR("neck", "measure-neck-circ"),
    "cuello_largo": PAIR("neck", "measure-neck-height"),
    "busto_altura": PAIR("breast", "breast-trans", "down", "up"),
    "busto_volumen": PAIR("breast", "breast-volume-vert", "down", "up"),
    "busto_punta": PAIR("breast", "breast-point"),
    "valgo_izq": PAIR("legs", "l-leg-valgus"),
    "valgo_der": PAIR("legs", "r-leg-valgus"),
}
# Controles que copian a otro (cuerpo simétrico).
LINKED = {"valgo_der": "valgo_izq"}
# Pose: grados por unidad de control.
POSE = {"brazos": 40.0, "piernas": 6.0, "clavicula": 15.0, "postura": 8.0, "piernas_atras": 5.0, "cuello": 12.0, "codo": 15.0}
# Fijos de pose (no se buscan): palmas hacia los muslos, como la referencia.
FIXED = {"giro_antebrazo": 125.0, "muneca": 12.0, "muneca_dentro": 30.0}


def load_shape_keys(body, TargetService, targets_dir, values=None):
    """Carga los targets como shape keys. Devuelve {control: (key_menos, key_más)}."""
    keys = {}
    for name, (lo, hi) in SHAPE.items():
        pair = []
        for f in (lo, hi):
            p = os.path.join(targets_dir, f + ".target.gz")
            pair.append(TargetService.load_target(body, p, weight=0.0, name="fit-" + os.path.basename(f)) if os.path.exists(p) else None)
        keys[name] = pair
    if values:
        apply_shape(keys, values)
    return keys


def apply_shape(keys, params):
    for name in SHAPE:
        v = params.get(LINKED.get(name, name), 0.0)
        lo, hi = keys[name]
        if lo:
            lo.value = max(0.0, -v)
        if hi:
            hi.value = max(0.0, v)


def rotate_world(pb, angle_deg, axis="Y"):
    """Gira un hueso alrededor de un eje del mundo (desde su cabeza)."""
    R = Matrix.Rotation(math.radians(angle_deg), 3, axis)
    M = pb.bone.matrix_local.to_3x3()
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (M.inverted() @ R @ M).to_quaternion()


def set_world(pb, R):
    M = pb.bone.matrix_local.to_3x3()
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (M.inverted() @ R @ M).to_quaternion()


def twist(pb, angle_deg):
    """Gira un hueso sobre su propio eje (pronación del antebrazo)."""
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Matrix.Rotation(math.radians(angle_deg), 3, "Y").to_quaternion()


def apply_pose(rig, params):
    pbs = rig.pose.bones
    arms = params.get("brazos", 0.0) * POSE["brazos"]
    legs = params.get("piernas", 0.0) * POSE["piernas"]
    clav = params.get("clavicula", 0.0) * POSE["clavicula"]
    post = params.get("postura", 0.0) * POSE["postura"]
    rotate_world(pbs["clavicle.L"], -clav)
    rotate_world(pbs["clavicle.R"], clav)
    rotate_world(pbs["upperarm01.L"], arms)
    rotate_world(pbs["upperarm01.R"], -arms)
    # Palmas hacia los muslos: el giro se reparte entre brazo y antebrazo (sin "caramelo").
    for bone, part in (("lowerarm01", 0.5), ("lowerarm02", 0.5)):
        twist(pbs[f"{bone}.L"], FIXED["giro_antebrazo"] * part)
        twist(pbs[f"{bone}.R"], -FIXED["giro_antebrazo"] * part)
    # Codo: el antebrazo se abre (+) o se cierra (−) respecto del brazo.
    codo = params.get("codo", 0.0) * POSE["codo"]
    for side, sg in (("L", -1), ("R", 1)):
        pb = pbs[f"lowerarm01.{side}"]
        M = pb.bone.matrix_local.to_3x3()
        R = Matrix.Rotation(math.radians(sg * codo), 3, "Y")
        T = Matrix.Rotation(math.radians(-sg * FIXED["giro_antebrazo"] * 0.5), 3, "Y")
        pb.rotation_quaternion = ((M.inverted() @ R @ M) @ T).to_quaternion()
    back = params.get("piernas_atras", 0.0) * POSE["piernas_atras"]
    for side, sg in (("L", 1), ("R", -1)):
        # Abrir/cerrar (eje Y) e inclinar adelante/atrás (eje X); el pie sigue plano.
        Rl = Matrix.Rotation(math.radians(sg * legs), 3, "Y") @ Matrix.Rotation(math.radians(back), 3, "X")
        set_world(pbs[f"upperleg01.{side}"], Rl)
        set_world(pbs[f"foot.{side}"], Rl.inverted())
    # Postura: tórax hacia atrás (+) o adelante (−), alrededor del eje lateral.
    rotate_world(pbs["spine03"], post, "X")
    # Cuello: cabeza adelantada (+) o hacia atrás (−).
    rotate_world(pbs["neck01"], params.get("cuello", 0.0) * POSE["cuello"], "X")


POSE_KEYS = ("brazos", "piernas", "clavicula", "postura", "piernas_atras", "cuello")


# Manos relajadas: dedos un poco flexionados y juntos (como la referencia).
HAND = {"flex": 3.0, "junta": -14.0, "pulgar": 5.0, "eje": 0, "signo": 1.0, "eje_junta": 2}


def relax_hands(rig, flex=None):
    pbs = rig.pose.bones
    # Muñecas: la mano cuelga hacia abajo (no apunta hacia adelante).
    import bpy  # noqa: PLC0415

    for side in ("L", "R"):
        pbs[f"wrist.{side}"].rotation_mode = "QUATERNION"
        pbs[f"wrist.{side}"].rotation_quaternion = (1, 0, 0, 0)
    bpy.context.view_layer.update()
    for side in ("L", "R"):
        pb = pbs[f"wrist.{side}"]
        M = pb.matrix.copy()  # ya incluye el giro del antebrazo
        h = M.translation.copy()
        sg = 1 if side == "L" else -1
        R = Matrix.Rotation(math.radians(sg * FIXED["muneca_dentro"]), 4, "Y") @ Matrix.Rotation(math.radians(FIXED["muneca"]), 4, "X")
        pb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ M
    bpy.context.view_layer.update()
    f = (HAND["flex"] if flex is None else flex) * HAND["signo"]
    for side in ("L", "R"):
        for n in range(2, 6):
            for j in (1, 2, 3):
                pb = pbs[f"finger{n}-{j}.{side}"]
                pb.rotation_mode = "XYZ"
                e = [0.0, 0.0, 0.0]
                e[HAND["eje"]] = math.radians(f * (0.6 + 0.3 * j))
                if j == 1:
                    e[HAND["eje_junta"]] += math.radians({2: 1, 3: 0, 4: -0.6, 5: -1.2}[n] * HAND["junta"] * (1 if side == "L" else -1))
                pb.rotation_euler = e
        for j in (2, 3):
            pb = pbs[f"finger1-{j}.{side}"]
            pb.rotation_mode = "XYZ"
            e = [0.0, 0.0, 0.0]
            e[HAND["eje"]] = math.radians(HAND["pulgar"] * HAND["signo"])
            pb.rotation_euler = e
