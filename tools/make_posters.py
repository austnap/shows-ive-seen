#!/usr/bin/env python3
"""Makes the poster images and colors the site uses from standalone/covers/.

For each cover: standalone/posters/s/<id>.jpg (small), standalone/posters/l/<id>.jpg
(large), both cut to one poster shape, and its color in standalone/posters/colors.json.
Photos added on the site itself don't need this; the page handles those in the browser.

Needs Pillow. Run from the repo root: python3 tools/make_posters.py
"""
import colorsys, json, pathlib
from PIL import Image, ImageFilter

SRC = pathlib.Path("standalone/covers")
OUT = pathlib.Path("standalone/posters")
SHAPE = 0.7          # width / height of every poster
MIN_CONTRAST = 6.4   # white text on the color


def luminance(rgb):
    lin = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in rgb]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def color(im):
    """The most vivid common color, darkened until white text reads on it."""
    w, h = im.size
    small = im.crop((0, int(h * 0.22), w, int(h * 0.95))).resize((80, 100)).quantize(14).convert("RGB")
    best = None
    for count, rgb in small.getcolors(9999):
        hue, light, sat = colorsys.rgb_to_hls(*[v / 255 for v in rgb])
        chroma = sat * (1 - abs(2 * light - 1))
        score = (chroma + 0.04) * (count / 8000) ** 0.5
        if best is None or score > best[0]:
            best = (score, hue, sat, chroma)
    _, hue, sat, chroma = best
    sat = min(0.72, max(0.12, sat)) if chroma > 0.08 else 0.1
    light = 0.46
    while 1.05 / (luminance(colorsys.hls_to_rgb(hue, light, sat)) + 0.05) < MIN_CONTRAST:
        light -= 0.01
    return "#%02x%02x%02x" % tuple(round(v * 255) for v in colorsys.hls_to_rgb(hue, light, sat))


def shape(im):
    """Trim photos that are close to poster shape; put the rest on a blurred backdrop."""
    w, h = im.size
    if 0.58 < w / h < 0.84:
        if w / h > SHAPE:
            nw = round(h * SHAPE)
            x = (w - nw) // 2
            return im.crop((x, 0, x + nw, h))
        nh = round(w / SHAPE)
        y = (h - nh) // 4
        return im.crop((0, y, w, y + nh))
    bw, bh = 700, 1000
    k = max(bw / w, bh / h)
    back = im.resize((round(w * k) + 1, round(h * k) + 1))
    x, y = (back.width - bw) // 2, (back.height - bh) // 2
    back = back.crop((x, y, x + bw, y + bh)).filter(ImageFilter.GaussianBlur(34)).point(lambda v: int(v * 0.6))
    k = min(bw / w, bh / h)
    front = im.resize((round(w * k), round(h * k)), Image.LANCZOS)
    back.paste(front, ((bw - front.width) // 2, (bh - front.height) // 2))
    return back


colors = {}
for size in ("s", "l"):
    (OUT / size).mkdir(parents=True, exist_ok=True)
for path in sorted(SRC.glob("*.jpg")):
    im = shape(Image.open(path).convert("RGB"))
    colors[path.stem] = color(im)
    im.resize((168, 240), Image.LANCZOS).save(OUT / "s" / path.name, quality=76)
    im.resize((630, 900), Image.LANCZOS).save(OUT / "l" / path.name, quality=78, progressive=True)
(OUT / "colors.json").write_text(json.dumps(colors, indent=0) + "\n")
print(len(colors), "posters")
