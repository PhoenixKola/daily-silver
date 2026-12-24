"""Turns raw key-colour generations into shipped WebP layers. Needs Pillow and numpy.
Usage: python tools/art-key.py <raw folder>   (writes assets/art/summit/*.webp and assets/art/fx/*.webp)"""
import sys, os, glob
import numpy as np
from PIL import Image
RAW = sys.argv[1]; OUT = 'assets/art/summit'

def key(name):
    a = np.asarray(Image.open(f'{RAW}/{name}.png').convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    excess = g - np.maximum(r, b)
    alpha = np.clip(1 - (excess - 14) / 120, 0, 1)
    fg = a.copy(); fg[..., 1] = np.minimum(g, np.maximum(r, b))          # despill
    safe = np.maximum(alpha, .05)[..., None]
    out = np.dstack([np.clip(np.where(alpha[..., None] > .98, fg, fg / safe * np.minimum(1, safe + .25)), 0, 255), alpha * 255])
    out[alpha <= .02] = 0
    return Image.fromarray(out.astype(np.uint8), 'RGBA')

def figure(name, height):
    im = key(name); im = im.crop(im.getbbox())
    return im.resize((round(im.width * height / im.height), height), Image.LANCZOS)

def save(im, path, q=82):
    im.save(path, 'WEBP', quality=q, method=6, alpha_quality=90, exact=False); print(path, im.size, os.path.getsize(path) // 1024, 'KB')

if os.path.exists(f'{RAW}/night-a.png'): save(key('night-a'), f'{OUT}/terrain-night.webp', 80)
if os.path.exists(f'{RAW}/dawn.png'): save(key('dawn'), f'{OUT}/terrain-dawn.webp', 78)
if os.path.exists(f'{RAW}/foreground.png'): save(key('foreground').resize((1200, 800), Image.LANCZOS), f'{OUT}/foreground.webp', 76)
if os.path.exists(f'{RAW}/challenger.png'): save(figure('challenger', 460), f'{OUT}/challenger.webp')
if os.path.exists(f'{RAW}/rival.png'): save(figure('rival', 400), f'{OUT}/rival.webp')
if os.path.exists(f'{RAW}/moon.png'):
    m = Image.open(f'{RAW}/moon.png').convert('RGB'); a = np.asarray(m).max(axis=2) > 40
    ys, xs = np.where(a); cx, cy, r = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2, (ys.max() - ys.min()) / 2 * 1.06
    save(m.crop((int(cx - r), int(cy - r), int(cx + r), int(cy + r))).resize((256, 256), Image.LANCZOS), f'{OUT}/moon.webp', 84)
for f in glob.glob('assets/art/fx/*.png'): save(Image.open(f).convert('RGBA'), f[:-4] + '.webp', 80)
