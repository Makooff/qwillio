# Cartes de visite

Deux cartes retenues, 85 x 55 mm : la 1, et la 4 (verticale) avec trois versos au choix (4a, 4b, 4c). Vue d'ensemble : `apercu.png`.

- `N-nom_imprimeur.pdf` : le fichier à donner à l'imprimeur, 3 mm de fond perdu, zone de coupe incluse, couleurs RVB.
- `N-nom_recto.png` et `_verso.png` : aperçus, pas pour l'impression.

Les QR codes ouvrent `https://qwillio.com/fr`.

Changer le nom ou le numéro : le bloc `C` en haut de `_source/generer.cjs`, puis

```bash
npm i --prefix /tmp/qr qrcode-generator jsqr pngjs && node _source/generer.cjs /tmp/qr/node_modules && python3 _source/zones.py
```

Le script s'arrête si un QR code ne se relit pas ou si un texte sort de la zone de sécurité.
