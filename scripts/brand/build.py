"""Build the web logo files from the center's logo.

Run from the repo root:  python3 scripts/brand/build.py [path/to/logo]

The source is the designer's logo: white on the petrol background
(brand/incoming/logo/Logo.psd by default). Any format macOS `sips` can
read works, so swap in a PNG/PDF export when the SVG/AI arrives.

Writes, for both apps:
  public/brand/logo-{white,petrol}.png        stacked logo (primary)
  public/brand/logo-horizontal-{white,petrol}.png
  public/brand/mark-{white,petrol}.png        the Z icon alone
  public/brand/wordmark-{white,petrol}.png    name + tagline
  public/brand/name-{white,petrol}.png        the name "مركز زاد" alone (small sizes)
  src/app/icon.png, src/app/apple-icon.png    tab and home-screen icons
and for the site: src/app/opengraph-image.png (link previews).
"""

import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "brand/incoming/logo/Logo.psd")

PETROL = (0, 83, 98)  # #005362
MINT = (144, 222, 204)  # #90decc
WHITE = (255, 255, 255)
APPS = ["apps/dashboard", "apps/site"]


def read_source(path):
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "logo.png")
        subprocess.run(["sips", "-s", "format", "png", path, "--out", out],
                       check=True, capture_output=True)
        return Image.open(out).convert("RGB")


def to_alpha(im):
    """White logo on a dark background -> an alpha mask (white = opaque)."""
    bg = im.getpixel((2, 2))[0]
    red = im.getchannel("R")
    return red.point(lambda v: max(0, min(255, round((v - bg) * 255 / (255 - bg)))))


def bands(mask, gap=40):
    """Horizontal bands of content, merging runs closer than `gap` rows."""
    w, h = mask.size
    px = mask.load()
    rows = [any(px[x, y] > 60 for x in range(0, w, 2)) for y in range(h)]
    runs, start = [], None
    for y, on in enumerate(rows + [False]):
        if on and start is None:
            start = y
        elif not on and start is not None:
            if runs and start - runs[-1][1] < gap:
                runs[-1] = (runs[-1][0], y)
            else:
                runs.append((start, y))
            start = None
    return runs


def tight(mask, box):
    part = mask.crop(box)
    l, t, r, b = part.getbbox()
    return mask.crop((box[0] + l, box[1] + t, box[0] + r, box[1] + b))


def colored(mask, rgb):
    im = Image.new("RGBA", mask.size, rgb + (0,))
    im.putalpha(mask)
    return im


def fit(im, height=None, width=None):
    w, h = im.size
    if height:
        return im.resize((round(w * height / h), height), Image.LANCZOS)
    return im.resize((width, round(h * width / w)), Image.LANCZOS)


def horizontal(mark, word):
    """Mark on the right (Arabic reads right to left), name on the left."""
    h = word.size[1]
    mark = fit(mark, height=round(h * 0.95))
    gap = round(h * 0.18)
    out = Image.new("L", (word.size[0] + gap + mark.size[0], h), 0)
    out.paste(word, (0, 0))
    out.paste(mark, (word.size[0] + gap, (h - mark.size[1]) // 2))
    return out


def icon(mark, size):
    im = Image.new("RGBA", (size, size), PETROL + (255,))
    m = colored(fit(mark, height=round(size * 0.62)), WHITE)
    im.alpha_composite(m, ((size - m.size[0]) // 2, (size - m.size[1]) // 2))
    return im


def pattern(size, radius, color, alpha):
    """The guide's overlapping-circles pattern (p. 14)."""
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for cx in range(-radius, size[0] + radius, radius):
        for cy in range(-radius, size[1] + radius, radius):
            d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius),
                      outline=color + (alpha,), width=2)
    return layer


def og_image(logo):
    im = Image.new("RGBA", (1200, 630), PETROL + (255,))
    im.alpha_composite(pattern(im.size, 90, MINT, 40))
    plate = Image.new("RGBA", (560, 560), PETROL + (255,))
    im.alpha_composite(plate, (320, 35))
    m = colored(fit(logo, height=470), WHITE)
    im.alpha_composite(m, ((1200 - m.size[0]) // 2, (630 - m.size[1]) // 2))
    return im.convert("RGB")


def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, optimize=True)
    print("  ", os.path.relpath(path, ROOT), im.size)


def main():
    src = read_source(SOURCE)
    mask = to_alpha(src)
    found = bands(mask)
    if len(found) < 3:
        sys.exit(f"Expected mark, name and tagline bands, found {found}")
    w = mask.size[0]
    mark = tight(mask, (0, found[0][0], w, found[0][1]))
    word = tight(mask, (0, found[1][0], w, found[-1][1]))
    name = tight(mask, (0, found[1][0], w, found[1][1]))
    logo = mask.crop(mask.getbbox())
    flat = horizontal(mark, word)

    files = {
        "logo": fit(logo, width=900),
        "logo-horizontal": fit(flat, height=240),
        "mark": fit(mark, height=400),
        "wordmark": fit(word, height=240),
        "name": fit(name, height=160),
    }
    for app in APPS:
        print(app)
        for name, m in files.items():
            save(colored(m, WHITE), os.path.join(ROOT, app, f"public/brand/{name}-white.png"))
            save(colored(m, PETROL), os.path.join(ROOT, app, f"public/brand/{name}-petrol.png"))
        save(icon(mark, 512), os.path.join(ROOT, app, "src/app/icon.png"))
        save(icon(mark, 180).convert("RGB"), os.path.join(ROOT, app, "src/app/apple-icon.png"))
    save(og_image(logo), os.path.join(ROOT, "apps/site/src/app/opengraph-image.png"))


if __name__ == "__main__":
    main()
