"""Trim team logos to their visible content and record their optical size.

Run after adding or replacing a logo in public/images/teams/:
    python scripts/normalize-logos.py

Follows Sanity's "logo soup" method (sanity.io/engineering/the-logo-soup-problem):
1. Crop each PNG to its non-transparent pixels, so built-in padding doesn't shrink a logo.
2. Width = aspect ** 0.5 * base (Dan Paquette's power formula): wide logos get wider but
   not as tall as square ones, tall crests get narrower, all with similar visual size.
3. Density: logos with more solid ink are scaled down a little and thin ones up
   (factor (median / density) ** 0.25, kept within 0.85-1.15).
Writes src/lib/logo-sizes.json: code -> [width, height] for a base size of 1.
"""
import json, pathlib, statistics
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIR = ROOT / "public" / "images" / "teams"

info = {}
for path in sorted(DIR.glob("*.png")):
    im = Image.open(path).convert("RGBA")
    alpha = im.getchannel("A")
    box = alpha.point(lambda a: 255 if a > 8 else 0).getbbox()
    if box and box != (0, 0, *im.size):
        im = im.crop(box)
        im.save(path, optimize=True)
    w, h = im.size
    a = im.getchannel("A").tobytes()
    density = sum(a) / (255 * len(a))
    info[path.stem] = {"ratio": w / h, "density": density, "trimmed": box != (0, 0, w, h) if box else False}

median = statistics.median(v["density"] for v in info.values())
out = {}
for code, v in info.items():
    width = v["ratio"] ** 0.5
    k = min(1.15, max(0.85, (median / v["density"]) ** 0.25))
    out[code] = [round(width * k, 3), round(width * k / v["ratio"], 3)]

(ROOT / "src" / "lib" / "logo-sizes.json").write_text(json.dumps(out, indent=1) + "\n")
for code, v in info.items():
    print(f"{code:5} ratio {v['ratio']:.2f} density {v['density']:.2f} -> {out[code]}")
