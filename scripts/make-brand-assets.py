#!/usr/bin/env python3
"""Generate web brand assets from the source logo/icon PNGs in assets/.
Outputs (committed): assets/web/rhome-logo-onlight.png, rhome-logo-ondark.png (transparent, trimmed),
public/favicon.ico, favicon-32.png, favicon-192.png, apple-touch-icon.png, og-image.png, rhome-logo-onlight.png.
Usage: python3 scripts/make-brand-assets.py   (needs Pillow + numpy)"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..')
A = lambda *p: os.path.join(ROOT, 'assets', *p)
P = lambda *p: os.path.join(ROOT, 'public', *p)
os.makedirs(A('web'), exist_ok=True)
os.makedirs(P(), exist_ok=True)

# ---- transparent logo from the opaque light logo (white background) -----------------------------
src = Image.open(A('rhome-logo-light.png')).convert('RGB')
arr = np.asarray(src).astype(np.float32)
h, w, _ = arr.shape
# background = near-white region connected to the corner
probe = src.copy()
ImageDraw.floodfill(probe, (0, 0), (255, 0, 255), thresh=6)
bg = np.all(np.asarray(probe) == (255, 0, 255), axis=2)
# solid = not bg and at least 3px away from bg
bgimg = Image.fromarray((bg * 255).astype(np.uint8))
near_bg = np.asarray(bgimg.filter(ImageFilter.MaxFilter(7))) > 0
solid = (~bg) & (~near_bg)
# propagate solid ink colours outward into the antialiased edge pixels
ink = np.where(solid[..., None], arr, 0.0)
known = solid.copy()
for _ in range(6):
    acc = np.zeros_like(ink); cnt = np.zeros((h, w), np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            k = np.roll(np.roll(known, dy, 0), dx, 1)
            i = np.roll(np.roll(ink, dy, 0), dx, 1)
            acc += i * k[..., None]; cnt += k
    new = (~known) & (cnt > 0)
    ink[new] = acc[new] / cnt[new][:, None]
    known = known | new
white = np.array([255, 255, 255], np.float32)
d = white - ink
num = ((white - arr) * d).sum(axis=2)
den = (d * d).sum(axis=2)
alpha = np.where(den > 1, np.clip(num / np.maximum(den, 1), 0, 1), 0)
alpha[bg] = 0
alpha[solid] = 1
rgba_light = np.dstack([ink, alpha * 255]).clip(0, 255).astype(np.uint8)
# dark variant: the navy "r" becomes white
navy = (np.abs(ink - np.array([26, 26, 46])).sum(axis=2) < 40)
ink_dark = ink.copy(); ink_dark[navy] = 255
rgba_dark = np.dstack([ink_dark, alpha * 255]).clip(0, 255).astype(np.uint8)

def trim(a, pad=8):
    im = Image.fromarray(a, 'RGBA')
    bb = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    bb = (max(bb[0]-pad, 0), max(bb[1]-pad, 0), min(bb[2]+pad, w), min(bb[3]+pad, h))
    return im.crop(bb)
onlight, ondark = trim(rgba_light), trim(rgba_dark)
# keep a tidy 960px-wide raster (retina for a ~40px-tall logo), plus the full-res trimmed one is not needed
def fit(im, width=960):
    return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
onlight, ondark = fit(onlight), fit(ondark)
onlight.save(A('web', 'rhome-logo-onlight.png'), optimize=True)
ondark.save(A('web', 'rhome-logo-ondark.png'), optimize=True)
onlight.save(P('rhome-logo-onlight.png'), optimize=True)  # for the static HTML pages
ondark.save(P('rhome-logo-ondark.png'), optimize=True)
print('logo', onlight.size)

# ---- favicons from the app icon ------------------------------------------------------------------
icon = Image.open(A('rhome-icon.png')).convert('RGBA')
def sq(n):
    return icon.resize((n, n), Image.LANCZOS)
sq(32).save(P('favicon-32.png'), optimize=True)
sq(192).save(P('favicon-192.png'), optimize=True)
sq(512).save(P('favicon-512.png'), optimize=True)
# apple-touch-icon must be opaque: place the tile on the brand navy so corners are not black
ati = Image.new('RGB', (180, 180), (26, 26, 46)); ati.paste(sq(180), (0, 0), sq(180))
ati.save(P('apple-touch-icon.png'), optimize=True)
icon.resize((256, 256), Image.LANCZOS).save(P('favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])

# ---- og:image 1200x630: logo on a clean light background ------------------------------------------
og = Image.new('RGB', (1200, 630), (255, 247, 243))
lg = onlight.copy(); lw = 760; lg = lg.resize((lw, round(lg.height * lw / lg.width)), Image.LANCZOS)
og.paste(lg, ((1200 - lw) // 2, (630 - lg.height) // 2), lg)
og.save(P('og-image.png'), optimize=True)
print('done')
