# Cartes de visite

Cartes retenues : la 1 et la 4 (`apercu.png`). Deuxième série au choix : 5, 6, 7 et 8 (`apercu-serie-2.png`). Toutes font 85 x 55 mm, la 4 et la 7 sont verticales. Le verso de la 4 se lit en tournant la carte.

- `N-nom_imprimeur.pdf` : le fichier à donner à l'imprimeur, 3 mm de fond perdu, zone de coupe incluse, couleurs RVB.
- `N-nom_recto.png` et `_verso.png` : aperçus, pas pour l'impression.

Les QR codes ouvrent `https://qwillio.com/fr`.

Changer le nom ou le numéro : le bloc `C` en haut de `_source/generer.cjs`, puis

```bash
npm i --prefix /tmp/qr qrcode-generator jsqr pngjs && node _source/generer.cjs /tmp/qr/node_modules && python3 _source/zones.py
```

Le script s'arrête si un QR code ne se relit pas ou si un texte sort de la zone de sécurité.
