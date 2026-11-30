"""Builds every web copy of the official Retreats Canna Co. emblem.

The original artwork (brand/retreats-canna-co-emblem-original.png) is never
edited. Each copy here is the whole emblem, resized with its proportions kept:
nothing is cropped, recoloured, redrawn or re-lettered. Square icons place the
whole emblem on a square canvas rather than cutting it to fit.

Run from the project root:  python scripts/brand-assets.py
"""
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "brand" / "retreats-canna-co-emblem-original.png"
OUT = ROOT / "public" / "brand"
INK = (6, 7, 7, 255)  # the site's deep black


def emblem() -> Image.Image:
    return Image.open(SRC).convert("RGBA")


def resized(width: int) -> Image.Image:
    src = emblem()
    height = round(src.height * width / src.width)
    return src.resize((width, height), Image.LANCZOS)


def on_square(size: int, background, fill: float) -> Image.Image:
    """The whole emblem centred on a square canvas, `fill` of its width."""
    canvas = Image.new("RGBA", (size, size), background)
    mark = resized(round(size * fill))
    canvas.alpha_composite(mark, ((size - mark.width) // 2, (size - mark.height) // 2))
    return canvas


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    src = emblem()
    print(f"original: {src.size[0]}x{src.size[1]} {src.mode}")

    # Page copies (transparent background, for the dark site).
    for width in (1536, 960, 640, 320, 160):
        img = src if width == src.width else resized(width)
        path = OUT / f"emblem-{width}.webp"
        img.save(path, "WEBP", quality=92, method=6, exact=True)
        print(f"{path.name}: {img.size[0]}x{img.size[1]}  {path.stat().st_size // 1024} KB")

    # Icons: the whole emblem on a square, never cropped.
    on_square(512, (0, 0, 0, 0), 1.0).save(OUT / "icon-512.png")
    on_square(192, (0, 0, 0, 0), 1.0).save(OUT / "icon-192.png")
    on_square(180, INK, 0.94).convert("RGB").save(OUT / "apple-touch-icon.png")
    on_square(512, INK, 0.9).convert("RGB").save(OUT / "icon-maskable-512.png")
    ico = on_square(256, (0, 0, 0, 0), 1.0)
    ico.save(ROOT / "public" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    on_square(32, (0, 0, 0, 0), 1.0).save(OUT / "favicon-32.png")
    print("icons written")


if __name__ == "__main__":
    sys.exit(main())
