"""« La chaise vide » : vrais rushs, un seul fauteuil, trois appels manqués, trois lampes
qui s'éteignent. Au quatrième appel, elle répond et la salle se rallume.
    python3 chaise/chaise.py [9x16|4x5] [secondes...]   avec des secondes : des images fixes
Rushs Mixkit 43236 et 43240 (Mixkit Free License), même salon, téléchargés au besoin."""
import os, sys, subprocess, numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
ICI = os.path.dirname(os.path.abspath(__file__)); OUT = f'{ICI}/out'; os.makedirs(OUT, exist_ok=True)
FMT = sys.argv[1] if len(sys.argv) > 1 else '9x16'; FIXES = [float(a) for a in sys.argv[2:]]
W, H, IPS = 1080, {'9x16': 1920, '4x5': 1350}[FMT], 24000 / 1001
for i in (43236, 43240):
    if not os.path.exists(f'{ICI}/{i}.mp4'): subprocess.run(['curl', '-sfL', f'https://assets.mixkit.co/videos/{i}/{i}-1080.mp4', '-o', f'{ICI}/{i}.mp4'], check=True)

APPELS = [('12:47', .9, 3.0), ('15:10', 3.6, 5.3), ('17:32', 5.9, 7.4)]   # heure, sonnerie, lampe éteinte
PHRASE, QUATRE, REPOND, COUPE = (8.0, 10.0), 10.3, 10.95, 13.55
NOIR = COUPE + 2.38; FIN = NOIR + 3.9
VITESSE = 12.2 / COUPE   # le plan du fauteuil dure 12,38 s
lisse = lambda a, b, t: (lambda u: u * u * (3 - 2 * u))(np.clip((t - a) / (b - a), 0, 1))

def lire(i, l, h):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', f'{ICI}/{i}.mp4', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE); n = l * h * 3
    while len(b := p.stdout.read(n)) == n: yield np.frombuffer(b, np.uint8).reshape(h, l, 3)
def police(s, g=500): return ImageFont.truetype(f'{ICI}/outfit-{g}.ttf', s)
if not os.path.exists(f'{ICI}/outfit-500.ttf'):
    from fontTools.ttLib import TTFont
    for g in (400, 500): f = TTFont(f'{ICI}/../public/fonts/outfit-latin-{g}-normal.woff2'); f.flavor = None; f.save(f'{ICI}/outfit-{g}.ttf')
def texte(img, m, y, s, a, g=500, ls=-.02):
    if a <= 0: return
    f = police(s * 2, g); larg = [f.getlength(m[:i + 1]) - f.getlength(m[:i]) + ls * s * 2 for i in range(len(m))]; tot = sum(larg)
    c = Image.new('L', (W * 2, s * 3)); d = ImageDraw.Draw(c); x = W - tot / 2
    for k, l in zip(m, larg): d.text((x, s * 2), k, 255, f, anchor='ls'); x += l
    v = np.asarray(c.resize((W, s * 3 // 2), Image.LANCZOS), np.float32)[..., None] / 255 * a; z = img[int(y):int(y) + v.shape[0]]; z += (1 - z) * v[:z.shape[0]]
logo = None
def marque(img, y, s, a):
    global logo
    if logo is None: logo = np.asarray(Image.open(f'{ICI}/../public/logo-qwillio.png').convert('RGBA').resize((s, s), Image.LANCZOS), np.float32) / 255
    x = (W - s) // 2; z = img[y:y + s, x:x + s]; v = logo[..., 3:] * a; z += (logo[..., :3] - z) * v

yy, xx = np.mgrid[0:1080, 0:W].astype(np.float32); LAMPES = [((1225, 56), (792, 52)), ((1313, 108), (883, 113)), ((1443, 108), (1012, 113))]
haut = (H - 1080) // 2 - (70 if H > 1500 else 60)
bord = (lisse(0, 210 if H > 1500 else 90, yy) * (1 - lisse(1080 - (260 if H > 1500 else 200), 1080, yy)))[..., None]
def fauteuil(src, t):
    ts = t * VITESSE; u = (ts - 1) / 10; g = int(np.clip(round(368 - 366 * u), 0, 840)); im = (src[:, g:g + W].astype(np.float32) / 255) ** 2.2
    on = [1 - lisse(e, e + .07, t) for _, _, e in APPELS]
    if t >= REPOND: # le tube hésite, puis prend
        v = 0 if .10 < t - REPOND < .17 or .25 < t - REPOND < .30 else 1; on = [v * float(t >= REPOND + d) for d in (0, .04, .02)]
    lum = im.max(-1)
    for ((ax, ay), (bx, by)), o in zip(LAMPES, on):
        r2 = (xx - (ax + (bx - ax) * u - g)) ** 2 + (yy - (ay + (by - ay) * u)) ** 2; m = np.exp(-(r2 / 85 ** 2) ** 2) * (1 - o)
        im *= (1 - m + m * np.minimum(1, .02 / np.maximum(lum, 1e-3)))[..., None]; halo = np.exp(-np.sqrt(r2) / 120) * o * .035
        im += halo[..., None] * np.array([1, .52, .2], np.float32)
    n = sum(on); e = [.075, .34, .92, 1.75][int(round(n))] if n == int(n) else np.interp(n, [0, 1, 2, 3], [.075, .34, .92, 1.75])
    froid = np.array([.78, .93, 1.25], np.float32); chaud = np.array([1.1, 1, .9], np.float32); k = n / 3
    if t > REPOND: e *= 1.2 
    return im * e * (froid * (1 - k) + chaud * k) * bord
rng = np.random.default_rng(4)
def image(t, src):
    im = np.zeros((H, W, 3), np.float32)
    if t < COUPE:
        im[haut:haut + 1080] = fauteuil(src, t); im *= lisse(0, .8, t)
    elif t < NOIR:
        c = (H - 1920) // 2; s = src if H == 1920 else src[150:150 + H]
        im = (s.astype(np.float32) / 255) ** 2.2 * 2.1 * np.array([1.08, 1, .92], np.float32); im *= 1 - lisse(NOIR - .1, NOIR, t)
    im = im / (1 + im * .18); im = np.clip(im, 0, 1) ** (1 / 2.2)
    im += rng.normal(0, .011, (H, W, 1)).astype(np.float32)
    bas = haut + 1080 - (40 if H > 1500 else 95)
    for h, a, e in APPELS:
        v = lisse(a, a + .15, t) * (1 - lisse(e + .38, e + .5, t)); texte(im, h, bas, 120, v * (1 - .55 * lisse(e, e + .07, t)), ls=-.04); texte(im, 'Appel manqué', bas + 160, 52, .75 * lisse(e, e + .07, t) * v, 400)
    v = lisse(PHRASE[0], PHRASE[0] + .5, t) * (1 - lisse(PHRASE[1], PHRASE[1] + .25, t)); texte(im, 'Trois clients voulaient', bas, 68, v); texte(im, 's’asseoir ici.', bas + 84, 68, v)
    texte(im, '18:05', bas, 120, lisse(QUATRE, QUATRE + .15, t) * (t < REPOND), ls=-.04)
    v = lisse(REPOND + .35, REPOND + .75, t) * (t < COUPE); texte(im, '« Bonjour, je suis', bas, 68, v); texte(im, 'la réceptionniste IA. »', bas + 84, 68, v)
    y = H // 2 - 260
    marque(im, y, 150, float(lisse(NOIR + .25, NOIR + .8, t))) if t > NOIR else None
    texte(im, 'Qwillio décroche.', y + 185, 104, lisse(NOIR + .45, NOIR + 1, t), ls=-.035)
    texte(im, 'Essai gratuit de 7 jours', y + 365, 46, .8 * lisse(NOIR + 1.1, NOIR + 1.6, t), 400); texte(im, 'qwillio.com', y + 430, 46, lisse(NOIR + 1.25, NOIR + 1.75, t))
    return (np.clip(im, 0, 1) * 255).astype(np.uint8)

def son():
    R = 48000; n = int(FIN * R); b = np.zeros(n); sec = np.zeros(n); r = np.random.default_rng(2); T = lambda d: np.arange(int(d * R)) / R
    f = lambda s, c, k: sosfilt(butter(2, c, k, fs=R, output='sos'), s)
    def pose(p, s, t, v=1): i = int(t * R); s = s[:max(0, n - i)]; p[i:i + len(s)] += s * v
    tt = np.arange(n) / R; air = f(r.normal(0, 1, n), [70, 420], 'band'); b += air * .016 * lisse(0, .6, tt) * (1 - lisse(NOIR - .1, NOIR + .1, tt))
    for i, (_, _, e) in enumerate(APPELS): b += .0045 * (np.sin(2 * np.pi * 100 * tt) + .5 * np.sin(2 * np.pi * (200 + i) * tt)) * lisse(0, .8, tt) * ((tt < e) | ((tt > REPOND) & (tt < NOIR)))
    def vibre(d): # un téléphone posé sur le bois
        x = T(d); s = np.sign(np.sin(2 * np.pi * 158 * x)) * (.6 + .4 * np.sin(2 * np.pi * 27 * x)) + r.normal(0, .5, len(x)); return f(s, [120, 1500], 'band') * np.minimum(1, np.minimum(x, d - x) / .02)
    def cloche(): # deux notes douces, à nous
        s = np.zeros(int(1.2 * R))
        for k, h in enumerate((783.99, 1174.66)): x = T(1.2 - k * .16); s[int(k * .16 * R):][:len(x)] += np.sin(2 * np.pi * h * x) * np.exp(-x * 6) + .25 * np.sin(4 * np.pi * h * x) * np.exp(-x * 10)
        return s
    for a, e in [(a, e) for _, a, e in APPELS] + [(QUATRE, REPOND)]:
        t = a
        while t < e - .3: d = min(.55, e - t - .03); pose(sec, vibre(d), t, .17); pose(sec, cloche()[:int((e - t) * R)] * np.minimum(1, np.arange(int((e - t) * R), 0, -1)[:len(cloche())] / 900), t, .1); t += .95
    def clic(): x = T(.09); return f(r.normal(0, 1, len(x)), 1500, 'high') * np.exp(-x * 110) + np.sin(2 * np.pi * 170 * x) * np.exp(-x * 60)
    for i, (_, _, e) in enumerate(APPELS): pose(sec, clic(), e, .42); x = T(1.3); pose(b, np.sin(2 * np.pi * (58 - 12 * np.minimum(1, x)) * x) * np.exp(-x * 3.2), e, .2 + .09 * i)
    for d in (0, .17, .30): pose(sec, clic(), REPOND + d, .4)
    x = T(COUPE - REPOND + 2.6); acc = sum(np.sin(2 * np.pi * h * x + p) + .35 * np.sin(2 * np.pi * h * 1.003 * x) for h, p in ((110, 0), (164.81, 1), (220, 2), (277.18, 3), (329.63, 4))); pose(b, f(acc, 900, 'low') * lisse(0, 1.1, x) * (1 - lisse(COUPE - REPOND + 2.1, COUPE - REPOND + 2.6, x)), REPOND + .3, .035)
    x = T(.8); pose(sec, f(r.normal(0, 1, len(x)), [180, 1900], 'band') * np.exp(-((x - .5) / .16) ** 2), NOIR - .68, .5); x = T(1.4); pose(b, np.sin(2 * np.pi * 46 * x) * np.exp(-x * 3.4), NOIR, .55)
    j = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{ICI}/../public/jingle.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(R), '-'], capture_output=True).stdout; pose(b, np.frombuffer(j, np.float32).astype(float), NOIR + .3, .55)
    x = T(1.5); st = []
    for g in (11, 12): q = np.random.default_rng(g).normal(0, 1, len(x)) * np.exp(-x * 5.5); q = f(q, 3200, 'low'); q /= np.sqrt((q ** 2).sum()); st.append(b + sec * .55 + fftconvolve(sec, q)[:n] * .55)
    s = np.stack(st, 1); s *= lisse(0, .3, FIN - tt)[:, None]; s = np.tanh(s * 1.6); wavfile.write(f'{OUT}/son.wav', R, (s / abs(s).max() * .7 * 32767).astype(np.int16))

if FIXES:
    a = list(lire(43236, 1920, 1080)); c = list(lire(43240, 1080, 1920))
    for i, t in enumerate(FIXES): Image.fromarray(image(t, a[min(len(a) - 1, int(t * VITESSE * IPS))] if t < COUPE else c[min(len(c) - 1, int((t - COUPE) * IPS))])).save(f'{OUT}/fixe-{i:02d}.png')
else:
    son(); sortie = f'{OUT}/chaise-{FMT}.mp4'
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '24000/1001', '-i', '-', '-i', f'{OUT}/son.wav', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-maxrate', '12M', '-bufsize', '24M', '-af', 'loudnorm=I=-15:TP=-1.5:LRA=14', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', sortie], stdin=subprocess.PIPE)
    a, c = lire(43236, 1920, 1080), lire(43240, 1080, 1920); k = -1; s = None
    for i in range(int(FIN * IPS)):
        t = i / IPS
        if t < COUPE:
            while k < int(t * VITESSE * IPS): s = next(a, s); k += 1
        elif t < NOIR: s = next(c, s)
        p.stdin.write(image(t, s).tobytes())
    p.stdin.close(); p.wait(); print(sortie, FIN)
