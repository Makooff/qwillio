# Cartes de visite

Quatre propositions recto verso, 85 x 55 mm (la 4 est verticale). Vue d'ensemble : `apercu-des-4-propositions.png`.

- `N-nom_imprimeur.pdf` : le fichier à donner à l'imprimeur, 3 mm de fond perdu, zone de coupe incluse, couleurs RVB.
- `N-nom_recto.png` et `_verso.png` : aperçus, pas pour l'impression.

QR codes : les cartes 1, 3 et 4 ouvrent `https://qwillio.com/fr` ; la carte 2 enregistre le contact.

Changer le nom ou le numéro : le bloc `C` en haut de `_source/generer.cjs`, puis

```bash
npm i --prefix /tmp/qr qrcode-generator jsqr pngjs && node _source/generer.cjs /tmp/qr/node_modules && python3 _source/zones.py
```

Le script s'arrête si un QR code ne se relit pas ou si un texte sort de la zone de sécurité.
