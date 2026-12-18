"""Draws assets/glow.png: the soft light grey at the top of every screen, fading into the app's
background (D77). Run: python scripts/make_glow.py
Dithered (a little noise before rounding), because a plain dark gradient shows stripes on a phone.
TOP and BASE must match c.glow and c.bg in src/theme.ts: the header is TOP, the screen is BASE."""
import random
from PIL import Image

W, H = 390, 520
TOP, BASE = 0x2C, 0x0D

random.seed(1)
img = Image.new('RGB', (W, H))
px = img.load()
for y in range(H):
    left = 1 - y / (H - 1)
    v = BASE + (TOP - BASE) * left * left
    for x in range(W):
        # The first and last rows are exact, so there is no seam with the header or the screen.
        g = round(v) if y in (0, H - 1) else int(v + random.random())
        px[x, y] = (g, g, g)
img.save('assets/glow.png', optimize=True)
