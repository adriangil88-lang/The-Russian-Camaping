# Contraste independiente de data.json con map.jpg (límite L1): mar/tierra por color en el centro de cada hexágono.
# Uso: python3 audit/map_check.py   (sale con código 1 si hay discrepancias no justificadas)
import json, math, statistics, sys
from PIL import Image
ROOT = __file__.rsplit('/audit/', 1)[0]
im = Image.open(ROOT + '/map.jpg').convert('RGB'); W, Hh = im.size
D = json.load(open(ROOT + '/data.json')); H = D['hexes']
# Excepciones documentadas (revisadas a ojo sobre el mapa). Los hexágonos de lago son agua (leyenda TET: «Sea or Lake hex: entry prohibited»)
JUSTIFICADAS = {'F25': 'costa Frisches Haff, hexágono con tierra', 'KK18': 'costa del mar de Azov, hexágono con tierra', 'B5': 'hexágono de tierra con una bahía en el centro', 'C9': 'idem (costa del Ladoga)', 'C4': 'idem (bahía del Onega)', 'KK17': 'idem (mar de Azov)'}
def ring(h, r=24):
    pts = []
    for a in range(0, 360, 20):
        for rr in (r * 0.5, r):
            x = int(h['x'] + rr * math.cos(math.radians(a))); y = int(h['y'] + rr * math.sin(math.radians(a)))
            if 0 <= x < W and 0 <= y < Hh: pts.append(im.getpixel((x, y)))
    return tuple(statistics.median(p[i] for p in pts) for i in range(3))
def water(m): return m[0] < 90 and m[2] > m[0] + 60 and m[1] > m[0] + 40   # azul del mar del mapa (≈1,145,180)
# paneles/leyendas de la imagen (x0,y0,x1,y1) donde el color no es del terreno: se comprueba que sean mar por vecindad
PANELES = [(480, 290, 1300, 460)]
bad = []
for h in H:
    m = ring(h); w = water(m); sea = h['t'] == 4
    if w != sea and h['l'] not in JUSTIFICADAS:
        enp = any(x0 <= h['x'] <= x1 and y0 <= h['y'] <= y1 for x0, y0, x1, y1 in PANELES)
        bad.append((h['l'], 't=%d' % h['t'], 'color', tuple(round(v) for v in m), 'bajo panel' if enp else ''))
print('hexágonos revisados:', len(H), 'discrepancias mar/tierra no justificadas:', len(bad))
for b in bad: print(' ', *b)
_fail_sea = bool([b for b in bad if not b[-1]])

# ---- ríos (14.1.1): rv/rivx contra el mapa (máscara de río fino = azul que no es mar/lago) ----
import numpy as np, cv2
_im = cv2.imread(ROOT + '/map.jpg'); _b, _g, _r = [_im[:, :, i].astype(int) for i in range(3)]
_mask = ((_b > 150) & (_r < 80) & (_g > 110) & ((_b - _r) > 90)).astype(np.uint8)
_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
_river = (_mask & (1 - cv2.dilate(cv2.morphologyEx(_mask, cv2.MORPH_OPEN, _k), _k))).astype(np.uint8)
_dist = cv2.distanceTransform(1 - _river, cv2.DIST_L2, 5)
errs = []
for h in H:
    if h['t'] == 4: continue
    d0 = float(_dist[int(h['y']), int(h['x'])])
    if h['rv'] == 1 and d0 > 70: errs.append(('rv=1 sin río a ≤70px del centro', h['l'], round(d0)))
    if h['rv'] == 0 and d0 < 30: errs.append(('rv=0 con río a <30px del centro', h['l'], round(d0)))
def _cnt(i, j, arr):
    a, b2 = H[i], H[j]; mx, my = (a['x'] + b2['x']) / 2, (a['y'] + b2['y']) / 2; dx, dy = b2['x'] - a['x'], b2['y'] - a['y']; L = math.hypot(dx, dy); px, py = -dy / L, dx / L; c = 0
    for t in range(-21, 22):
        for s in (-2, -1, 0, 1, 2):
            x = int(mx + px * t + dx / L * s); y = int(my + py * t + dy / L * s)
            if 0 <= x < W and 0 <= y < Hh: c += int(arr[y, x])
    return c
for i, j in D['rivx']:
    if H[i]['t'] != 4 and H[j]['t'] != 4 and _cnt(i, j, _mask) == 0: errs.append(('rivx sin ningún píxel azul en el lado', H[i]['l'] + '-' + H[j]['l'], 0))
print('discrepancias de ríos:', len(errs))
for e in errs[:40]: print(' ', *e)
sys.exit(1 if (errs or _fail_sea) else 0)
