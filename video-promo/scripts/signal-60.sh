#!/usr/bin/env bash
# Les plans filmés des films « Signal » passés à 60 images par seconde (mouvement
# interpolé) : public/media/hd-<id>.mp4 -> hd-<id>-60.mp4, seulement le morceau utile.
# Début du morceau = `cut` dans src/signal/SignalFilm.tsx. Après scripts/fetch-media.mjs.
set -euo pipefail
cd "$(dirname "$0")/../public/media"
one() { ffmpeg -v error -y -ss "$2" -t "$3" -i "hd-$1.mp4" -vf "minterpolate=fps=60:mi_mode=mci:mc_mode=obmc:me_mode=bilat:me=epzs:scd=none" -an -c:v libx264 -crf 14 -preset fast -threads 1 "tmp-$1.mp4" && mv "tmp-$1.mp4" "hd-$1-60.mp4"; }
one 42467 4 2.6 & one 4716 1.7 2.6 & one 43233 3.7 2.2 & one 4672 7.5 3.3 &
wait
