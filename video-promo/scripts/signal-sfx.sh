#!/usr/bin/env bash
# Les sons des films « Signal » (public/signal/fx-*.wav), tous choisis et envoyés par le
# propriétaire ; $1 est le dossier qui les contient. Seule la vibration vient d'ailleurs :
# SFX Kit by Wyzowl (CC0), paquet npm @fastmotion/sfx décompressé dans $2.
#   Mixkit 2354 message-pop   le pop principal, et chaque cran d'un compteur
#   Mixkit 2925 soap-bubble   une confirmation, la dernière valeur d'un compteur
#   Mixkit 2356 dry-pop-up    un moment fort, plus long
#   Mixkit 1491 arrow-whoosh  un changement de scène
#   notification iPhone       chaque notification
set -euo pipefail
out=public/signal
# cut <nom> <source> <début> <durée> <gain dB> [filtre] : sans le silence du début, tenu sous -1 dB
cut() { ffmpeg -v error -y -ss "$3" -t "$4" -i "$2" -af "aresample=48000,volume=$5dB,${6:-anull},alimiter=limit=0.89:level=false,areverse,afade=t=in:d=0.02,areverse" -ac 2 "$out/fx-$1.wav"; }
pop=$(ls "$1"/*mixkit-message-pop-alert-2354*)
cut pop "$pop" 0.054 0.08 2
cut confirm "$1"/*mixkit-soap-bubble-sound-2925.wav 0.028 0.32 -3
cut long "$1"/*mixkit-dry-pop-up-notification-alert-2356.wav 0.02 0.28 1
cut swoosh "$1"/*mixkit-arrow-whoosh-1491.wav 0.12 0.38 -4 "highpass=f=140,highpass=f=140,volume=9dB"
cut notif "$1"/*IPHONE_NOTIFICATION* 1.098 1.6 6 "afade=t=out:st=1.1:d=0.5"
# le compteur : le même pop, un demi-ton plus haut à chaque cran
for i in $(seq 1 12); do cut "c$i" "$pop" 0.054 0.08 2 "asetrate=$(python3 -c "print(round(48000*2**(($i-5)/12)))"),aresample=48000"; done
cut buzz "$(find "$2" -name phone-vibrate-hand.flac)" 0 0.37 14
