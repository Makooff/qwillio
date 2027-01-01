#!/bin/bash
# Les bruitages réels des films : Mixkit (licence Mixkit). Les fichiers vont
# dans public/media (hors du dépôt) ; seul leur volume change, jamais le son.
# Dix-huit autres viennent d'Epidemic Sound (compte Higgsfield, un téléchargement par version de film), donc
# à reprendre à la main : ticket, coupe et dechire (Ticket), tondeuse, salon, cafe et tasse (Etoiles),
# gicle et vibreur (Urgent), ouaf et halete (Colle), sonnerie, herbe et rire (Chasse), bip, raccroche et bande (Bip),
# drap et rideau (Nuit).
#   Receipt Machine, Print Out, Remove Receipt · Paper, Rip, Receipt 01 · Hair Clipper, Switch On, Shave Hair
#   Hair Salon Interior, Haircut, Clippers · Quiet Cafe, Cups & Cutlery, Coffee Machine · Coffee Cup, Movements On Saucer
#   gicle e3268a1f-cb90-4042-9a81-2e44416a1e3d · vibreur 76e497ec-3bd5-4c91-82dd-102f8221769d
#   ouaf (Dog, Bark, Single, Interior, Close) 6dfa74d6-320e-4281-bd76-81b8d1f4f5a0 · halete (Dog, Panting Fast) 48d25fe2-04b9-43a1-9f56-d1de92bdfa4a
#   sonnerie 459a970b-ccbb-42d4-b12a-5dbb323c7a30 · herbe (+5 dB) bf6c3e5d-a123-40b6-995d-d24d5842b08a · rire (+2,7 dB) 7bd5dd6e-a239-4700-ab66-b05b90ee1211
#   bip (de 1,75 à 3 s, +14 dB) 54ee86c2-3a21-43a9-a3e6-d599cafea891 · raccroche (de 3 à 4 s) bbff2cd0-f28f-4325-b0db-74f05511d23e · bande (30 s) b4b75212-7d68-4b64-bafa-4a2616ccdfc9
#   drap (Cloth, Bed, Sheet, +3,6 dB) 163c6f36-9ca6-46c9-900d-c8224739fd1f · rideau (Garage, Roll, Shut, +8,9 dB) d5501db1-43bb-448e-ac9e-2ee90d3f778f
# Usage : bash scripts/bruitages.sh, puis rendre un film de src/etsi.
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); mkdir -p public/media
# nom:identifiant Mixkit:durée:genre (fond = ambiance continue, fort = la même, plus présente, coup = bruit bref)
for l in friture:123:20:fond vaisselle:1848:17:fond couteau:136:12:coup assiette:2933:2:coup clochette:1791:2:coup casseroles:1844:2:coup salle:444:20:fond \
  cle:853:8:coup garage:2504:20:fond visseuse:817:2:coup moteur:1566:3:coup \
  perceuse:1823:7:coup scie:826:4:coup marteau:830:1:coup chantier:801:30:fond perceuse2:855:7:coup \
  hall:1573:24:fort annonce:1569:5:coup palettes:1613:10:coup crayon:3194:2:coup papier:1530:2:coup feuille:2380:1:coup froisse:2996:2:coup froisse2:2387:5:coup \
  verrou:2856:2:coup \
  ciseaux:2378:3:coup oiseaux:2472:20:fort kraft:2385:4:coup moto:2728:6:fond grillons:2475:20:fort horloge:1060:8:coup; do
  IFS=: read -r nom id duree genre <<< "$l"
  [ -s "public/media/b-$nom.wav" ] && [ -z "$TOUT" ] && continue # TOUT=1 pour tout refaire
  curl -sSf -m 60 -o "$T/$id.wav" "https://assets.mixkit.co/active_storage/sfx/$id/$id.wav" || { echo "raté $nom ($id)"; continue; }
  if [ "$genre" != coup ]; then gain=$(ffmpeg -nostdin -hide_banner -t "$duree" -i "$T/$id.wav" -af ebur128 -f null - 2>&1 | awk -v c=$([ "$genre" = fort ] && echo -18 || echo -24) '/ I:/{v=$2} END{print c-v}')
  else gain=$(ffmpeg -nostdin -hide_banner -t "$duree" -i "$T/$id.wav" -af volumedetect -f null - 2>&1 | awk '/max_volume/{print -1-$5}'); fi
  ffmpeg -nostdin -v error -y -t "$duree" -i "$T/$id.wav" -af "volume=${gain}dB" -c:a pcm_s16le "public/media/b-$nom.wav" && echo "ok $nom ($gain dB)"
done
rm -r "$T"
