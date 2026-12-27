#!/bin/sh
# Construit data/modele.js : occlusion ambiante en parallèle, puis export.
#   modele.sh <dossier de travail contenant plots.json, ../fonts/> <sortie.js>
set -e
B="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
D="$(cd "$(dirname "$0")" && pwd)"
N="${TRANCHES:-8}"
rm -f "$1"/ao_*.npy
i=0
while [ "$i" -lt "$N" ]; do
  "$B" -b --factory-startup -P "$D/modele.py" -- ao "$1" "$i" "$N" >"$1/ao_$i.log" 2>&1 &
  i=$((i + 1))
done
wait
"$B" -b --factory-startup -P "$D/modele.py" -- sortie "$1" "$2" "$N" 2>&1 | grep -E "Error|error|Traceback|File|total|modele.js" || true
