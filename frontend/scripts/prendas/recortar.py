"""
Recorta el fondo liso (blanco o gris) de las fotos de prenda generadas.

El fondo generado es neutro (R = G = B), casi uniforme y sin textura. Es fondo lo que, conectado al
borde de la foto: (a) tiene el tono del fondo (o un poco más oscuro: la sombra suave bajo la prenda),
(b) es neutro (la tela blanca es apenas cálida; el blanco perla, crema) y (c) es liso. Los bordes de
la prenda, aunque tengan poco contraste, tienen textura y hacen de muro.

En la orilla, la opacidad se estima con el color puro de la prenda más cercano (matting) y el color se
limpia del fondo, para que no quede halo claro ni oscuro.

Uso (desde la raíz): python frontend/scripts/prendas/recortar.py recursos/prendas-hd <carpeta_salida> [ids...]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

src, dst = Path(sys.argv[1]), Path(sys.argv[2])
dst.mkdir(parents=True, exist_ok=True)
only = set(sys.argv[3:])


def local_std(gray, r):
    k = 2 * r + 1
    m = ndi.uniform_filter(gray, k)
    m2 = ndi.uniform_filter(gray * gray, k)
    return np.sqrt(np.maximum(m2 - m * m, 0))


for p in sorted(src.glob("*.jpeg")):
    if only and p.stem not in only:
        continue
    rgb = np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
    H, W, _ = rgb.shape
    b = max(4, int(0.01 * min(H, W)))
    ring = np.concatenate([rgb[:b].reshape(-1, 3), rgb[-b:].reshape(-1, 3), rgb[:, :b].reshape(-1, 3), rgb[:, -b:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    S = ndi.gaussian_filter(rgb, (1.5, 1.5, 0))
    lum = S.mean(axis=2)
    dl = lum - bg.mean()
    chroma = np.abs((S[..., 0] - S[..., 2]) - (bg[0] - bg[2])) + np.abs((S[..., 1] - S[..., 2]) - (bg[1] - bg[2]))
    # Textura = lo que queda al quitar las variaciones suaves: una sombra en degradado es lisa; la trama
    # de la tela (sarga, lino, jaspeado) no.
    g = rgb.mean(axis=2)
    hp = g - ndi.gaussian_filter(g, 2.0)
    tex = local_std(hp, 2)
    # Ruido propio del fondo (para fijar cuán liso es "liso").
    noise = float(np.median(tex[np.r_[0:b, H - b:H]]))
    smooth = tex < max(1.0, 2.2 * noise)
    # Más oscuro que el fondo y neutro = sombra sobre el fondo (la prenda gris es mucho más oscura).
    cand = smooth & (chroma < 3.5) & (dl < 6) & (dl > -45)
    # Prenda más clara que el fondo (blanco sobre gris): el fondo nunca es más claro que sí mismo, así que
    # lo que es más claro es tela (aunque la sombra de la manga quede casi del tono del fondo).
    lab0, _ = ndi.label(cand)
    e0 = np.unique(np.concatenate([lab0[0], lab0[-1], lab0[:, 0], lab0[:, -1]]))
    rough = np.isin(lab0, e0[e0 > 0])
    if np.median(lum[~rough]) > bg.mean():
        cand &= dl < 2
    lab, n = ndi.label(cand)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    edge = set(edge[edge > 0].tolist())
    # Huecos encerrados (p. ej. entre la manga y el cuerpo) que son fondo puro y grandes, también.
    sizes = ndi.sum(cand, lab, range(1, n + 1))
    means = ndi.mean(dl, lab, range(1, n + 1))
    chm = ndi.mean(chroma, lab, range(1, n + 1))
    # Huecos encerrados (entre la manga y el cuerpo, entre las piernas): fondo si tienen justo su tono.
    keep = [i + 1 for i in range(n) if (i + 1) in edge or (sizes[i] > 30 and abs(means[i]) < 4 and chm[i] < 2.5)]
    bgmask = np.isin(lab, keep)
    # Segunda pasada: junto a los bordes muy contrastados el JPEG deja el fondo «rugoso» (no liso). Esos
    # píxeles, si tienen el color del fondo o de su sombra, también son fondo (hasta unos px de distancia).
    S1 = ndi.gaussian_filter(rgb, (0.7, 0.7, 0))
    dl1 = S1.mean(axis=2) - bg.mean()
    ch1 = np.abs((S1[..., 0] - S1[..., 2]) - (bg[0] - bg[2])) + np.abs((S1[..., 1] - S1[..., 2]) - (bg[1] - bg[2]))
    # Sin cruzar bordes marcados: la sombra del fondo cambia de a poco; el borde de la tela, de golpe.
    L1 = S1.mean(axis=2)
    grad = np.hypot(ndi.sobel(L1, 0), ndi.sobel(L1, 1)) / 8
    # ¿La prenda es más clara o más oscura que el fondo? (las reglas de la orilla cambian)
    g_l = float(np.median(L1[~bgmask])) - bg.mean()
    darker = g_l < -40
    # En una prenda clara, la sombra es lo único más oscuro que el fondo: no se toca lo que es más claro.
    like = (ch1 < 5) & (dl1 < (9 if darker else 2)) & (dl1 > -50) & (grad < 6)
    for _ in range(max(6, round(0.012 * max(H, W)))):
        grow = ndi.binary_dilation(bgmask) & like & ~bgmask
        if not grow.any():
            break
        bgmask |= grow
    # Rendijas de fondo entre la manga y el cuerpo (o entre las piernas): claras y apenas teñidas por la
    # tela (el JPEG corre el color unos px). Solo en prendas bastante más oscuras que el fondo.
    if darker:
        slit = ~bgmask & (dl1 > -8) & (ch1 < 12) & (grad < 25)
        sl, sn = ndi.label(slit)
        if sn:
            ss = ndi.sum(slit, sl, range(1, sn + 1))
            bgmask |= np.isin(sl, [i + 1 for i in range(sn) if ss[i] >= 12])
    # Pasada corta sin muro: el ruido del JPEG pegado a la orilla (casi del color del fondo). En una
    # prenda clara, solo lo que no es más claro que el fondo (si no, le come el borde a la tela).
    near = (ch1 < 10) & (np.abs(dl1) < 12) if darker else (ch1 < 5) & (dl1 < 3) & (dl1 > -12)
    for _ in range(max(2, round(0.0015 * max(H, W)))):
        grow = ndi.binary_dilation(bgmask) & near & ~bgmask
        if not grow.any():
            break
        bgmask |= grow
    # Motitas y espinas de 1-2 px pegadas a la orilla (no toca detalles: son más gruesos).
    garment = ndi.binary_opening(~bgmask, iterations=1 if max(H, W) <= 1300 else 2)
    glab, gn = ndi.label(garment)
    if gn > 1:
        gs = ndi.sum(garment, glab, range(1, gn + 1))
        garment = glab == 1 + int(np.argmax(gs))
    # Matting en la orilla: color puro de la prenda más cercano (3 px adentro) y del fondo.
    core = ndi.binary_erosion(garment, iterations=3)
    _, (iy, ix) = ndi.distance_transform_edt(~core, return_indices=True)
    F = rgb[iy, ix]
    band = ndi.binary_dilation(garment, iterations=1) & ~core
    diff = F - bg
    den = (diff * diff).sum(axis=2)
    num = ((rgb - bg) * diff).sum(axis=2)
    a_est = np.where(den > 144, num / np.maximum(den, 1), garment.astype(np.float32))
    alpha = garment.astype(np.float32)
    alpha[band] = np.clip(a_est[band], 0, 1)
    # Tela de color (beige, celeste): en la orilla, lo gris neutro es la sombra sobre el fondo, no tela.
    def tint(x):
        return np.abs(x[..., 0] - x[..., 2]) + np.abs(x[..., 1] - x[..., 2])
    shadow = band & (tint(F) > 12) & (tint(S1) < 0.3 * tint(F)) & (S1.mean(axis=2) < bg.mean() + 4)
    alpha[shadow] = 0
    alpha = np.where(core, 1.0, alpha)
    alpha = ndi.gaussian_filter(alpha, 0.5)
    alpha[~ndi.binary_dilation(garment, iterations=2)] = 0
    # Color limpio en la orilla: (C - (1 - a) * fondo) / a, y mezcla hacia F si a es chico.
    a3 = np.clip(alpha, 1e-3, 1)[..., None]
    clean = (rgb - (1 - a3) * bg) / a3
    w = np.clip((alpha - 0.2) / 0.6, 0, 1)[..., None]
    col = np.where(band[..., None], w * clean + (1 - w) * F, rgb)
    a8 = (np.clip(alpha, 0, 1) * 255).round().astype(np.uint8)
    out = np.dstack([col.clip(0, 255).round().astype(np.uint8), a8])
    Image.fromarray(out, "RGBA").save(dst / f"{p.stem}.png")
    for name, tone in (("check", (120, 20, 90)), ("checkw", (250, 250, 250))):
        chk = col * alpha[..., None] + np.array(tone, np.float32) * (1 - alpha[..., None])
        im = Image.fromarray(chk.clip(0, 255).astype(np.uint8))
        im.thumbnail((700, 900))
        im.save(dst / f"{p.stem}-{name}.jpg", quality=85)
    ys, xs = np.nonzero(a8 > 40)
    print(f"{p.stem:15s} fondo {bg.round()} ruido {noise:.2f} caja x {xs.min()}-{xs.max()} y {ys.min()}-{ys.max()} de {W}x{H}")
