"""Draws the app icon: 音 ("on", sound) in white on grey. Run: python scripts/make_icon.py [variant] [outdir]
Variants: a (gothic), b (mincho with ring), c (gothic with sound lines). Writes icon.png (1024, no
alpha, as iOS requires), splash-icon.png (transparent) and favicon.png."""
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = 1024
FONTS = {
    'gothic': 'C:/Windows/Fonts/YuGothB.ttc',
    'mincho': 'C:/Windows/Fonts/yumindb.ttf',
}

def background():
    # Soft vertical grey gradient: #3a3a3a at the top to #1c1c1c at the bottom.
    img = Image.new('RGB', (S, S))
    d = ImageDraw.Draw(img)
    for y in range(S):
        t = y / (S - 1)
        v = round(0x3a + (0x1c - 0x3a) * t)
        d.line([(0, y), (S, y)], fill=(v, v, v))
    return img

def glyph(font_path, size, fill=(242, 242, 242, 255)):
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    f = ImageFont.truetype(font_path, size)
    box = d.textbbox((0, 0), '音', font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((S - w) / 2 - box[0], (S - h) / 2 - box[1]), '音', font=f, fill=fill)
    return layer

def draw(variant):
    mark = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    if variant == 'a':
        mark.alpha_composite(glyph(FONTS['gothic'], 600))
    elif variant == 'b':
        d = ImageDraw.Draw(mark)
        r = 400
        d.ellipse([S/2 - r, S/2 - r, S/2 + r, S/2 + r], outline=(200, 200, 200, 255), width=14)
        mark.alpha_composite(glyph(FONTS['mincho'], 520))
    else:
        d = ImageDraw.Draw(mark)
        g = glyph(FONTS['gothic'], 520)
        mark.alpha_composite(g)
        # Two sound arcs on each side, fading outward.
        for i, (r, a) in enumerate([(380, 200), (450, 110)]):
            box = [S/2 - r, S/2 - r, S/2 + r, S/2 + r]
            d.arc(box, start=-35, end=35, fill=(220, 220, 220, a), width=18)
            d.arc(box, start=145, end=215, fill=(220, 220, 220, a), width=18)
    return mark

def main():
    variant = sys.argv[1] if len(sys.argv) > 1 else 'a'
    out = sys.argv[2] if len(sys.argv) > 2 else 'assets'
    mark = draw(variant)
    # Faint shadow under the mark for depth.
    shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 110), mask=mark.split()[3])
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    icon = background().convert('RGBA')
    icon.alpha_composite(shadow, (0, 10))
    icon.alpha_composite(mark)
    icon.convert('RGB').save(f'{out}/icon.png')
    mark.save(f'{out}/splash-icon.png')
    icon.convert('RGB').resize((48, 48), Image.LANCZOS).save(f'{out}/favicon.png')

if __name__ == '__main__':
    main()
