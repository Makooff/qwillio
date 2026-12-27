# La série choc

Sept pubs en 3D de 20 à 23 secondes, sans voix off, 9:16 et 4:5, 60 images par
seconde : `humaine`, `avis`, `mains`, `nuit`, `merci`, `bip` (posts 21 à 26) et
`telephone`.

- `3d/<film>.js` : un film, écrit comme une seule prise, sans coupe de caméra.
- `studio.js` : la lumière, l'iPhone et ses écrans (cotes du kit iOS), les bulles, les
  lettres en volume (`texte3D`), le décroché et la fin commune.
- `outils.js` : la timeline GSAP, avancée image par image. `son(t, type)` note le
  bruitage à côté du geste, et `son.py` fabrique la piste.
- Musique et signature : `public/music-minimal.mp3` et `public/jingle.mp3`, 108 bpm.
  `T` est un temps.
- Rushs : ceux du site (Mixkit Free License). Écriture : « Nothing You Could Do » (OFL).
- Fond d'écran : celui du kit (iPhone 14 Midnight), une image Apple, voir le README parent.

Compter environ quatre minutes par film et par format, sur quatre cœurs.

```bash
cd video-promo
npm pack three@0.180.0 && tar xzf three-0.180.0.tgz && mkdir -p choc/vendor \
  && cp package/build/three.{module,core}.min.js package/examples/jsm/geometries/RoundedBoxGeometry.js choc/vendor/ \
  && sed -i "s#from 'three'#from './three.module.min.js'#" choc/vendor/RoundedBoxGeometry.js && rm -r package three-0.180.0.tgz
npm pack gsap@3.15.1 && tar xzf gsap-3.15.1.tgz && mkdir -p choc/vendor \
  && cp package/dist/{gsap,CustomEase}.min.js choc/vendor/ && rm -r package gsap-3.15.1.tgz
npm pack opentype.js@1.3.4 && tar xzf opentype.js-1.3.4.tgz && cp package/dist/opentype.module.js choc/vendor/ && rm -r package opentype.js-1.3.4.tgz
npm pack @fontsource/outfit@5 && tar xzf fontsource-outfit-5*.tgz && cp package/files/outfit-latin-500-normal.woff choc/vendor/ && rm -r package fontsource-outfit-5*.tgz
pip install numpy scipy
node choc/rendre.mjs                 # tout, dans choc/out
node choc/rendre.mjs merci 9x16      # un seul
node choc/rendre.mjs --planche merci # des vignettes, pour relire
```
