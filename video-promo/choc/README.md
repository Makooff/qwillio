# La série choc

Six films de 12 à 17 secondes en motion design, sans voix off, 9:16 et 4:5 :
`humaine`, `avis`, `mains`, `nuit`, `merci`, `bip`.

- `films.js` : un film = une fonction. `outils.js` : les gestes communs (texte plein
  cadre, appel entrant, secousse, onde, fin de marque).
- L'image est une timeline GSAP avancée image par image ; `son(t, type)` note le
  bruitage à côté du geste qu'il accompagne, et `son.py` fabrique la piste.
- Musique et signature du logo : `public/music-minimal.mp3` et `public/jingle.mp3`,
  108 bpm. `T` est un temps, les coupes tombent dessus.
- Rushs : ceux du site (Mixkit Free License). Écriture : « Nothing You Could Do » (OFL).

```bash
cd video-promo
npm pack gsap@3.15.1 && tar xzf gsap-3.15.1.tgz && mkdir -p choc/vendor \
  && cp package/dist/{gsap,CustomEase}.min.js choc/vendor/ && rm -r package gsap-3.15.1.tgz
pip install numpy scipy
node choc/rendre.mjs                 # tout, dans choc/out
node choc/rendre.mjs merci 9x16      # un seul
node choc/rendre.mjs --planche merci # des vignettes, pour relire
```
