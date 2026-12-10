"""Makes the app icons in images/icons/ from the same drawing as favicon.svg.

Usage: python tools/icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "images" / "icons"
A, B = (0x5B, 0x4C, 0xE6), (0x8B, 0x5C, 0xF6)  # the logo's gradient


def bez(p0, p1, p2, p3, n=24):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        pts.append(tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3)))
    return pts


def book():
    """The open book from favicon.svg, in its 64x64 units."""
    pts = [(16, 20)]
    pts += bez((16, 20), (22, 18), (27, 19), (32, 23))[1:]
    pts += bez((32, 23), (37, 19), (42, 18), (48, 20))[1:]
    pts.append((48, 44))
    pts += bez((48, 44), (42, 42), (37, 43), (32, 47))[1:]
    pts += bez((32, 47), (27, 43), (22, 42), (16, 44))[1:]
    pts.append((16, 20))
    return pts


def icon(size, maskable=False):
    s = 4  # draw big, then shrink, for smooth edges
    big = size * s
    grad = Image.new("RGB", (big, big))
    px = grad.load()
    for y in range(big):
        for x in range(big):
            t = (x + y) / (2 * big - 2)
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(A, B))
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    mask = Image.new("L", (big, big), 0)
    if maskable:
        ImageDraw.Draw(mask).rectangle((0, 0, big, big), fill=255)
    else:
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius=big * 16 // 64, fill=255)
    img.paste(grad, (0, 0), mask)
    # Maskable icons get cropped to a circle on some phones: shrink the book a little to stay inside it.
    scale = big / 64 * (0.9 if maskable else 1)
    off = (big - 64 * scale) / 2
    pts = [(off + x * scale, off + y * scale) for x, y in book()]
    d = ImageDraw.Draw(img)
    w = round(3.5 * scale)
    d.line(pts, fill="white", width=w, joint="curve")
    d.line([(off + 32 * scale, off + 23 * scale), (off + 32 * scale, off + 47 * scale)], fill="white", width=w)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    icon(192).save(OUT / "icon-192.png", optimize=True)
    icon(512).save(OUT / "icon-512.png", optimize=True)
    icon(512, maskable=True).save(OUT / "maskable-512.png", optimize=True)
    # iPhones add their own rounded corners and dislike see-through icons.
    icon(180, maskable=True).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
    print("icons saved to", OUT)
