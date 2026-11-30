"""
Blazer largo corte princesa "Mila" construido sobre un maniquí (misma receta para las 5 siluetas:
la prenda se calcula a partir del cuerpo, así se adapta sola a cada una).

Cuerpo del blazer: para cada altura se toma el corte horizontal del torso (sin brazos), su
contorno convexo (la tela puentea el escote entre senos y la columna) y se le suma holgura.
Hacia abajo la tela no puede "meterse" más rápido que una pendiente (cae desde el busto y los
glúteos) y desde la cadera cae recta con un leve vuelo, puenteando las piernas.
Mangas: tubos alrededor del eje de cada brazo. Abertura delantera en V del botón al cuello,
solapas, cuello, bolsillos con tapa, botón dorado y botones de puño; top blanco debajo.

Uso: blender --background <maniqui.blend> --python recursos/blender/blazer.py -- <parte.npy> <tag> [clave=valor ...]
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1:]
PARTE, TAG = ARGS[0], ARGS[1]
P = dict(
    bajo=0.13,  # el bajo queda esta distancia debajo de la entrepierna (medio muslo)
    holgura=0.02,  # holgura radial (8 cm de contorno ≈ 1,3 cm)
    vuelo=0.0007,  # por cada fila de 4 mm, debajo de la cadera (la falda abre como en la hoja)
    caida_frente=0.02, caida_espalda=0.1, caida_costado=0.5,  # pendiente máxima al bajar (m/m)
    solapa=0.08,  # ancho máximo de la solapa
    v_cuello=0.0,  # medio ancho de la V arriba (0 = el ancho del cuello: las solapas llegan al costado del cuello)
    manga_holgura=0.018,
    manga_max=1.05,  # la manga no pasa de esto × el radio del brazo a media altura (sin inflarse arriba)
    cabeza=3,
    sisa_corte=1,  # el cuerpo termina en la sisa y la cabeza de la manga cubre el hombro
    sisa_dentro=0.02,  # la costura de la sisa queda esto adentro de la punta del hombro (m reales)
    manga_tope=0.06,  # la manga sube esto por encima del brazo (para cubrir la hombrera)
    manga_recta=1.0,  # 0..1: la manga pasa a ser un tubo recto desde debajo de la axila al puño
    pad_bajo=0.08,  # cuánto baja la hombrera por el costado desde la punta del hombro (m)
    up_ini=0.2, up_rango=1.1,  # dónde empieza a subir el pie del cuello (ángulo desde la V) y en cuánto  # pasadas para montar la cabeza de la manga sobre el hombro (0 = la manga sale de debajo)
    surcos=1.0,  # profundidad de las costuras (0 = sin costuras, para depurar)
    manga_puno=0.006,  # radio extra de la manga en el puño (m reales), crece desde el codo
    hombro_alto=0.03,  # sube la punta del hombro (m reales): hombro más cuadrado
    v_extra=0.015,  # la V arriba queda esto más afuera que el costado del cuello (m reales)
    gris=0.0,
    axila=0.07,  # altura de la axila sobre el busto
    abre_bajo=0.03,
    tuck=0,
    hombro=1,
    muesca=0.57,
    muesca_f=0.4,  # la muesca queda a esta fracción del ancho de la solapa (desde la V)
    ancho_cuello=0.11,  # el escote empieza donde el cuerpo es más angosto que esto (espacio de 1,65 m)
    env_hombro=6.0,  # alisado (envolvente) del contorno en los hombros, en grados de ángulo (0 = no)
    debug_cuello=0,
    pie_base=0.0,  # 0: el pie nace en el escote de la tela; 1: nace pegado al cuello
    roll=0.008,
    pie_cuello=0.034,  # alto del pie del cuello (atrás y a los costados)
    hombrera=0.02,  # cuánto sale la hombrera más allá del hombro
    manga_extra=0.06,  # la manga llega hasta la base de la mano (como en la hoja)
    caida_hombrera=0.035,
    sim=0,  # 1 = coser y simular la tela
    paso=6,  # resolución de la tela simulada (cada cuántas filas/columnas del cuerpo)
    rigidez=1.0,
    cuadros=40,
    tension=15.0,
    molde=1,
    gravedad=1.0,
    suave_sim=3.0,
    nc=720,
    # medidas reales de la prenda (talla M), en metros
    largo=0.70,  # nuca al bajo
    boton=0.01,  # el botón queda esto debajo de la cintura
    tapa_ancho=0.15, tapa_alto=0.05, tapa_bajo=0.09,  # tapas de bolsillo (la tapa empieza 9 cm bajo la cintura)
    vent=0.20,  # abertura trasera
    caida_cuello=0.05,
    boton_d=0.02, boton_puno_d=0.015,  # 1 = el cuerpo del blazer cubre el deltoides (si no, lo cubre la manga)  # medio ancho de la abertura de los delanteros en el bajo  # 1 = blazer gris (para revisar la forma)
)
for a in ARGS[2:]:
    k, v = a.split("=")
    P[k] = float(v)


def log(*a):
    print("[lliw]", *a, flush=True)


body = next(o for o in bpy.data.objects if o.type == "MESH")
body.name = "Maniqui"
M = np.array(body.matrix_world)
co = np.empty(len(body.data.vertices) * 3)
body.data.vertices.foreach_get("co", co)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
# Se trabaja en el espacio de un maniquí de 1,65 m (las reglas de forma están calibradas ahí) y al
# final todo se escala a la altura real. Las medidas reales se pasan a ese espacio con ESC.
H_REAL = float(co[:, 2].max() - co[:, 2].min())
ESC = 1.65 / H_REAL
co = co * ESC
for k_ in ("manga_puno", "hombro_alto", "holgura", "solapa", "v_cuello", "manga_holgura", "roll", "pie_cuello", "hombrera", "caida_hombrera",
           "abre_bajo", "largo", "boton", "tapa_ancho", "tapa_alto", "tapa_bajo", "vent", "caida_cuello", "boton_d", "boton_puno_d"):
    P[k_] *= ESC
PART = np.load(PARTE)
assert len(PART) == len(co)
# Brazos y manos fuera del torso (hay etiquetas sueltas de "pie" en las manos: también fuera).
# (las etiquetas sueltas arriba de 1,05 m son del hombro: cuentan como torso)
torso_m = ~((PART == 3) | (np.isin(PART, (1, 2)) & (co[:, 2] > 0.5) & (co[:, 2] < 1.05)))
# Vértices sueltos sin etiqueta en las manos (puntas de dedos) quedarían como "torso" y dejarían
# marcas en la tela: el torso es solo la pieza conexa más grande.
_ed = np.empty(len(body.data.edges) * 2, dtype=np.int64)
body.data.edges.foreach_get("vertices", _ed)
_ed = _ed.reshape(-1, 2)
_ed = _ed[torso_m[_ed[:, 0]] & torso_m[_ed[:, 1]]]
_par = np.arange(len(co))


def _find(i):
    while _par[i] != i:
        _par[i] = _par[_par[i]]
        i = _par[i]
    return i


for a_, b_ in _ed:
    ra, rb = _find(a_), _find(b_)
    if ra != rb:
        _par[ra] = rb
_roots = np.array([_find(i) for i in range(len(co))])
_r, _c = np.unique(_roots[torso_m], return_counts=True)
_main = _r[np.argmax(_c)]
_n0 = int(torso_m.sum())
torso_m = torso_m & (_roots == _main)


def cross2(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def hull2d(p):
    p = np.unique(np.round(p, 5), axis=0)
    p = p[np.lexsort((p[:, 1], p[:, 0]))]

    def half(pts):
        h = []
        for q in pts:
            while len(h) >= 2 and cross2(h[-1] - h[-2], q - h[-2]) <= 0:
                h.pop()
            h.append(q)
        return h

    lo, up = half(p), half(p[::-1])
    return np.array(lo[:-1] + up[:-1])


def ray_hull(h, c, d):
    a = h - c
    e = np.roll(h, -1, 0) - h
    den = cross2(d[:, None, :], e[None, :, :])
    with np.errstate(divide="ignore", invalid="ignore"):
        t = cross2(a[None, :, :], e[None, :, :]) / den
        s = cross2(a[None, :, :], d[:, None, :]) / den
    ok = (np.abs(den) > 1e-12) & (s >= -1e-9) & (s <= 1 + 1e-9) & (t > 0)
    return np.where(ok, t, 0).max(1)


def gauss1d(a, sig, axis, wrap=False):
    if sig <= 0:
        return a
    r = max(1, int(3 * sig))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sig) ** 2)
    k /= k.sum()
    a = np.moveaxis(a, axis, 0)
    pad = np.concatenate([a[-r:], a, a[:r]]) if wrap else np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], r, 0)])
    out = sum(k[i] * pad[i: i + len(a)] for i in range(2 * r + 1))
    return np.moveaxis(out, 0, axis)


# ---------- Cortes horizontales del torso ----------
DZ = 0.004
NT = 360
PHI = np.linspace(0, 2 * np.pi, NT, endpoint=False)
DIRS = np.stack([np.sin(PHI), -np.cos(PHI)], 1)  # φ=0 adelante (-y), φ=π/2 hacia +x
zs = np.arange(0.45, 1.52, DZ)
AXILA = None
T = co[torso_m]
R0 = np.zeros((len(zs), NT))
CY = np.zeros(len(zs))
WID = np.zeros(len(zs))
FRONT = np.zeros(len(zs))
CENTER = np.zeros(len(zs), int)
HULLS = [None] * len(zs)
ARMS = co[(PART == 3)]
for i, z in enumerate(zs):
    s = T[np.abs(T[:, 2] - z) < 0.006][:, :2]
    if AXILA and z > AXILA:  # hombro: el deltoides entra en el contorno (como la hombrera)
        a_ = ARMS[np.abs(ARMS[:, 2] - z) < 0.006][:, :2]
        if len(a_):
            s = np.vstack([s, a_])
    if len(s) < 12:
        R0[i], CY[i] = (R0[i - 1], CY[i - 1]) if i else (0, 0)
        continue
    CY[i] = (s[:, 1].min() + s[:, 1].max()) / 2
    WID[i] = s[:, 0].max() - s[:, 0].min()
    FRONT[i] = -s[:, 1].min()
    CENTER[i] = (np.abs(s[:, 0]) < 0.012).sum()
    HULLS[i] = hull2d(s)

# ---------- Referencias del cuerpo ----------
def idx(z):
    return int(np.clip(round((z - zs[0]) / DZ), 0, len(zs) - 1))


below = [i for i in range(idx(0.55), idx(0.92)) if CENTER[i] == 0]
crotch = zs[max(below) + 1] if below else 0.76
ih = idx(crotch) + int(np.argmax(WID[idx(crotch): idx(crotch + 0.25)]))
hip = zs[ih]
iw = idx(hip + 0.05) + int(np.argmin(WID[idx(hip + 0.05): idx(hip + 0.35)]))
waist = zs[iw]
ib = idx(waist + 0.05) + int(np.argmax(FRONT[idx(waist + 0.05): idx(waist + 0.35)]))
bust = zs[ib]
top_c = [i for i in range(ib + 10, len(zs)) if 0 < WID[i] < P["ancho_cuello"]]  # escote: base del cuello
ztop = zs[top_c[0]] if top_c else 1.44
hem = ztop - P["largo"]  # largo de la prenda medido desde la nuca
zb = waist - P["boton"]
_nk = co[(np.abs(co[:, 2] - (ztop + 0.018)) < 0.006) & (PART == 0)]
NKW = float(np.abs(_nk[np.abs(_nk[:, 0]) < 0.09][:, 0]).max())  # medio ancho del cuello
if P["v_cuello"] <= 0:
    P["v_cuello"] = NKW + P["v_extra"] * ESC
log(f"cuello: medio ancho {NKW / ESC * 100:.1f} cm; V arriba {P['v_cuello'] / ESC * 100:.1f} cm")
zn = bust + P["muesca"] * (ztop - bust)  # punta de la solapa (muesca casi a la altura del hombro)
# Axila: debajo, el contorno es solo el torso; arriba se suma el hombro (deltoides).
AXILA = bust + P["axila"]
ARMS = co[(PART == 3)]
HULLS_A = [None] * len(zs)  # con el hombro (se mezcla de a poco sobre la axila)
for i, z in enumerate(zs):
    if z <= AXILA - 0.01 or WID[i] == 0:
        continue
    a_ = ARMS[np.abs(ARMS[:, 2] - z) < 0.006][:, :2]
    hs = []
    for sx in (1, -1):  # cada hombro por separado (unión de contornos, sin puentear el pecho)
        q = a_[a_[:, 0] * sx > 0]
        if len(q) >= 6:
            hs.append(hull2d(q))
    HULLS_A[i] = hs
log(f"axila {AXILA:.3f}; torso: {int(torso_m.sum())} vértices ({_n0 - int(torso_m.sum())} sueltos descartados)")
log(f"entrepierna {crotch:.3f}, cadera {hip:.3f}, cintura {waist:.3f}, busto {bust:.3f}, cuello {ztop:.3f}, bajo {hem:.3f}, solapa {zn:.3f}")

# ---------- Radio de la tela r(z, φ) ----------
i0, i1 = idx(hem - 0.01), idx(ztop)
Z = zs[i0: i1 + 1]
cy = CY[i0: i1 + 1].copy()
jh = ih - i0
# Centro fijo en todo el torso (así la caída se mide como líneas verticales de verdad);
# sobre la axila pasa suavemente al centro real (el cuello está más atrás).
cy_t = cy[idx(waist) - i0]
wax = np.clip((Z - AXILA) / 0.06, 0, 1)
cy = cy_t * (1 - wax) + gauss1d(cy, 4, 0) * wax
R = np.zeros((len(Z), NT))
last = None
for k in range(len(Z)):
    h = HULLS[i0 + k]
    if h is None:
        h = last
    last = h
    R[k] = ray_hull(h, np.array([0, cy[k]]), DIRS)
    ha = HULLS_A[i0 + k] if P["hombro"] else None
    if ha:
        wa = float(np.clip((Z[k] - (AXILA - 0.01)) / 0.05, 0, 1))
        wa = wa * wa * (3 - 2 * wa)
        ra = np.max([ray_hull(h_, np.array([0, cy[k]]), DIRS) for h_ in ha], axis=0)
        R[k] = R[k] + np.clip(ra - R[k], 0, None) * wa
# Hombrera: hombro estructurado. La línea del hombro va recta desde el cuello hasta la punta del
# hombro (un poco más afuera que el cuerpo) y ahí quiebra hacia la manga.
NOHAND = co[(PART != 1) & (co[:, 2] > AXILA)]
zz_ = np.arange(AXILA, ztop, 0.004)
tw_ = np.array([np.abs(NOHAND[np.abs(NOHAND[:, 2] - z) < 0.004][:, 0]).max() if (np.abs(NOHAND[:, 2] - z) < 0.004).any() else 0 for z in zz_])
ZSH = float(zz_[np.where(tw_ >= 0.88 * tw_.max())[0].max()])  # punta del hombro (acromion): lo más alto aún ancho
s_ = NOHAND[np.abs(NOHAND[:, 2] - ZSH) < 0.006]
WSH = float(np.abs(s_[:, 0]).max()) + P["hombrera"]
ZSH = ZSH + P["hombro_alto"]  # hombrera: la punta del hombro queda más alta (hombro cuadrado)
YSH = float(np.median(s_[np.abs(s_[:, 0]) > 0.1][:, 1]))
WNK = float(WID[idx(ztop)] / 2) + 0.006  # el escote abraza la base del cuello
log(f"hombro: punta a {ZSH:.3f} m, medio ancho con hombrera {WSH:.3f} m (cuello {WNK:.3f})")
for k in range(len(Z)):
    z = Z[k]
    if z < ZSH - P["pad_bajo"]:
        continue
    # la hombrera baja recta por el costado (hombro cuadrado: la manga cae vertical desde la punta)
    wpad = float(np.clip((z - (ZSH - P["pad_bajo"])) / 0.035, 0, 1))
    wpad = wpad * wpad * (3 - 2 * wpad)
    w = WSH + (WNK - WSH) * max(0.0, z - ZSH) / max(ztop - ZSH, 1e-3)
    th_ = 0.02 * (1 - 0.5 * float(np.clip((z - ZSH) / max(ztop - ZSH, 1e-3), 0, 1)))
    pad = np.array([[w, YSH - th_], [w, YSH + th_], [-w, YSH - th_], [-w, YSH + th_]])
    hb = HULLS[i0 + k] if HULLS[i0 + k] is not None else last
    rp = ray_hull(hull2d(np.vstack([hb, pad])), np.array([0, cy[k]]), DIRS)
    R[k] = R[k] + np.clip(rp - R[k], 0, None) * wpad
# Pendiente máxima al bajar: poca adelante y atrás (cae recta), más en los costados (entalle).
cph = np.cos(PHI)
slope = P["caida_costado"] + (P["caida_frente"] - P["caida_costado"]) * np.clip(cph, 0, 1) ** 2 + (P["caida_espalda"] - P["caida_costado"]) * np.clip(-cph, 0, 1) ** 2
for k in range(len(Z) - 2, -1, -1):
    R[k] = np.maximum(R[k], R[k + 1] - slope * DZ)
    if k < jh:
        R[k] = np.maximum(R[k], R[k + 1] + P["vuelo"])
# Envolvente suave: se alisa mucho y se vuelve a empujar por fuera del contorno, varias veces
# (sin quiebres horizontales donde empieza o termina una caída).
RH = R.copy()
RE = R.copy()
for _ in range(5):
    RE = gauss1d(gauss1d(RE, 3, 1, wrap=True), 7, 0)
    RE = np.maximum(RE, RH)
we = np.clip((AXILA - 0.02 - Z) / 0.04, 0, 1)[:, None]  # solo debajo de la axila (no en los hombros)
R = RE * we + RH * (1 - we)
# Hombros: la tela pasa por encima de los huecos entre el deltoides y la espalda/el pecho
# (envolvente en el ángulo), así no quedan bultos del brazo como en un maniquí sin hombrera.
if P["env_hombro"] > 0:
    RS_ = R.copy()
    for _ in range(4):
        RS_ = np.maximum(gauss1d(RS_, P["env_hombro"], 1, wrap=True), R)
    wsh_ = np.clip((Z - (AXILA - 0.05)) / 0.04, 0, 1)[:, None]
    R = RS_ * wsh_ + R * (1 - wsh_)
R = gauss1d(gauss1d(R, 2, 1, wrap=True), 3, 0)
R = R + P["holgura"] - (P["holgura"] - 0.015) * wax[:, None]  # hombro más justo


def rz(z, phi):
    """Radio de la tela (interpolado) en altura z y ángulo phi (arrays)."""
    fz = np.clip((np.asarray(z) - Z[0]) / DZ, 0, len(Z) - 1.001)
    z0 = np.floor(fz).astype(int)
    tz = fz - z0
    fp = (np.mod(phi, 2 * np.pi)) / (2 * np.pi) * NT
    p0 = np.floor(fp).astype(int) % NT
    tp = fp - np.floor(fp)
    p1 = (p0 + 1) % NT
    r = (R[z0, p0] * (1 - tz) * (1 - tp) + R[z0, p1] * (1 - tz) * tp + R[z0 + 1, p0] * tz * (1 - tp) + R[z0 + 1, p1] * tz * tp)
    c = cy[z0] * (1 - tz) + cy[z0 + 1] * tz
    return r, c


def pt0(z, phi):
    z = np.asarray(z, float)
    phi = np.asarray(phi, float)
    r, c = rz(z, phi)
    return np.stack([r * np.sin(phi), c - r * np.cos(phi), z * np.ones_like(r)], -1)


def pt(z, phi):
    """Superficie de la tela. La holgura radial no separa la tela donde la superficie es casi
    horizontal (arriba de los hombros): ahí se suma holgura a lo largo de la normal."""
    p = pt0(z, phi)
    a = pt0(z, phi + 0.03) - pt0(z, phi - 0.03)  # pasos amplios: normal suave (sin bultos)
    b = pt0(np.asarray(z) + 0.012, phi) - pt0(np.asarray(z) - 0.012, phi)
    n = np.cross(a, b)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    rad = np.stack([np.sin(phi), -np.cos(phi), 0 * np.asarray(phi, float)], -1)
    sgn = np.sign((n * rad).sum(-1, keepdims=True))
    sgn[sgn == 0] = 1
    n = n * sgn
    return p + n * (0.012 * np.abs(n[..., 2:3]))


def nrm(z, phi):
    e = 1e-3
    a = pt(z, phi + e) - pt(z, phi - e)
    b = pt(z + e, phi) - pt(z - e, phi)
    n = np.cross(a, b)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    r, c = rz(z, phi)
    rad = np.stack([np.sin(phi), -np.cos(phi), 0 * phi], -1)
    sgn = np.sign((n * rad).sum(-1, keepdims=True))
    sgn[sgn == 0] = 1
    return n * sgn


def ptn(z, phi, off):
    return pt(z, phi) + off * nrm(z, phi)


def phi_of_x(z, x):
    """Ángulo del lado +x delantero donde la tela pasa por esa x."""
    f = np.linspace(0, np.pi / 2, 400)
    xs = pt(np.full_like(f, z), f)[:, 0]
    return float(np.interp(x, xs, f))


def hw(z):  # medio ancho de la abertura: V arriba del botón, y los delanteros se separan un poco abajo
    if z >= zb:
        return P["v_cuello"] * (z - zb) / (ztop - zb)
    z0 = hem + 0.07  # esquinas redondeadas en el bajo (los delanteros se abren en curva)
    if z >= z0:
        return 0.0
    t = (z0 - z) / (z0 - hem)
    return P["abre_bajo"] * (1 - np.sqrt(max(0.0, 1 - t * t)))


# ---------- Utilidades de malla ----------
MATS = {}


def mat(name, rgb, rough=0.6):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.diffuse_color = (*rgb, 1)
        m.roughness = rough
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*rgb, 1)
            bsdf.inputs["Roughness"].default_value = rough
            if name == "Dorado":
                bsdf.inputs["Metallic"].default_value = 1.0
        MATS[name] = m
    return MATS[name]


def grid_obj(name, V, material, close_u=False, thick=0.0):
    """V: (filas, columnas, 3). Une filas consecutivas; close_u cierra las columnas en anillo."""
    nr, nc, _ = V.shape
    verts = V.reshape(-1, 3).tolist()
    faces = []
    ncol = nc if close_u else nc - 1
    for i in range(nr - 1):
        for j in range(ncol):
            j1 = (j + 1) % nc
            faces.append((i * nc + j, i * nc + j1, (i + 1) * nc + j1, (i + 1) * nc + j))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(material)
    if thick:
        sol = ob.modifiers.new("grosor", "SOLIDIFY")
        sol.thickness = thick
        sol.offset = -1
        sol.use_even_offset = False  # (con "even" las esquinas finas dan picos)
    return ob


BLACK = (0.35, 0.35, 0.37) if P["gris"] else (0.045, 0.045, 0.05)
m_bl = mat("Blazer", BLACK, 0.7)

# ---------- Cuerpo del blazer (abierto en V arriba del botón) ----------
NC = int(P["nc"])  # columnas de la tela (fino: las costuras salen como líneas nítidas)
rows = np.arange(Z[0] + 0.01, ztop + 1e-9, DZ)
rows[0] = hem
V = np.zeros((len(rows), NC + 1, 3))
for i, z in enumerate(rows):
    pe = phi_of_x(z, hw(z)) if hw(z) > 1e-4 else 0.0
    ph = pe + (2 * np.pi - 2 * pe) * np.arange(NC + 1) / NC
    V[i] = pt(np.full(NC + 1, z), ph)
# Alisado de la tela (quita bultos), conservando bordes y bajo; luego nunca dentro del cuerpo.
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

log("nan en la tela:", int(np.isnan(V).sum()))
V0 = V.copy()
for _ in range(3):
    V = gauss1d(gauss1d(V, 2.5, 0), 2.0, 1)
    V[0], V[-1], V[:, 0], V[:, -1] = V0[0], V0[-1], V0[:, 0], V0[:, -1]
bvh = BVHTree.FromPolygons([Vector(v) for v in co], [list(p.vertices) for p in body.data.polygons])
# solo el torso (si se empuja la tela contra el brazo quedan dientes en la sisa)
bvh_t = BVHTree.FromPolygons([Vector(v) for v in co], [list(p.vertices) for p in body.data.polygons if all(torso_m[list(p.vertices)])])
# Se mide cuánto falta para quedar 8 mm por fuera del cuerpo y se empuja por la normal de la
# propia tela con ese campo suavizado (pegar cada punto al cuerpo dejaba picos en los pliegues,
# p. ej. la ingle).
for _it in range(2):
    flat = V.reshape(-1, 3)
    need = np.zeros(len(flat))
    for k in range(len(flat)):
        loc, n_, _, d = bvh_t.find_nearest(Vector(flat[k]))
        if loc is None:
            continue
        out_ = (Vector(flat[k]) - loc).dot(n_)
        near_arm = flat[k][2] > AXILA - 0.06 and abs(flat[k][0]) > 0.11  # unión con la manga: no se empuja
        if d < 0.03 and out_ < 0.008 and not near_arm:
            need[k] = 0.008 - out_
    need = need.reshape(V.shape[:2])
    # filas cada 4 mm, columnas cada ~1,3 mm: el filtro es parejo sobre la tela (si en columnas
    # alisa poco, la tela copia las facetas del maniquí y quedan rayas en los hombros)
    nd = need.copy()
    for dy in range(-2, 3):
        for dx in range(-8, 9):
            nd = np.maximum(nd, np.roll(np.roll(need, dy, 0), dx, 1))
    need = gauss1d(gauss1d(nd, 2.5, 0), 8.0, 1)
    du = np.gradient(V, axis=1)
    dv = np.gradient(V, axis=0)
    nv_ = np.cross(du, dv)
    nv_ /= np.linalg.norm(nv_, axis=-1, keepdims=True) + 1e-12
    rad_ = V.copy()
    rad_[..., 2] = 0
    rad_[..., 1] -= cy_t
    nv_ *= np.where((nv_ * rad_).sum(-1, keepdims=True) < 0, -1.0, 1.0)
    V = V + nv_ * need[..., None]
    log(f"empuje fuera del cuerpo (pasada {_it + 1}): máx {need.max() * 1000:.1f} mm")
# Costuras como en la hoja (posición = fracción del medio ancho de la tela en esa altura):
#  espalda: costura central recta + princesa que nace en la sisa, entra a la cintura y abre
#           hacia el bajo; delante: princesa desde la sisa sobre el busto hasta el bolsillo y
#           sigue debajo de la tapa hasta el bajo.
zp1 = waist - P["tapa_bajo"]  # parte de arriba de las tapas de los bolsillos
zp0 = zp1 - P["tapa_alto"]
_row = pt(np.full(361, zp1), np.linspace(0, np.pi / 2 + 0.6, 361))
_hz = float(np.abs(_row[:, 0]).max())
_arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(_row, axis=0), axis=1))]
_xo = 0.87 * _hz  # el extremo de afuera llega a la costura lateral
_ko = int(np.argmin(np.abs(_row[:, 0] - _xo)))
# Maniquíes de exhibición (más delgados que una talla real): la tapa ocupa la misma parte del
# delantero que en la hoja (del 42 % al 87 % del medio ancho); se registra su medida real.
FLAP = (0.42, 0.87)
_ki = int(np.argmin(np.abs(_row[:, 0] - FLAP[0] * _hz)))
log(f"tapas de bolsillo: {(_arc[_ko] - _arc[_ki]) / ESC * 100:.1f} x {P['tapa_alto'] / ESC * 100:.0f} cm sobre la tela")


def ctrl(z, pts):
    zz = np.array([q[0] for q in pts])
    ff = np.array([q[1] for q in pts])
    o = np.argsort(zz)
    return float(np.interp(z, zz[o], ff[o]))


# Costuras según el plano técnico (mila-negro-plano.png) y la hoja (posición = fracción del medio
# ancho de la tela en esa altura, vista de frente/espalda):
#  espalda: costura central recta (con abertura y pespunte en diagonal arriba) + costuras de
#           espalda que nacen en la sisa, entran a la cintura y abren hacia el bajo.
#  delante: pinza desde debajo del busto que entra en la tapa del bolsillo; costura lateral desde
#           la sisa hasta el bajo (pasa por el extremo de afuera de la tapa).
#  hombro: costura de hombro (cuello -> punta del hombro).  bajo: pespunte a 1,5 cm.
ZBP = AXILA + 0.015  # la costura de espalda nace en la sisa (más arriba el deltoides entra al contorno y la línea queda a trazos)
BACK_P = [(hem, 0.6), (hip, 0.47), (waist, 0.43), (bust, 0.6), (ZBP, 0.86)]
DART_P = [(zp1, 0.5), (waist, 0.46), (bust - 0.03, 0.55)]
SIDE_P = [(hem, 0.86), (zp0, 0.84), (zp1, 0.84), (waist, 0.84), (bust, 0.9), (AXILA, 0.93)]
ZVENT = hem + P["vent"]
SEAMW, SEAMD = 0.0016, 0.001  # costuras: líneas finas y nítidas
# Sisa de manga montada (como en la hoja de hombros): vista de frente/espalda es una línea casi
# vertical que baja desde la punta del hombro (adentro de la cabeza de la manga) hasta la axila.
_ta = [HULLS[idx(z_)] for z_ in (AXILA - 0.03, AXILA - 0.02, AXILA - 0.01)]
XA = float(np.mean([np.abs(h_[:, 0]).max() for h_ in _ta if h_ is not None]))  # costado del torso en la axila
XT = WSH - P["sisa_dentro"] * ESC  # arriba: un poco adentro de la punta del hombro (afuera va la cabeza de la manga)


def x_sisa(z):
    t_ = float(np.clip((ZSH - z) / (ZSH - AXILA + 0.03), 0, 1))
    return XT - (XT - XA) * t_ ** 2


# Hombro de sastre: el cuerpo termina en la sisa. Arriba de la axila, lo que queda afuera de la
# línea de la sisa se recorta (queda una pared plana escondida); la forma completa del hombro con
# hombrera (V_FULL) es el molde sobre el que se apoya la cabeza de la manga.
V_FULL = V.copy()
if P["sisa_corte"]:
    for i_, z_ in enumerate(rows):
        if z_ > AXILA - 0.03:
            xs_ = x_sisa(z_) + 0.004
            m_ = np.abs(V[i_, :, 0]) > xs_
            V[i_, m_, 0] = np.sign(V[i_, m_, 0]) * xs_

_half = np.array([np.abs(V[i_, :, 0]).max() for i_ in range(len(rows))])
# medio ancho alisado entre filas: arriba de la axila el deltoides entra de golpe en el contorno y
# las costuras (fracción del medio ancho) saltarían de fila en fila (quedaban a trazos)
_half = gauss1d(_half, 5.0, 0)
BACK_P[-1] = (ZBP, x_sisa(ZBP) / float(_half[int(np.argmin(np.abs(rows - ZBP)))]))  # nace en la sisa
log(f"sisa: punta {XT / ESC * 100:.1f} cm, axila {XA / ESC * 100:.1f} cm del centro")
for i, z in enumerate(rows):
    pe = phi_of_x(z, hw(z)) if hw(z) > 1e-4 else 0.0
    ph = pe + (2 * np.pi - 2 * pe) * np.arange(NC + 1) / NC
    xs_ = V[i, :, 0]
    x = np.abs(xs_)
    half = x.max()
    cph = np.cos(ph)
    front = np.clip((cph - 0.05) / 0.2, 0, 1)
    back = np.clip((-cph - 0.05) / 0.2, 0, 1)
    g = np.zeros(NC + 1)
    # ancho de la línea medido sobre la tela (donde la tela va de canto respecto de x, la
    # gaussiana en x se estiraría y quedarían franjas)
    _ds = np.linalg.norm(np.gradient(V[i], axis=0), axis=1) + 1e-12
    NRM_ = nrm(np.full(NC + 1, z), ph)
    # donde la tela es casi horizontal (arriba del hombro) las filas quedan lejos entre sí sobre la
    # tela y una línea se vería a trazos: ahí no se marcan costuras
    steep = np.clip((0.8 - np.abs(NRM_[:, 2])) / 0.25, 0, 1)
    dxds = np.clip(np.abs(np.gradient(V[i, :, 0])) / _ds, 0.12, 1.0)

    def line(mask, CP, w=SEAMW):
        """Costura x = f(z) (fracción del medio ancho): el ancho en x considera la inclinación
        de la línea, así las filas se unen y no queda a trazos donde la costura va en diagonal."""
        def fz(zz):
            return ctrl(zz, CP) * float(np.interp(zz, rows, _half))
        slope = (fz(z + 0.003) - fz(z - 0.003)) / 0.006 * DZ / 0.004
        return mask * np.exp(-(((x - fz(z)) / (w * np.sqrt(dxds ** 2 + slope ** 2))) ** 2))

    # espalda
    g = np.maximum(g, back * np.exp(-((x / SEAMW) ** 2)))
    if z < ZBP:
        fade = float(np.clip((ZBP - z) / 0.012, 0, 1))
        g = np.maximum(g, line(back * fade, BACK_P))
    # pinza delantera (debajo del busto hasta la tapa del bolsillo)
    if zp1 + 0.003 < z < bust - 0.03:
        fade = float(np.clip((bust - 0.03 - z) / 0.03, 0, 1))  # la pinza termina en punta
        g = np.maximum(g, line(front * fade, DART_P))
    # costura lateral delantera (de la sisa al bajo; tapada por la tapa del bolsillo)
    if z < AXILA and not (zp0 - 0.004 < z < zp1 + 0.004):
        g = np.maximum(g, line(front, SIDE_P))
    # sisa: costura de la manga vista de frente y de espalda (de la punta del hombro a la axila)
    if z > AXILA - 0.03 and not P["cabeza"]:  # con cabeza de manga, la costura es su borde
        fs = float(np.clip((z - AXILA + 0.03) / 0.015, 0, 1))
        g = np.maximum(g, fs * steep * np.exp(-(((x - x_sisa(z)) / (SEAMW * dxds)) ** 2)))
    # costura de hombro: del cuello a la punta del hombro (arriba de la sisa, en el costado)
    if z > AXILA + 0.03:
        sh_ = np.exp(-((cph / 0.035) ** 2)) * float(np.clip((z - AXILA - 0.03) / 0.02, 0, 1))
        g = np.maximum(g, sh_ * steep)
    if z < zb:  # borde delantero (cruce de los delanteros) debajo del botón
        g = np.maximum(g, (cph > 0.9) * np.exp(-(((xs_ - 0.006) / SEAMW) ** 2)))
    # pespunte del bajo (más fino)
    g = np.maximum(g, 0.5 * np.exp(-(((z - hem - 0.015) / 0.0012) ** 2)))
    if z < ZVENT:  # abertura trasera: el lado izquierdo monta sobre el derecho (borde con sombra)
        ov = back * (xs_ > 0) * np.clip(1 - xs_ / 0.02, 0, 1) ** 0.7 * float(np.clip((ZVENT - z) / 0.03, 0, 1))
        V[i] += nrm(np.full(NC + 1, z), ph) * (0.004 * ov)[:, None]
    dz_ = z - (ZVENT - 0.012)
    if -0.004 < dz_ < 0.016:  # remate en diagonal (sobre el lado izquierdo, como en el plano)
        xd = -dz_ * 1.6  # sube hacia el centro
        g = np.maximum(g, back * (xs_ > 0) * (x < 0.026) * np.exp(-(((x - xd) / SEAMW) ** 2)))
    V[i] -= NRM_ * (SEAMD * P["surcos"] * g)[:, None]
shell = grid_obj("Blazer", V, m_bl, thick=0.003)


def perim_row(z):
    i = int(np.argmin(np.abs(rows - z)))
    q = V[i, :, :2]
    q = np.vstack([q, q[:1]])
    return float(np.linalg.norm(np.diff(q, axis=0), axis=1).sum()) / ESC


log(f"prenda (cm reales): busto {perim_row(bust) * 100:.0f}, cintura {perim_row(waist) * 100:.0f}, cadera {perim_row(hip) * 100:.0f}, largo nuca-bajo {(ztop - hem) / ESC * 100:.0f}, altura del maniquí {H_REAL * 100:.0f}")

# ---------- Solapas ----------
# Muesca como en la hoja: la solapa termina arriba en punta (vértice de afuera); su borde de arriba
# sube hacia adentro hasta la muesca, y de ahí la costura del cuello (línea de la muesca al cuello)
# va en diagonal hasta el costado del cuello. El cuello se cose sobre esa línea.
DN = 0.015 * ESC  # alto del vértice de la solapa a la muesca
GF = P["muesca_f"]  # la muesca queda a esta fracción del ancho de la solapa


def gorge(z):
    """Distancia (m) del borde de la V a la costura del cuello."""
    z1 = zn + DN
    if z <= z1:
        return GF * P["solapa"]
    return GF * P["solapa"] * max(0.0, 1 - (z - z1) / max(ztop - z1, 1e-3))


def lapel_w(z):
    if z <= zn:
        return P["solapa"] * max(0.0, (z - zb) / (zn - zb))
    if z <= zn + DN:  # borde de arriba de la solapa: del vértice sube hacia adentro hasta la muesca
        return P["solapa"] * (1 - (1 - GF) * (z - zn) / DN)
    return gorge(z)


CW = 0.034  # ancho del cuello delante (sobre el borde de la V, hasta la nuca)


def band(name, z0, z1, wfun, n=60):
    rows_ = np.linspace(z0, z1, n)
    for sx in (1, -1):
        L = np.zeros((n, 10, 3))
        for i, z in enumerate(rows_):
            a = phi_of_x(z, hw(z))
            b = phi_of_x(z, hw(z) + wfun(z))
            w_ = max(b - a, 1e-6)
            ph = a + w_ * np.array([0, 0.06, 0.12, 0.3, 0.5, 0.7, 0.85, 0.94, 0.97, 1.0]) if wfun(z) > 0.025 else np.linspace(a, b, 10)
            if sx < 0:
                ph = 2 * np.pi - ph
            L[i] = ptn(np.full(10, z), ph, 0.004)
        # pespunte: una línea hundida a ~5 mm del borde exterior y del borde del escote
        for c_ in (1, 8):
            nn_ = np.cross(L[:, min(c_ + 1, 9)] - L[:, max(c_ - 1, 0)], np.gradient(L[:, c_], axis=0))
            nn_ /= np.linalg.norm(nn_, axis=1, keepdims=True) + 1e-12
            outw = L[:, c_] - np.array([0, CY[idx(zb)], 0])
            nn_ *= np.sign((nn_ * outw).sum(1, keepdims=True))
            L[:, c_] -= nn_ * 0.0008
        grid_obj(f"{name}{'D' if sx > 0 else 'I'}", L, m_bl, thick=0.002)


def lapel_roll(n=160):
    """Solapa con su doblez: en el borde de la V la tela da la vuelta (borde redondeado que se
    levanta) y la solapa queda apoyada sobre el delantero, más levantada cerca del doblez y más
    arriba (el quiebre crece desde el botón hasta la muesca)."""
    rows_ = np.linspace(zb + 0.004, ztop - 0.002, n)
    nf, nu = 7, 14
    for sx in (1, -1):
        L = np.zeros((n, nf + nu, 3))
        for i, z in enumerate(rows_):
            a = phi_of_x(z, hw(z))
            b = phi_of_x(z, hw(z) + lapel_w(z))
            tz = float(np.clip((z - zb) / max(zn - zb, 1e-3), 0, 1))
            h = P["roll"] * tz ** 0.7 * min(1.0, lapel_w(z) / (0.03 * ESC))  # arriba, donde la solapa se angosta, el doblez también
            off_top = 0.004 + h
            ph_e = a if sx > 0 else 2 * np.pi - a
            P0 = pt(np.array([z]), np.array([ph_e]))[0]
            n0 = nrm(np.array([z]), np.array([ph_e]))[0]
            e = P0 - pt(np.array([z]), np.array([ph_e + (-0.01 if sx > 0 else 0.01)]))[0]
            e -= n0 * (e @ n0)
            e = -e / (np.linalg.norm(e) + 1e-12)  # hacia la abertura
            rf = off_top / 2
            for k, th in enumerate(np.linspace(-np.pi / 2, np.pi / 2, nf)):
                L[i, k] = P0 + n0 * (rf + rf * np.sin(th)) + e * (0.8 * rf * np.cos(th))
            u = np.linspace(0.04, 1.0, nu)
            ph = a + (b - a) * u
            if sx < 0:
                ph = 2 * np.pi - ph
            offs = 0.004 + h * (1 - u) ** 1.5
            base = pt(np.full(nu, z), ph)
            nn_ = nrm(np.full(nu, z), ph)
            L[i, nf:] = base + nn_ * offs[:, None]
            # pespunte a ~5 mm del borde de afuera
            L[i, nf + nu - 2] -= nn_[-2] * 0.0008
        # el doblez y el arranque de la solapa se alisan entre filas: donde el ancho cambia de golpe
        # (en la muesca) quedaba una arruguita en el borde del doblez
        L[:, : nf + 4] = gauss1d(L[:, : nf + 4], 2.0, 0)
        grid_obj(f"Solapa{'D' if sx > 0 else 'I'}", L, m_bl, thick=0.002)


lapel_roll()


# ---------- Cuello de sastre (una sola pieza): sigue el escote desde la muesca, sube por el borde
# de la V, rodea la nuca y baja del otro lado. Atrás tiene pie (sube pegado al cuello) y caída
# que dobla sobre la tela; adelante es una hoja plana que sale hacia el hombro. ----------
shell_bvh = BVHTree.FromPolygons([Vector(v) for v in V.reshape(-1, 3)], [(i * (NC + 1) + j, i * (NC + 1) + j + 1, (i + 1) * (NC + 1) + j + 1, (i + 1) * (NC + 1) + j) for i in range(len(rows) - 1) for j in range(NC)])
zneck = ztop + 0.018
neckpts = co[(np.abs(co[:, 2] - zneck) < 0.006) & (PART == 0)][:, :2]
neckpts = neckpts[np.abs(neckpts[:, 0]) < 0.09]
ncy = (neckpts[:, 1].min() + neckpts[:, 1].max()) / 2
nh = hull2d(neckpts)
zc0 = zn + DN  # el cuello empieza en la muesca y sube por la costura del cuello
neck_l = [(z, phi_of_x(z, hw(z) + gorge(z))) for z in np.linspace(zc0, ztop, 25)]
pe_top = neck_l[-1][1]
neck_l += [(ztop, ph) for ph in np.linspace(pe_top, np.pi, 40)[1:]]
neck_r = [(z, 2 * np.pi - ph) for z, ph in neck_l[::-1]][1:]
NL = np.array(neck_l + neck_r)
N3 = np.array([pt(np.array([z]), np.array([ph]))[0] for z, ph in NL])
# esquina entre la V y la nuca redondeada (se alisa la curva y se vuelve a apoyar en la tela)
N3 = gauss1d(N3, 3, 0)
N3 = np.array([np.array(shell_bvh.find_nearest(Vector(q))[0]) for q in N3])
DPH = np.array([min(ph - pe_top, 2 * np.pi - pe_top - ph) if abs(z - ztop) < 1e-9 else -0.1 for z, ph in NL])
DPH = gauss1d(DPH[:, None], 3, 0)[:, 0]
arcN = np.r_[0, np.cumsum(np.linalg.norm(np.diff(N3, axis=0), axis=1))]
TN = np.gradient(N3, arcN, axis=0)
TN /= np.linalg.norm(TN, axis=1, keepdims=True)
nc_ = len(N3)
# Dirección "hacia afuera del cuello" sobre la tela, perpendicular al escote: atrás baja por la
# espalda, en los costados sale hacia la punta del hombro y adelante baja por el pecho.
NN, BK, OO = [], [], []
for j in range(nc_):
    z, ph = NL[j]
    loc, n_, _, _ = shell_bvh.find_nearest(Vector(N3[j]))
    n_ = np.array(n_)
    dh = np.array([N3[j][0], N3[j][1] - ncy, 0.0])
    dh /= np.linalg.norm(dh) + 1e-12
    if n_ @ dh < 0:
        n_ = -n_
    o = np.cross(n_, TN[j])
    # hacia afuera del cuello: el paso por o aleja el punto del eje del cuello (atrás baja por la
    # espalda, a los costados sale al hombro, adelante sale hacia afuera y arriba de la costura)
    c_ = np.array([0.0, ncy])
    if np.linalg.norm(N3[j][:2] + 0.01 * o[:2] - c_) < np.linalg.norm(N3[j][:2] - c_):
        o = -o
    bk = float(np.clip((DPH[j] - 0.3) / 1.9, 0, 1))  # 0 adelante, 1 en la nuca (los costados, a medias)
    NN.append(n_)
    BK.append(bk * bk * (3 - 2 * bk))
    OO.append(o)
OO = gauss1d(np.array(OO), 5, 0)
OO /= np.linalg.norm(OO, axis=1, keepdims=True)
NN = gauss1d(np.array(NN), 3, 0)
NN /= np.linalg.norm(NN, axis=1, keepdims=True)
BK = np.array(BK)
UP = np.clip((DPH - P["up_ini"]) / P["up_rango"], 0, 1)
UP = UP * UP * (3 - 2 * UP)


def on_shell(q, off):
    lq, nq, _, _ = shell_bvh.find_nearest(Vector(q))
    nq = np.array(nq)
    if nq @ (np.array(q) - np.array([0, ncy, np.array(q)[2]])) < 0:
        nq = -nq
    return np.array(lq) + nq * off


# Pieza del cuello: pie (sube pegado al cuello, más alto atrás) que dobla en la línea de quiebre y
# caída que baja sobre la tela y tapa el pie; borde de afuera continuo de muesca a muesca.
NS = 12
cols = []
for j in range(nc_):
    z, ph = NL[j]
    n_, bk, o = NN[j], BK[j], OO[j]
    # línea de quiebre como en la hoja: baja adelante (en la V el cuello queda plano sobre la
    # solapa) y sube rápido hacia el costado y la nuca, pegada al cuello
    up = UP[j]
    hs = P["pie_cuello"] * up  # alto del pie
    Lf = P["caida_cuello"] * (1.0 - 0.1 * bk)  # ancho de la caída (adelante la hoja del cuello es más ancha) (sobre la tela)
    dvec = np.array([np.sin(ph), -np.cos(ph)])
    rn = ray_hull(nh, np.array([0, ncy]), dvec[None, :])[0]
    neck_top = np.array([(rn + 0.004) * dvec[0], ncy + (rn + 0.004) * dvec[1], ztop + hs])
    # el pie nace pegado al cuello (no en el borde de la tela, que a los costados queda más
    # afuera): sube recto junto al cuello y la caída tapa el borde de la tela
    neck_base = np.array([(rn + 0.003) * dvec[0], ncy + (rn + 0.003) * dvec[1], min(N3[j][2], ztop) - 0.004])
    # el pie va cosido al escote de la tela (sin túnel entre cuello y tela) y sube hasta el cuello
    base = N3[j] - n_ * 0.002 + P["pie_base"] * up * (neck_base - N3[j])
    top = (1 - up) * (N3[j] + n_ * 0.004) + up * neck_top  # adelante el pie casi no se nota
    out_h = np.array([dvec[0], dvec[1], 0.0])
    fdir = (1 - up) * n_ + up * out_h
    fold = top + fdir / (np.linalg.norm(fdir) + 1e-12) * 0.004
    gap = float(np.linalg.norm((N3[j] - neck_base)[:2])) * up
    dfall = max(Lf - hs - 0.5 * gap, 0.012 * ESC)  # la caída (desde el quiebre) tapa el pie y el borde de la tela
    # punta del cuello: en el primer tramo (junto a la muesca) la caída se acorta en diagonal
    ac = min(arcN[j], arcN[-1] - arcN[j]) / ESC
    dfall *= float(np.clip(0.8 + 0.2 * ac / 0.02, 0.8, 1.0))
    edge = on_shell(N3[j] + o * dfall, 0.004)
    ctrl_ = on_shell(N3[j] + o * (0.15 * dfall), 0.0035) + n_ * 0.002
    sec = [base, 0.5 * (base + top) - (1 - up) * n_ * 0.0006, top, fold]
    for t in np.linspace(0.12, 1.0, NS - 4):
        q = (1 - t) ** 2 * fold + 2 * (1 - t) * t * ctrl_ + t * t * edge
        sec.append(on_shell(q, 0.0) if False else q)
    cols.append(np.array(sec))
CRg = np.stack(cols, 1)  # (secciones, columnas, 3)
CRg = gauss1d(CRg, 3.0, 1)
# la caída se alisa más hacia su borde (donde la costura del cuello dobla hacia la nuca el borde
# de afuera no debe plegarse)
for k_ in range(4, NS):
    CRg[k_] = gauss1d(CRg[k_], 3.0 + 7.0 * (k_ - 4) / (NS - 5), 0)
# el borde de la caída queda apoyado en la tela (el alisado lo despega y se ve luz por debajo)
for k_ in range(NS - 3, NS):
    off_ = 0.003 + 0.0015 * (NS - 1 - k_)
    w_ = 1.0 - 0.35 * (NS - 1 - k_)
    CRg[k_] = np.array([w_ * on_shell(q, off_) + (1 - w_) * q for q in CRg[k_]])
# nunca dentro de la tela (solo la caída: el pie va pegado al cuello, por encima de la tela)
flatc = CRg[4:].reshape(-1, 3)
for k in range(len(flatc)):
    lq, nq, _, _ = shell_bvh.find_nearest(Vector(flatc[k]))
    nq = np.array(nq)
    if nq @ (flatc[k] - np.array([0, ncy, flatc[k][2]])) < 0:
        nq = -nq
    dd_ = (flatc[k] - np.array(lq)) @ nq
    if dd_ < 0.003:
        flatc[k] = flatc[k] + nq * (0.003 - dd_)
CRg[4:] = flatc.reshape(CRg[4:].shape)
if P.get("debug_cuello"):
    for j_ in (0, 3, 6, 12, 18, 24, 30, 45, 64):
        log(f"cuello col {j_}: N3 {np.round(N3[j_] / ESC, 3)} o {np.round(OO[j_], 2)} UP {UP[j_]:.2f} borde {np.round(CRg[-1, j_] / ESC, 3)} base {np.round(CRg[0, j_] / ESC, 3)}")
    log(f"zn {zn / ESC:.3f} zc0 {zc0 / ESC:.3f} ztop {ztop / ESC:.3f} hw(zc0) {hw(zc0) / ESC:.3f} gorge {gorge(zc0) / ESC:.3f} lapel_w(zn) {lapel_w(zn) / ESC:.3f}")
grid_obj("Cuello", CRg, m_bl, thick=0.0015)

# ---------- Bolsillos con tapa (como en la hoja): tapa fina con esquinas de abajo redondeadas,
# ribete arriba; y bolsillo de pecho (vivo) a la izquierda ----------
def patch(name, z0, z1, f0, f1, off, thick, corner=0.0, nu=24, nv=12, tilt=0.0):
    """Pieza que sigue la tela: alto z0..z1, ancho f0..f1 (fracción del medio ancho), lado +x y -x.
    corner: radio (m) de las esquinas de abajo; tilt: sube el lado exterior (m)."""
    for sx in (1, -1):
        F = np.zeros((nv, nu, 3))
        for a_, v in enumerate(np.linspace(0, 1, nv)):
            z = z0 + (z1 - z0) * v
            hrow = np.abs(pt(np.full(181, z), np.linspace(0, np.pi, 181))[:, 0]).max()
            xa, xb = f0 * hrow, f1 * hrow
            d = (z - z0)
            if corner and d < corner:
                cut = corner - np.sqrt(max(0.0, corner ** 2 - (corner - d) ** 2))
                xa, xb = xa + cut, xb - cut
            xs_ = np.linspace(xa, xb, nu)
            zz = z + tilt * (xs_ - f0 * hrow) / max((f1 - f0) * hrow, 1e-6)
            ph = np.array([phi_of_x(zq, xq) for zq, xq in zip(zz, xs_)])
            if sx < 0:
                ph = 2 * np.pi - ph
            F[a_] = np.array([on_shell(q_, off) for q_ in pt(zz, ph)])  # sobre la tela real
        grid_obj(f"{name}{'D' if sx > 0 else 'I'}", F, m_bl, thick=thick)


patch("TapaBolsillo", zp0, zp1, FLAP[0], FLAP[1], 0.005, 0.0025, corner=0.012)
patch("RibeteBolsillo", zp1 + 0.001, zp1 + 0.006, FLAP[0], FLAP[1], 0.0022, 0.001, nv=3)
# bolsillo de pecho: solo del lado izquierdo de quien lo viste (+x)
_patch_sides = (1,)
zbw = bust + 0.05
F = np.zeros((3, 16, 3))
for a_, v in enumerate(np.linspace(0, 1, 3)):
    z = zbw + 0.022 * ESC * v
    hrow = np.abs(pt(np.full(181, z), np.linspace(0, np.pi, 181))[:, 0]).max()
    xs_ = np.linspace(0.5 * hrow, 0.5 * hrow + 0.11 * ESC, 16)
    zz = z + 0.008 * (xs_ - xs_[0]) / (xs_[-1] - xs_[0])
    ph = np.array([phi_of_x(zq, xq) for zq, xq in zip(zz, xs_)])
    F[a_] = np.array([on_shell(q_, 0.0007) for q_ in pt(zz, ph)])
grid_obj("BolsilloPecho", F, m_bl, thick=0.0005)

# ---------- Mangas ----------
shell_bvh = BVHTree.FromPolygons([Vector(v) for v in V.reshape(-1, 3)], [(i * (NC + 1) + j, i * (NC + 1) + j + 1, (i + 1) * (NC + 1) + j + 1, (i + 1) * (NC + 1) + j) for i in range(len(rows) - 1) for j in range(NC)])
full_bvh = BVHTree.FromPolygons([Vector(v) for v in V_FULL.reshape(-1, 3)], [(i * (NC + 1) + j, i * (NC + 1) + j + 1, (i + 1) * (NC + 1) + j + 1, (i + 1) * (NC + 1) + j) for i in range(len(rows) - 1) for j in range(NC)])
NA, NR = 96, 90
ANG = np.linspace(0, 2 * np.pi, NA, endpoint=False)
ADIR = np.stack([np.cos(ANG), np.sin(ANG)], 1)
sleeve_info = {}
for sx in (1, -1):
    arm = co[(PART == 3) & (co[:, 0] * sx > 0)]
    # para el contorno de la manga: brazo y también el hombro (deltoides etiquetado como torso)
    armx = co[(PART != 1) & (co[:, 0] * sx > 0.12) & (co[:, 2] > 0.9)]
    hand = co[np.isin(PART, (1, 2)) & (co[:, 0] * sx > 0.12) & (co[:, 2] > 0.5) & (co[:, 2] < 1.0)]
    m0 = arm.mean(0)
    ax = np.linalg.svd(arm - m0)[2][0]
    if ax[2] > 0:
        ax = -ax
    t = (arm - m0) @ ax
    th = (hand - m0) @ ax
    t0, t1 = t.min() - P["manga_tope"], th.min() + P["manga_extra"]  # desde arriba del hombro hasta la muñeca
    ts = np.linspace(t0, t1, NR)
    both = np.vstack([arm, hand])
    tb = (both - m0) @ ax
    C = np.array([both[np.abs(tb - ti) < 0.01].mean(0) if (np.abs(tb - ti) < 0.01).sum() > 5 else np.full(3, np.nan) for ti in ts])
    ok = ~np.isnan(C[:, 0])
    for d in range(3):
        C[:, d] = np.interp(ts, ts[ok], C[ok, d])
    # arriba del brazo el eje sigue recto (antes quedaba fijo y la cabeza de la manga no subía)
    i_ok = int(np.where(ok)[0].min())
    C[:i_ok] = C[i_ok] + np.outer(ts[:i_ok] - ts[i_ok], ax)
    C = gauss1d(C, 4, 0)
    Tg = np.gradient(C, axis=0)
    Tg /= np.linalg.norm(Tg, axis=1, keepdims=True)
    Rs = np.full((NR, NA), np.nan)
    frames = []
    for i in range(NR):
        u = np.array([sx, 0, 0.0]) - Tg[i] * Tg[i, 0] * sx
        u /= np.linalg.norm(u)
        v = np.cross(Tg[i], u)
        frames.append((u, v))
        sel = armx[(np.abs((armx - C[i]) @ Tg[i]) < 0.007) & (np.linalg.norm(armx - C[i], axis=1) < 0.085)]
        if len(sel) >= 8:
            q = np.stack([(sel - C[i]) @ u, (sel - C[i]) @ v], 1)
            Rs[i] = ray_hull(hull2d(q), np.zeros(2), ADIR)
    good = ~np.isnan(Rs[:, 0])
    for a_ in range(NA):
        Rs[:, a_] = np.interp(np.arange(NR), np.where(good)[0], Rs[good, a_])
    # manga recta y angosta como en la hoja: arriba no se infla con el deltoides
    zmid = (C[:, 2] > AXILA - 0.16) & (C[:, 2] < AXILA - 0.06)
    if zmid.any():
        rref = np.median(Rs[zmid], axis=0)
        Rs = np.minimum(Rs, rref[None, :] * P["manga_max"])
    Rraw = gauss1d(gauss1d(Rs, 5, 0), 3, 1, wrap=True)
    Rs = Rraw + P["manga_holgura"]
    # manga sastre: tubo recto (cono) desde debajo de la axila hasta el puño, sin seguir la forma
    # del brazo (arriba no se infla, abajo no se angosta); nunca a menos de 4 mm del brazo
    if P["manga_recta"] > 0:
        arc_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
        it_ = int(np.argmin(np.abs(C[:, 2] - (AXILA - 0.04))))
        tt_ = np.clip((arc_ - arc_[it_]) / max(arc_[-1] - arc_[it_], 1e-3), 0, 1)[:, None]
        cone = Rs[it_][None, :] * (1 - tt_) + (Rs[-1] + P["manga_puno"])[None, :] * tt_
        cone = np.maximum(cone, Rraw + 0.004)
        w_ = P["manga_recta"] * (arc_ >= arc_[it_])[:, None]
        Rs = Rs * (1 - w_) + cone * w_
    # manga sastre recta: del codo al puño no se angosta tanto como el antebrazo
    wp_ = np.clip((np.arange(NR) / (NR - 1) - 0.45) / 0.55, 0, 1)
    Rs = Rs + P["manga_puno"] * wp_[:, None]
    # Cabeza de la manga: arriba de la sisa se cierra en cúpula sobre el hombro.
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    kd = int(np.argmin(np.abs(C[:, 2] - (AXILA + 0.05))))
    dtop = np.clip(arc[kd] - arc, 0, None)
    L = max(arc[kd], 1e-3)
    Rs *= np.sqrt(np.clip(1 - (dtop / (L + 0.004)) ** 2, 0.0, 1))[:, None]
    S = np.zeros((NR, NA, 3))
    for i in range(NR):
        u, v = frames[i]
        dend = arc[-1] - arc[i]
        cuff = 0.0008 * np.exp(-(((dend - 0.035) / 0.0015) ** 2))  # pespunte del puño
        # manga de dos piezas: costura delantera (adelante, hacia el cuerpo) y trasera (atrás,
        # hacia afuera), como en el plano; los botones del puño van sobre la trasera
        def ang_of(dv):
            dv = dv - Tg[i] * (dv @ Tg[i])
            return math.atan2(dv @ v, dv @ u)
        a_f = ang_of(np.array([-0.45 * sx, -1.0, 0.0]))
        a_b = ang_of(np.array([0.75 * sx, 0.75, 0.0]))
        dd = lambda a0: np.abs((ANG - a0 + np.pi) % (2 * np.pi) - np.pi) * Rs[i]  # noqa: E731
        top_fade = float(np.clip((AXILA + 0.02 - C[i, 2]) / 0.03, 0, 1))
        sg_ = 0.0013 * top_fade * (np.exp(-((dd(a_f) / 0.0022) ** 2)) + np.exp(-((dd(a_b) / 0.0022) ** 2)))
        S[i] = C[i] + (Rs[i] - cuff - sg_)[:, None] * (np.cos(ANG)[:, None] * u + np.sin(ANG)[:, None] * v)
    # Unión con el hombro: donde la manga asoma por fuera de la tela del cuerpo (arriba de la
    # sisa), se mete justo por debajo de ella: queda una costura limpia, sin cortes.
    S_old = S.copy()
    for _pass in range(int(P["tuck"])):  # el desplazamiento se alisa (borde limpio, sin dientes)
        Dt = np.zeros_like(S)
        for i in range(NR):
            if C[i, 2] < AXILA - 0.04:
                continue
            for a_ in range(NA):
                q = Vector(S[i, a_])
                loc, _, _, d = shell_bvh.find_nearest(q)
                if loc is None or d > 0.04:
                    continue
                b, *_ = bvh.find_nearest(loc)
                out = (loc - b).normalized()
                if (q - loc).dot(out) > -0.003:
                    Dt[i, a_] = np.array(loc - out * 0.003) - S[i, a_]
        Dt = gauss1d(gauss1d(Dt, 2, 0), 1.5, 1, wrap=True)
        S = S + Dt
    # Manga montada (como en la hoja de hombros): por fuera de la línea de la sisa la cabeza de la
    # manga va ENCIMA de la tela del cuerpo (tapa el hombro hasta la sisa); por dentro va debajo.
    # El borde de la cabeza sobre la tela es la costura de la sisa, casi vertical de frente y de
    # espalda (antes la manga salía de debajo de la tela en diagonal y parecía raglán).
    if P["sisa_corte"]:
        # Cabeza de la manga sobre el molde del hombro (V_FULL), sin huecos: arriba (filas hasta
        # kd) los rayos salen en abanico desde un punto dentro del hombro y cubren toda la cúpula;
        # más abajo, rayos perpendiculares al brazo y la manga se suelta de a poco hacia el tubo.
        # Afuera de la sisa la manga va 2,5 mm sobre el molde; adentro, escondida bajo el cuerpo.
        Cc = C[kd].copy()
        ud, vd = frames[kd]
        upd = -Tg[kd]
        S_new = S.copy()
        last = np.full(NA, -1)  # última fila (más abajo) apoyada en el molde, por ángulo
        for i in range(NR):
            cap = i <= kd
            if cap:
                th_ = 0.5 * np.pi * (arc[i] - arc[0]) / max(arc[kd] - arc[0], 1e-6)
                org = Cc
                dirs = [np.cos(th_) * upd + np.sin(th_) * (np.cos(a) * ud + np.sin(a) * vd) for a in ANG]
            else:
                if C[i, 2] < AXILA - 0.07:
                    break
                u_, v_ = frames[i]
                org = C[i]
                dirs = [np.cos(a) * u_ + np.sin(a) * v_ for a in ANG]
            for a_, dv in enumerate(dirs):
                dv = dv / (np.linalg.norm(dv) + 1e-12)
                hit, nh, _, dist = full_bvh.ray_cast(Vector(org), Vector(dv), 0.3)
                if hit is None or dist > 0.07:
                    if cap:  # adentro del cuerpo: escondida
                        S_new[i, a_] = org + dv * 0.015
                    continue
                hit = np.array(hit)
                nh = np.array(nh)
                if nh @ dv < 0:
                    nh = -nh
                # borde de la cabeza: pasa de encima (2,5 mm) a escondida (-4 mm) en una franja de
                # 6 mm alrededor de la sisa (sin dientes)
                ws_ = float(np.clip((abs(hit[0]) - x_sisa(hit[2])) / 0.006 + 0.5, 0, 1))
                ws_ = ws_ * ws_ * (3 - 2 * ws_)
                tgt = hit + nh * (-0.004 + 0.0065 * ws_)
                if cap:
                    S_new[i, a_] = tgt
                else:
                    wz = float(np.clip((tgt[2] - (AXILA - 0.09)) / 0.11, 0, 1))
                    wz = wz * wz * (3 - 2 * wz)
                    S_new[i, a_] = S[i, a_] * (1 - wz) + tgt * wz
                    if wz > 0:
                        last[a_] = i
        # debajo de la cabeza la manga se angosta de a poco hacia el tubo (sin escalón): el
        # corrimiento de la última fila apoyada se va apagando en ~9 cm
        for a_ in range(NA):
            il = int(last[a_])
            if il < 0:
                continue
            d_ = S_new[il, a_] - S[il, a_]
            for i in range(il + 1, NR):
                f_ = float(np.clip((arc[i] - arc[il]) / (0.09 * ESC), 0, 1))
                if f_ >= 1:
                    break
                S_new[i, a_] = S[i, a_] + d_ * (1 - f_ * f_ * (3 - 2 * f_))
        S = gauss1d(gauss1d(S_new, 0.8, 1, wrap=True), 1.0, 0)
        log(f"cabeza {sx:+d}: kd {kd}, centro {np.round(Cc / ESC, 3)}, manga z máx {S[..., 2].max() / ESC:.3f} (hombro {ZSH / ESC:.3f}, sisa arriba {XT / ESC:.3f})")
    for _pass in range(0 if P["sisa_corte"] else int(P["cabeza"])):
        Dt = np.zeros_like(S)
        for i in range(NR):
            if C[i, 2] < AXILA - 0.07:
                continue
            for a_ in range(NA):
                if S[i, a_, 2] < AXILA + 0.005:  # solo la cabeza (abajo la manga es libre)
                    continue
                q = Vector(S[i, a_])
                loc, _, _, d = shell_bvh.find_nearest(q)
                if loc is None or d > 0.025:
                    continue
                b, *_ = bvh.find_nearest(loc)
                out = (loc - b).normalized()
                dist = (q - loc).dot(out)
                xs_ = x_sisa(S[i, a_, 2])
                w_ = float(np.clip((abs(S[i, a_, 0]) - xs_) / 0.008 + 0.5, 0, 1))
                tgt = w_ * 0.0022 - (1 - w_) * 0.003
                if abs(dist) > 0.012:  # solo lo que ya está junto a la tela (si no, abre huecos)
                    continue
                if (w_ > 0.5 and dist < tgt) or (w_ <= 0.5 and dist > tgt):
                    Dt[i, a_] = np.array(loc + out * tgt) - S[i, a_]
        Dt = gauss1d(gauss1d(Dt, 1.5, 0), 1.0, 1, wrap=True)
        S = S + Dt
    grid_obj(f"Manga{'D' if sx > 0 else 'I'}", S, m_bl, close_u=True, thick=0.003)
    sleeve_info[sx] = (C, Tg, frames, Rs)

# ---------- Botones ----------
m_au = mat("Dorado", (0.78, 0.6, 0.25), 0.3)


def button(name, center, normal, r, h):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r, depth=h, location=center)
    ob = bpy.context.object
    ob.name = name
    ob.rotation_mode = "QUATERNION"
    from mathutils import Vector

    ob.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(normal))
    bpy.ops.object.shade_smooth()
    bev = ob.modifiers.new("borde", "BEVEL")
    bev.width = h * 0.45
    bev.segments = 4
    ob.data.materials.append(m_au)
    return ob


n0 = nrm(np.array([zb - 0.004]), np.array([0.0]))[0]
# Ojal (detrás del botón, en el delantero de encima) y ojales de los bolsillos: ranuras oscuras.
m_dk = mat("Ojal", (0.005, 0.005, 0.006), 0.9)
pbh = pt(np.array([zb - 0.004]), np.array([0.0]))[0] + n0 * 0.0035
bpy.ops.mesh.primitive_cube_add(size=1, location=pbh)
oh = bpy.context.object
oh.name = "Ojal"
oh.scale = (0.022, 0.0012, 0.0016)
oh.location.x -= 0.006
oh.data.materials.append(m_dk)
button("Boton", pt(np.array([zb - 0.004]), np.array([0.0]))[0] + n0 * 0.006, n0, P["boton_d"] / 2, 0.004)
for sx in (1, -1):
    C, Tg, frames, Rs = sleeve_info[sx]
    for k, back in enumerate((0.03 * ESC, 0.03 * ESC + P["boton_puno_d"] * 1.2)):
        i = int(np.argmin(np.abs(np.cumsum(np.r_[0, np.linalg.norm(np.diff(C, axis=0), axis=1)])[-1] - np.cumsum(np.r_[0, np.linalg.norm(np.diff(C, axis=0), axis=1)]) - back)))
        u, v = frames[i]
        out_back = np.array([0.0, 0.75, 0.0]) + np.array([sx * 0.75, 0, 0])  # sobre la costura trasera
        out_back -= Tg[i] * (out_back @ Tg[i])
        out_back /= np.linalg.norm(out_back)
        a = math.atan2(out_back @ v, out_back @ u)
        rr = np.interp(a % (2 * np.pi), ANG, Rs[i], period=2 * np.pi)
        side_off = np.cross(Tg[i], out_back) * 0.008 * (1 if sx > 0 else -1)  # junto a la costura
        button(f"BotonPuno{sx}{k}", C[i] + out_back * (rr + 0.003) + side_off, out_back, P["boton_puno_d"] / 2, 0.003)
        # ojal del puño (como en la hoja): ranura corta al lado del botón, hacia el delantero
        from mathutils import Matrix as _M3
        # sobre la superficie de la manga, girando alrededor del eje hacia el delantero (y menor)
        a_b = math.atan2((out_back * rr + side_off) @ v, (out_back * rr + side_off) @ u)
        da_ = (P["boton_puno_d"] / 2 + 0.0048) / max(rr, 1e-3)
        cands = []
        for sg in (1, -1):
            a_s = a_b + sg * da_
            dir_ = math.cos(a_s) * u + math.sin(a_s) * v
            r_s = np.interp(a_s % (2 * np.pi), ANG, Rs[i], period=2 * np.pi)
            cands.append((C[i] + dir_ * (r_s + 0.0018), dir_))
        pos, dir_ = min(cands, key=lambda c_: c_[0][1])
        tc = np.cross(Tg[i], dir_)
        tc /= np.linalg.norm(tc)
        out_back = dir_
        bpy.ops.mesh.primitive_cube_add(size=1, location=tuple(pos))
        ojp = bpy.context.object
        ojp.name = f"OjalPuno{sx}{k}"
        rot = _M3((tuple(tc), tuple(out_back), tuple(Tg[i]))).transposed().to_4x4()
        ojp.matrix_world = _M3.Translation(tuple(pos)) @ rot @ _M3.Diagonal((0.010, 0.0012, 0.0013, 1.0))
        ojp.data.materials.append(m_dk)

# ---------- Top blanco debajo ----------
m_w = mat("Top", (0.92, 0.92, 0.9), 0.8)
NW, NU = 160, 60
ph = np.linspace(0, 2 * np.pi, NW, endpoint=False)
neck = ztop - 0.02 - 0.045 * np.clip(np.cos(ph), 0, 1) ** 2  # escote redondo, más bajo adelante
W = np.zeros((NU, NW, 3))
for i in range(NU):
    z = (zb - 0.04) + (neck - (zb - 0.04)) * i / (NU - 1)
    r, c = rz(z, ph)
    r = r - P["holgura"] + 0.003
    W[i] = np.stack([r * np.sin(ph), c - r * np.cos(ph), z], -1)
# el top nunca toca el cuerpo (en el escote la piel asomaba en dientes): 3 mm afuera, alisado
fw = W.reshape(-1, 3)
dW = np.zeros_like(fw)
for k_ in range(len(fw)):
    if fw[k_][2] < bust - 0.02:  # solo arriba (el escote); abajo lo tapa el saco
        continue
    loc, n_, _, d_ = bvh_t.find_nearest(Vector(fw[k_]))  # solo el torso (no empujar hacia el brazo)
    if loc is None or d_ > 0.02:
        continue
    out_ = (Vector(fw[k_]) - loc).dot(n_)
    if out_ < 0.003:
        dW[k_] = np.array(n_) * (0.003 - out_)
dW = dW.reshape(W.shape)
dW = gauss1d(gauss1d(dW, 1.5, 0), 1.5, 1, wrap=True)
W = W + dW * 1.3
verts = W.reshape(-1, 3).tolist()
faces = [(i * NW + j, i * NW + (j + 1) % NW, (i + 1) * NW + (j + 1) % NW, (i + 1) * NW + j) for i in range(NU - 1) for j in range(NW)]
me = bpy.data.meshes.new("Top")
me.from_pydata(verts, [], faces)
me.update()
top = bpy.data.objects.new("Top", me)
bpy.context.scene.collection.objects.link(top)
for p in me.polygons:
    p.use_smooth = True
me.materials.append(m_w)

def panel_of(z, x, cph, half):
    sd = "D" if x >= 0 else "I"
    f = abs(x) / max(half, 1e-6)
    if z > AXILA:
        return ("F" if cph > 0 else "E") + sd
    if cph > 0:
        if f < ctrl(z, SIDE_P):
            if zp0 < z < bust - 0.03 and f > ctrl(z, DART_P):
                return "P" + sd  # al costado de la pinza
            return "F" + sd
        return "C" + sd
    if z >= ZBP or f < ctrl(z, BACK_P):
        return "E" + sd
    return "C" + sd


def sim_blazer():
    import time

    step = int(P["paso"])
    ri = sorted(set(list(range(0, len(rows), step)) + [len(rows) - 1]))
    ci = sorted(set(list(range(0, NC + 1, step)) + [NC]))
    Vc = V[np.ix_(ri, ci)]
    nr, nc = Vc.shape[:2]
    zc_ = rows[ri]
    PH = np.zeros((nr, nc))
    HALF = np.zeros(nr)
    for a_, r in enumerate(ri):
        z = rows[r]
        pe = phi_of_x(z, hw(z)) if hw(z) > 1e-4 else 0.0
        PH[a_] = pe + (2 * np.pi - 2 * pe) * np.array(ci) / NC
        HALF[a_] = np.abs(V[r, :, 0]).max()
    copies = {}
    verts, panel_of_v, faces, fpanel = [], [], [], []

    def vid(i, j, pnl):
        k = (i, j, pnl)
        if k not in copies:
            copies[k] = len(verts)
            verts.append(Vc[i, j])
            panel_of_v.append(pnl)
        return copies[k]

    for i in range(nr - 1):
        for j in range(nc - 1):
            zf = 0.5 * (zc_[i] + zc_[i + 1])
            xf = Vc[i:i + 2, j:j + 2, 0].mean()
            pf = PH[i:i + 2, j:j + 2].mean()
            pnl = panel_of(zf, xf, np.cos(pf), 0.5 * (HALF[i] + HALF[i + 1]))
            faces.append([vid(i, j, pnl), vid(i, j + 1, pnl), vid(i + 1, j + 1, pnl), vid(i + 1, j, pnl)])
            fpanel.append(pnl)
    verts = np.array(verts)
    # costuras: copias en el mismo lugar se unen con aristas sueltas (resortes de costura)
    groups = {}
    for k, p_ in enumerate(verts):
        groups.setdefault(tuple(np.round(p_, 5)), []).append(k)
    sew = [(g[a], g[a + 1]) for g in groups.values() if len(g) > 1 for a in range(len(g) - 1)]
    names = sorted(set(fpanel))
    log(f"tela: {len(verts)} vértices, {len(faces)} caras, paneles {names}, {len(sew)} puntadas")
    me_t = bpy.data.meshes.new("Tela")
    me_t.from_pydata(verts.tolist(), sew, faces)
    me_t.update()
    tela = bpy.data.objects.new("Tela", me_t)
    bpy.context.scene.collection.objects.link(tela)
    # moldes: cada panel se aplana (LSCM) a su tamaño real
    flat = verts.copy()
    pv = np.array(panel_of_v)
    for n_i, pnl in enumerate(names):
        idxs = np.where(pv == pnl)[0]
        fl = [f for f, q in zip(faces, fpanel) if q == pnl]
        remap = {v: k for k, v in enumerate(idxs)}
        me_p = bpy.data.meshes.new("molde")
        me_p.from_pydata(verts[idxs].tolist(), [], [[remap[v] for v in f] for f in fl])
        me_p.update()
        ob_p = bpy.data.objects.new("molde", me_p)
        bpy.context.scene.collection.objects.link(ob_p)
        me_p.uv_layers.new(name="uv")
        bpy.ops.object.select_all(action="DESELECT")
        ob_p.select_set(True)
        bpy.context.view_layer.objects.active = ob_p
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        try:
            bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", margin=0.0)
        except TypeError:
            bpy.ops.uv.unwrap(method="CONFORMAL", margin=0.0)
        bpy.ops.object.mode_set(mode="OBJECT")
        uv = np.zeros((len(idxs), 2))
        for poly in me_p.polygons:
            for li in poly.loop_indices:
                uv[me_p.loops[li].vertex_index] = me_p.uv_layers["uv"].data[li].uv
        a3 = sum(p_.area for p_ in me_p.polygons)
        a2 = 0.0
        for f in fl:
            q = uv[[remap[v] for v in f]]
            a2 += 0.5 * abs(np.cross(q[2] - q[0], q[3] - q[1]))
        sc_ = np.sqrt(a3 / max(a2, 1e-12))
        flat[idxs] = np.c_[uv * sc_ + np.array([n_i * 1.5, 0]), np.zeros(len(idxs))]
        bpy.data.objects.remove(ob_p, do_unlink=True)
    ed_ = np.array([e.vertices[:] for e in me_t.edges if not e.is_loose])
    rr = np.linalg.norm(flat[ed_[:, 0]] - flat[ed_[:, 1]], axis=1) / np.maximum(np.linalg.norm(verts[ed_[:, 0]] - verts[ed_[:, 1]], axis=1), 1e-9)
    log(f"moldes: largo plano/3D por arista: media {rr.mean():.3f}, p5 {np.percentile(rr, 5):.3f}, p95 {np.percentile(rr, 95):.3f}")
    tela.shape_key_add(name="Basis")
    sk = tela.shape_key_add(name="patron")
    sk.data.foreach_set("co", flat.ravel())
    sk.value = 0.0
    tela.active_shape_key_index = 0
    tela.show_only_shape_key = False
    me_t.update()
    log(f"tela antes: z media {np.mean([v.co.z for v in tela.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices]):.3f}, basis z {np.mean([d.co.z for d in me_t.shape_keys.key_blocks['Basis'].data]):.3f}")
    # sujeción: hombros y escote quietos (la manga y el cuello quedan en su lugar)
    vg = tela.vertex_groups.new(name="sujetar")
    for k, p_ in enumerate(verts):
        w = float(np.clip((p_[2] - (AXILA - 0.02)) / 0.04, 0, 1))
        if w > 0:
            vg.add([k], w, "REPLACE")
    # colisión solo con el torso (los brazos atraviesan la tela en la sisa: la empujarían)
    tf_ = [list(p.vertices) for p in body.data.polygons if all(torso_m[list(p.vertices)])]
    used_ = sorted({v for f in tf_ for v in f})
    rm_ = {v: k for k, v in enumerate(used_)}
    me_c = bpy.data.meshes.new("ColTorso")
    me_c.from_pydata(co[used_].tolist(), [], [[rm_[v] for v in f] for f in tf_])
    me_c.update()
    colobj = bpy.data.objects.new("ColTorso", me_c)
    bpy.context.scene.collection.objects.link(colobj)
    colobj.hide_render = True
    col = colobj.modifiers.new("colision", "COLLISION")
    colobj.collision.thickness_outer = 0.003
    colobj.collision.thickness_inner = 0.004
    cl = tela.modifiers.new("tela", "CLOTH")
    st = cl.settings
    st.quality = 8
    st.mass = 0.4
    st.tension_stiffness = P["tension"]
    st.compression_stiffness = P["tension"]
    st.shear_stiffness = P["tension"] / 2
    st.bending_stiffness = P["rigidez"]
    st.air_damping = 2
    st.effector_weights.gravity = P["gravedad"]
    st.use_sewing_springs = True
    st.sewing_force_max = 30
    st.vertex_group_mass = "sujetar"
    st.pin_stiffness = 1.0
    if P["molde"]:
        st.rest_shape_key = sk
    cl.collision_settings.distance_min = 0.004
    cl.collision_settings.use_self_collision = False
    sc = bpy.context.scene
    N = int(P["cuadros"])
    sc.frame_start, sc.frame_end = 1, N
    cl.point_cache.frame_start, cl.point_cache.frame_end = 1, N
    sc.frame_set(1)
    t0 = time.time()
    for f in range(2, N + 1):
        sc.frame_set(f)
    log(f"simulación: {N} cuadros en {time.time() - t0:.0f} s")
    dg = bpy.context.evaluated_depsgraph_get()
    te = tela.evaluated_get(dg).to_mesh()
    tco = np.array([v.co[:] for v in te.vertices])
    tela.evaluated_get(dg).to_mesh_clear()
    gaps = [np.linalg.norm(tco[a] - tco[b]) for a, b in sew]
    dd = np.linalg.norm(tco - verts, axis=1)
    pw = np.array([max([g.weight for g in v.groups] + [0]) for v in me_t.vertices])
    log(f"sujetos (>0.9): {(pw > 0.9).sum()}, desplazamiento {dd[pw > 0.9].mean() * 1000:.1f} mm; libres: {dd[pw < 0.1].mean() * 1000:.1f} mm; z media inicial {verts[:, 2].mean():.3f} final {tco[:, 2].mean():.3f}")
    log(f"costuras: separación media {np.mean(gaps) * 1000:.1f} mm, máx {np.max(gaps) * 1000:.1f} mm; desplazamiento medio {dd.mean() * 1000:.1f} mm, máx {dd.max() * 1000:.1f} mm")
    # Campo de desplazamiento suave (sin rayas): por nodo de la grilla gruesa (promedio de sus
    # copias), alisado, e interpolado (bilineal) a la grilla fina del cuerpo del blazer.
    dn = np.zeros((nr, nc, 3))
    cnt = np.zeros((nr, nc))
    for (i, j, _p), k in copies.items():
        dn[i, j] += tco[k] - verts[k]
        cnt[i, j] += 1
    has = cnt > 0
    dn[has] /= cnt[has][:, None]
    dn = gauss1d(gauss1d(dn, P["suave_sim"], 0), P["suave_sim"], 1)
    fr = np.interp(np.arange(len(rows)), ri, np.arange(nr))
    fc = np.interp(np.arange(NC + 1), ci, np.arange(nc))
    r0 = np.clip(np.floor(fr).astype(int), 0, nr - 2)
    c0 = np.clip(np.floor(fc).astype(int), 0, nc - 2)
    tr_ = (fr - r0)[:, None, None]
    tc_ = (fc - c0)[None, :, None]
    DV = (dn[r0][:, c0] * (1 - tr_) * (1 - tc_) + dn[r0][:, c0 + 1] * (1 - tr_) * tc_
          + dn[r0 + 1][:, c0] * tr_ * (1 - tc_) + dn[r0 + 1][:, c0 + 1] * tr_ * tc_)
    from mathutils.kdtree import KDTree as _KD

    flatV = V.reshape(-1, 3)
    flatD = DV.reshape(-1, 3)
    kd = _KD(len(flatV))
    for k, p_ in enumerate(flatV):
        kd.insert(p_, k)
    kd.balance()
    targets = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in ("Maniqui", "Tela", "ColTorso", "Top") and not o.name.startswith("Manga")]
    for o in targets:
        cs = np.array([v.co[:] for v in o.data.vertices])
        Mw = np.array(o.matrix_world)
        wcs = cs @ Mw[:3, :3].T + Mw[:3, 3]
        rigid = o.name.startswith(("Boton", "Ojal"))
        if rigid:  # piezas rígidas: se mueven en bloque
            d_ = flatD[kd.find(wcs.mean(0))[1]]
            o.location = (np.array(o.location) + d_).tolist()
            continue
        dl = np.array([flatD[kd.find(p_)[1]] for p_ in wcs])
        new = (wcs + dl - Mw[:3, 3]) @ np.linalg.inv(Mw[:3, :3]).T
        o.data.vertices.foreach_set("co", new.ravel())
        o.data.update()
    bpy.data.objects.remove(colobj, do_unlink=True)
    bpy.data.objects.remove(tela, do_unlink=True)


# ---------- Maniquí ----------
m_b = mat("Maniqui", (0.62, 0.62, 0.62), 0.5)
body.data.materials.clear()
body.data.materials.append(m_b)
for p in body.data.polygons:
    p.use_smooth = True
# ---------- Costura con simulación de tela ----------
# El cuerpo del blazer se corta en paneles por las costuras del plano (delanteros, costados con la
# pinza, espaldas). Cada panel se aplana (su molde) y la simulación los cose sobre el maniquí:
# la tela busca el largo de su molde, cae con la gravedad y se apoya en el cuerpo. Las demás
# piezas (solapas, cuello, bolsillos, botones, top) siguen a la tela (Surface Deform).
if P["sim"]:
    sim_blazer()
from mathutils import Matrix as _Mx  # noqa: E402

for o in bpy.data.objects:
    if o is not body and o.type == "MESH":
        o.matrix_world = _Mx.Scale(1 / ESC, 4) @ o.matrix_world
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
log("listo")
