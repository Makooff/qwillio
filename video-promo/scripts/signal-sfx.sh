#!/usr/bin/env bash
# Les sons des films « Signal » (public/signal/fx-*.wav) : les fichiers choisis et envoyés par
# le propriétaire, ENTIERS et sans retouche (ni coupe, ni filtre, ni limiteur : une découpe
# dans l'attaque les faisait grésiller). $1 est le dossier qui les contient. Le silence en
# tête et le volume de chacun sont dans SOURCE (src/signal/SignalFilm.tsx).
#   Mixkit 2354 message-pop   le pop principal, et chaque cran d'un compteur
#   Mixkit 2925 soap-bubble   une confirmation, la dernière valeur d'un compteur
#   Mixkit 2356 dry-pop-up    un moment fort, plus long
#   Mixkit 1491 arrow-whoosh  un changement de scène
#   notification iPhone       chaque notification
set -euo pipefail
out=public/signal
whole() { ffmpeg -v error -y -i "$2" -map 0:a:0 "$out/fx-$1.wav"; }
whole pop "$1"/*mixkit-message-pop-alert-2354*
whole confirm "$1"/*mixkit-soap-bubble-sound-2925*
whole long "$1"/*mixkit-dry-pop-up-notification-alert-2356*
whole swoosh "$1"/*mixkit-arrow-whoosh-1491*
whole notif "$1"/*IPHONE_NOTIFICATION*
