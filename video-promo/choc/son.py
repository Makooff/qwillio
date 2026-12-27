"""Le son d'un film de la série choc : les bruitages notés par l'image, la musique
des autres vidéos (public/music-minimal.mp3) et la signature du logo (jingle.mp3).
Tout est synthétisé ici, donc aucune question de licence.

  python3 son.py film.json film.wav
"""
import json, os, subprocess, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
ICI = os.path.dirname(os.path.abspath(__file__))
rng = np.random.default_rng(5)
x = lambda d: np.arange(int(d * SR)) / SR
filtre = lambda s, f, k: sosfilt(butter(2, f, btype=k, fs=SR, output='sos'), s)
bruit = lambda d: rng.standard_normal(int(d * SR))
sin = lambda f, t: np.sin(2 * np.pi * f * t)
glisse = lambda f0, f1, d, k: np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-x(d) * k)) / SR)


def bords(s, a=0.004, b=0.02):
    n, m = int(a * SR), int(b * SR)
    s = s.copy(); s[:n] *= np.linspace(0, 1, n); s[-m:] *= np.linspace(1, 0, m)
    return s


def sonne():  # la vibration sur la table, et une sonnerie à nous, deux notes
    t = x(0.46)
    v = np.sign(sin(155, t)) * 0.22 + sin(77, t) * 0.5
    v = filtre(v * (0.75 + 0.25 * np.sign(sin(24, t))), 900, 'low')
    m = np.zeros(len(t))
    for i, f in enumerate((1318.5, 1046.5, 1318.5, 1046.5)):
        k = int(i * 0.105 * SR); u = t[:len(t) - k]
        m[k:] += (sin(f, u) + 0.3 * sin(2 * f, u)) * np.exp(-u * 16)
    return bords(v * 0.5 + m * 0.3)


def voix():  # un murmure : la mélodie d'une phrase, sans les mots
    d, t = 1.15, x(1.15)
    f = 205 + 28 * np.sin(2 * np.pi * 1.5 * t) + 14 * sin(3.7, t) - 26 * t
    s = 2 * ((np.cumsum(f) / SR) % 1) - 1
    s = sum(sosfilt(butter(2, (a, b), btype='band', fs=SR, output='sos'), s) * g for a, b, g in ((420, 760, 1), (1100, 1700, .5), (2400, 2900, .2)))
    return bords(s * np.clip(sin(2.7, t) * 0.7 + 0.5, 0, 1), 0.03, 0.15) * 0.8


def plume():
    d = 1.6; t = x(d)
    return bords(filtre(bruit(d), 2600, 'high') * np.clip(sin(5.3, t) * sin(1.9, t) + 0.35, 0, 1), 0.02, 0.1) * 0.05


def souffle():
    d = 0.7; t = x(d)
    s = bruit(d); return bords((filtre(s, 700, 'low') * np.exp(-((t - .42) / .16) ** 2) + filtre(s, 2500, 'high') * .25 * np.exp(-((t - .34) / .12) ** 2))) * 0.55


SONS = {
    'sonne': sonne, 'voix': voix, 'plume': plume, 'souffle': souffle,
    'coup': lambda: bords(glisse(150, 52, .28, 30) * np.exp(-x(.28) * 11) * .75 + np.pad(filtre(bruit(.02), 1800, 'high') * .2, (0, int(.28 * SR) - int(.02 * SR)))),
    'boum': lambda: bords(np.tanh(glisse(170, 36, 1.1, 20) * np.exp(-x(1.1) * 3.6) * 1.7) * .8 + filtre(bruit(1.1), 1200, 'low') * np.exp(-x(1.1) * 14) * .5),
    'coeur': lambda: bords(glisse(90, 40, .5, 18) * (np.exp(-x(.5) * 13) + np.where(x(.5) > .17, np.exp(-(x(.5) - .17) * 15), 0) * .65)),
    'clac': lambda: bords(filtre(bruit(.12), 1400, 'high') * np.exp(-x(.12) * 45)) * .4,
    'coupe': lambda: bords(glisse(240, 40, .22, 12) * np.exp(-x(.22) * 9)) * .3,
    'papier': lambda: bords(filtre(bruit(.22), 900, 'high') * np.exp(-x(.22) * 26) * .3 + glisse(120, 60, .22, 25) * np.exp(-x(.22) * 20) * .6),
    'tic': lambda: bords(sin(2100, x(.04)) * np.exp(-x(.04) * 130), .001, .01) * .22,
    'clic': lambda: bords(filtre(bruit(.09), 900, 'high') * np.exp(-x(.09) * 70) * .3 + glisse(260, 110, .09, 40) * np.exp(-x(.09) * 40) * .4, .001),
    'pop': lambda: bords(glisse(420, 940, .13, 30) * np.exp(-x(.13) * 26)) * .5,
    'bulle': lambda: bords(glisse(300, 620, .12, 35) * np.exp(-x(.12) * 26)) * .42,
    'bip': lambda: bords(sin(1000, x(.72)), .003, .01) * .3,
    'bipcourt': lambda: bords(sin(1000, x(.15)), .003, .01) * .3,
    'plat': lambda: bords(sin(1000, x(1.75)), .003, .01) * .24,
    'cloche': lambda: bords(sum(sin(f, x(3.2)) * np.exp(-x(3.2) * k) * g for f, k, g in ((196, 1.1, .5), (392.6, 1.6, .25), (466, 2.2, .18), (587, 2.6, .12), (1046, 5, .06)))) * .6,
}


def lire(f, debut=0, d=None):
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(debut), '-i', f] + (['-t', str(d)] if d else []) + ['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(float)


infos = json.load(open(sys.argv[1]))
n = int(infos['duree'] * SR)
fx, mus = np.zeros((n, 2)), np.zeros((n, 2))
def poser(b, s, t):
    i = int(t * SR); s = s if s.ndim == 2 else np.stack([s, s], 1); s = s[:max(0, n - i)]; b[i:i + len(s)] += s
for e in infos['sons']:
    poser(fx, (lire(f'{ICI}/../public/jingle.mp3') * .8 if e['type'] == 'logo' else SONS[e['type']]()) * e['v'], e['t'])
# La musique part sur une mesure pleine (8 mesures par section, 108 bpm), se tait dans les silences.
d0 = infos['debutMusique']
m = lire(f'{ICI}/../public/music-minimal.mp3', 60 / 108 * 4 * 24, infos['duree'] - d0)
poser(mus, m, d0)
vol = np.ones(n)
for a, b in infos['coupures']:
    vol[int(a * SR):int(b * SR)] = 0
t = np.arange(n) / SR
logo = next(e['t'] for e in infos['sons'] if e['type'] == 'logo')
vol *= np.where(t > logo - .1, np.clip(1 - (t - logo + .1) * 1.6, .28, 1), 1) * np.clip((infos['duree'] - t) / .8, 0, 1)
vol = np.convolve(vol, np.ones(400) / 400, 'same')
mix = fx * .8 + mus * vol[:, None] * .55
mix = np.tanh(mix * 1.15)
mix *= .89 / np.abs(mix).max()
with wave.open(sys.argv[2], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
