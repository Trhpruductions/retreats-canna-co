"""Builds the web copies of the Retreats Canna Co. concept art.

The originals in brand/concepts/ are never edited. Each copy is the whole
image, resized with its proportions kept, saved as WebP for the site.

These are concept renderings only: nothing in them has been produced. The site
always shows them with a "concept art" label and caption (ConceptArt.tsx).

Run from the project root:  python scripts/concept-assets.py
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "brand" / "concepts"
OUT = ROOT / "public" / "concepts"
NAMES = ["product-lineup", "brand-world"]
WIDTHS = [768, 1152, 1536]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name in NAMES:
        src = Image.open(SRC / f"{name}.png").convert("RGB")
        for width in WIDTHS:
            height = round(src.height * width / src.width)
            img = src if width == src.width else src.resize((width, height), Image.LANCZOS)
            path = OUT / f"{name}-{width}.webp"
            img.save(path, "WEBP", quality=82, method=6)
            print(f"{path.relative_to(ROOT)}  {width}x{height}  {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
