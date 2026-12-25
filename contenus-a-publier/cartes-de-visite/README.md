# Cartes de visite

Cartes retenues : 1, 4 et 5 (`apercu-retenues.png`), plus les rectos 9 et 12, dont le dos reste à choisir entre a, b et c (`apercu-dos-9-et-12.png`). Toutes font 85 x 55 mm, la 4 et la 12 sont verticales. Le verso de la 4 et le dos 12c se lisent en tournant la carte.

- `N-nom_imprimeur.pdf` : le fichier à donner à l'imprimeur, 3 mm de fond perdu, zone de coupe incluse, couleurs RVB.
- `N-nom_recto.png` et `_verso.png` : aperçus, pas pour l'impression.

Les QR codes ouvrent `https://qwillio.com/fr`.

Changer le nom ou le numéro : le bloc `C` en haut de `_source/generer.cjs`, puis

```bash
npm i --prefix /tmp/qr qrcode-generator jsqr pngjs && node _source/generer.cjs /tmp/qr/node_modules && python3 _source/zones.py
```

Le script s'arrête si un QR code ne se relit pas ou si un texte sort de la zone de sécurité.
