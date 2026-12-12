"""Makes the app icons in images/icons/ from the same drawing as favicon.svg.

Usage: python tools/icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "images" / "icons"
GREEN, PAPER, YELLOW = (0x0D, 0x4A, 0x3F), (0xFB, 0xF8, 0xEA), (0xFF, 0xD7, 0x5E)


def bez(p0, p1, p2, p3, n=24):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        pts.append(tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3)))
    return pts


def pages():
    """The two pages of the open book in favicon.svg, in its 64x64 units."""
    left = bez((30, 22.6), (25.5, 19.5), (19.8, 18.1), (14, 18.5)) + [(14, 43.7)]
    left += bez((14, 43.7), (19.8, 43.3), (25.5, 44.7), (30, 47.8))[1:]
    right = [(64 - x, y) for x, y in left]
    return left, right


RIBBON = [(40, 20.3), (47, 18.8), (47, 32), (43.5, 29.4), (40, 32)]


def icon(size, maskable=False):
    s = 4  # draw big, then shrink, for smooth edges
    big = size * s
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle((0, 0, big, big), fill=GREEN)
    else:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=big * 15 // 64, fill=GREEN)
    # Maskable icons get cropped to a circle on some phones: shrink the drawing to stay inside it.
    scale = big / 64 * (0.8 if maskable else 1)
    off = (big - 64 * scale) / 2
    tr = lambda pts: [(off + x * scale, off + y * scale) for x, y in pts]
    for page in pages():
        d.polygon(tr(page), fill=PAPER)
    d.polygon(tr(RIBBON), fill=YELLOW)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    icon(192).save(OUT / "icon-192.png", optimize=True)
    icon(512).save(OUT / "icon-512.png", optimize=True)
    icon(512, maskable=True).save(OUT / "maskable-512.png", optimize=True)
    # iPhones add their own rounded corners and dislike see-through icons.
    icon(180, maskable=True).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
    print("icons saved to", OUT)
