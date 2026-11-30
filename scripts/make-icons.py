"""Draws every LifeOS icon from one mark: a serif "L" with an ember full stop on ink.

Run from the repo root after `npm install` (needs Pillow): python3 scripts/make-icons.py
Writes assets/ (app, Android adaptive, favicon) and public/icons/ (PWA, Apple touch icon).
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

INK = (31, 30, 28, 255)        # tokens light.ink
PAPER = (246, 245, 242, 255)   # tokens light.block
EMBER = (226, 106, 69, 255)    # tokens dark.ember (reads better on ink)
FONT = Path("node_modules/@expo-google-fonts/newsreader/500Medium/Newsreader_500Medium.ttf")
S = 1024


def mark(size: int, scale: float, bg, fg, dot) -> Image.Image:
    """The mark centred on a size×size canvas; scale = cap height / size."""
    big = size * 4  # supersample, then downscale for smooth edges
    im = Image.new("RGBA", (big, big), bg)
    d = ImageDraw.Draw(im)
    font = ImageFont.truetype(str(FONT), int(big * scale / 0.66))  # Newsreader cap height ≈ 0.66 em
    l0, t0, r0, b0 = d.textbbox((0, 0), "L", font=font)
    w, h = r0 - l0, b0 - t0
    r = int(h * 0.085)  # full-stop radius
    gap = int(h * 0.06)
    total = w + gap + 2 * r
    x = (big - total) // 2 - l0
    y = (big - h) // 2 - t0
    d.text((x, y), "L", font=font, fill=fg)
    cx = x + l0 + w + gap + r
    cy = y + t0 + h - r
    if dot:
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=dot)
    return im.resize((size, size), Image.LANCZOS)


def save(im: Image.Image, path: str, rgb=False):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    (im.convert("RGB") if rgb else im).save(p, optimize=True)
    print("wrote", p, im.size)


# App icon (iOS needs no transparency) and its PWA / Apple touch copies.
full = mark(S, 0.44, INK, PAPER, EMBER)
save(full, "assets/icon.png", rgb=True)
save(full.resize((180, 180), Image.LANCZOS), "public/icons/apple-touch-icon.png", rgb=True)
save(full.resize((192, 192), Image.LANCZOS), "public/icons/icon-192.png", rgb=True)
save(full.resize((512, 512), Image.LANCZOS), "public/icons/icon-512.png", rgb=True)
# Maskable: the mark inside the 80% safe zone.
save(mark(512, 0.34, INK, PAPER, EMBER), "public/icons/maskable-512.png", rgb=True)
save(mark(48, 0.5, INK, PAPER, EMBER), "assets/favicon.png", rgb=True)

# Android adaptive icon: foreground inside the 66% safe zone, solid ink background, monochrome for themed icons.
clear = (0, 0, 0, 0)
save(mark(S, 0.30, clear, PAPER, EMBER), "assets/android-icon-foreground.png")
save(Image.new("RGBA", (S, S), INK), "assets/android-icon-background.png")
save(mark(S, 0.30, clear, (255, 255, 255, 255), (255, 255, 255, 255)), "assets/android-icon-monochrome.png")
