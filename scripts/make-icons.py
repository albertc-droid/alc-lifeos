"""Draws every LifeOS icon from one mark: "Buddy", a wobbly ember blob with googly eyes and a small grin, on ink.

Run from the repo root after `npm install` (needs Pillow): python3 scripts/make-icons.py
Writes assets/ (app, Android adaptive, favicon) and public/icons/ (PWA, Apple touch icon).
Chosen by the user 2026-11-30 (replaced the serif "L." mark).
"""
import math
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

INK = (31, 30, 28, 255)        # tokens light.ink
PAPER = (246, 245, 242, 255)   # tokens light.block
EMBER = (226, 106, 69, 255)    # tokens dark.ember
CLEAR = (0, 0, 0, 0)
D = 2048  # design canvas; everything below is drawn in these units, centred on (1024, 1024)


def _arc(d: ImageDraw.ImageDraw, box, a0, a1, w, fill):
    """Arc with round ends."""
    d.arc(box, a0, a1, fill=fill, width=w)
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    rx, ry = (box[2] - box[0]) / 2 - w / 2, (box[3] - box[1]) / 2 - w / 2
    for a in (a0, a1):
        x, y = cx + rx * math.cos(math.radians(a)), cy + ry * math.sin(math.radians(a))
        d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=fill)


def _body_mask() -> Image.Image:
    m = Image.new("L", (D, D), 0)
    pts = []
    for i in range(720):
        a = math.radians(i / 2)
        r = 640 + 70 * math.sin(3 * a + 0.6) + 40 * math.cos(5 * a)
        pts.append((1024 + r * math.cos(a), 1056 + r * 0.92 * math.sin(a)))
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m.rotate(-12, resample=Image.BICUBIC, center=(1024, 1024))


EYES = [(800, 836, 190), (1230, 836, 160)]  # x, y, radius
MOUTH = ((880, 1096, 1180, 1306), 20, 160, 60)


def buddy(mono=False) -> Image.Image:
    """Buddy on a transparent D×D layer. mono: one-colour silhouette (eyes and grin cut out) for themed icons."""
    layer = Image.new("RGBA", (D, D), CLEAR)
    body = _body_mask()
    if mono:
        holes = Image.new("L", (D, D), 0)
        hd = ImageDraw.Draw(holes)
        for x, y, r in EYES:
            hd.ellipse((x - r, y - r, x + r, y + r), fill=255)
        _arc(hd, *MOUTH, 255)
        dots = Image.new("L", (D, D), 0)
        dd = ImageDraw.Draw(dots)
        for x, y, r in EYES:
            px, py, pr = x + r * 0.3, y - r * 0.3, r * 0.45
            dd.ellipse((px - pr, py - pr, px + pr, py + pr), fill=255)
        alpha = ImageChops.add(ImageChops.subtract(body, holes), dots)
        layer.paste((255, 255, 255, 255), (0, 0), alpha)
        return layer
    layer.paste(EMBER, (0, 0), body)
    d = ImageDraw.Draw(layer)
    for x, y, r in EYES:
        d.ellipse((x - r, y - r, x + r, y + r), fill=PAPER)
        px, py, pr = x + r * 0.3, y - r * 0.3, r * 0.45  # pupils look up and to the right
        d.ellipse((px - pr, py - pr, px + pr, py + pr), fill=INK)
    _arc(d, *MOUTH, INK)
    return layer


def icon(size: int, scale: float, bg, mono=False) -> Image.Image:
    """Buddy at `scale` (1 = design size) centred on a size×size square of `bg`."""
    canvas = Image.new("RGBA", (D, D), bg)
    b = buddy(mono)
    if scale != 1:
        s = int(D * scale)
        b = b.resize((s, s), Image.LANCZOS)
    off = (D - b.size[0]) // 2
    canvas.alpha_composite(b, (off, off))
    return canvas.resize((size, size), Image.LANCZOS)


def save(im: Image.Image, path: str, rgb=False):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    (im.convert("RGB") if rgb else im).save(p, optimize=True)
    print("wrote", p, im.size)


# App icon (iOS needs no transparency) and its PWA / Apple touch copies.
full = icon(1024, 1.08, INK)
save(full, "assets/icon.png", rgb=True)
save(full.resize((180, 180), Image.LANCZOS), "public/icons/apple-touch-icon.png", rgb=True)
save(full.resize((192, 192), Image.LANCZOS), "public/icons/icon-192.png", rgb=True)
save(full.resize((512, 512), Image.LANCZOS), "public/icons/icon-512.png", rgb=True)
save(icon(512, 0.9, INK), "public/icons/maskable-512.png", rgb=True)  # inside the 80% safe circle
save(icon(48, 1.15, INK), "assets/favicon.png", rgb=True)  # a touch bigger so the eyes survive at tab size

# Android adaptive icon: foreground inside the 66% safe zone, solid ink background, monochrome for themed icons.
save(icon(1024, 0.78, CLEAR), "assets/android-icon-foreground.png")
save(Image.new("RGBA", (1024, 1024), INK), "assets/android-icon-background.png")
save(icon(1024, 0.78, CLEAR, mono=True), "assets/android-icon-monochrome.png")

# In-app mark (desktop sidebar): Buddy on transparent, drawn at 3× for sharp screens.
save(icon(192, 1.2, CLEAR), "assets/buddy-mark.png")
