#!/usr/bin/env bash
# Construye una variante del blazer (sin simulación), la renderiza con el encuadre de la hoja de
# Gemini sobre nuestro maniquí y la compara a posición fija.
# Uso: bash recursos/blender/variante.sh <tag> [k=v ...]
cd "$(dirname "$0")/.." || exit 1
B="/d/Blender/blender.exe"
W=$(cygpath -m "$PWD")
T=$1; shift
"$B" --background recursos/blender/out/reloj5-156.blend --python recursos/blender/blazer.py -- "$W/blender/out/renvR-parte.npy" "v$T" "$@" 2>&1 | grep -E "Error|Traceback" | sed "s/^/[$T] /"
"$B" --background "recursos/blender/out/v$T.blend" --python recursos/blender/ver_prenda.py -- "g$T" escala=1.8 centro=0.8 2>&1 | grep -E "Error|Traceback"
env -u SSLKEYLOGFILE backend/.venv/Scripts/python recursos/blender/comparar_fijo.py recursos/originales/prendas/mila-negro-hoja-reloj.jpeg msolo "g$T" "$T" | sed "s/$/  ($*)/"
