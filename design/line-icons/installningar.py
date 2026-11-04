"""Draw the Inställningar tab icon: a cog in the flowing line style of the others.

The other tab icons came from an image generator; this one is drawn in code to
match them: a heavy round pen line (about 50/1024 of the canvas) that swells
and thins a little, soft rounded teeth, and an inner ring left open at the upper
right like the information icon's.

    python design/line-icons/installningar.py      # needs Pillow + NumPy

writes design/line-icons/installningar.png (1254 px, transparent) and the app's
256 px copy, app/icons/ui/line/installningar.png.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).parent
SIZE = 1254          # the same canvas as the generated icons
SS = 3               # drawn 3x larger, then scaled down for smooth edges
C = SIZE * SS / 2
PEN = 62 * SS        # line width: ~50 px on a 1024 canvas

TEETH = 8
R_OUT, R_IN = 515, 395   # tooth tips and the valleys between them
RING = 165               # the inner ring
GAP = (-62, -22)         # where the inner ring stays open, in degrees (0 = right, -90 = up)


def tooth_wave(t):
    """1 on a tooth, 0 between teeth, with soft shoulders (a rounded square wave)."""
    s = math.sin(TEETH * t)
    return (math.tanh(2.4 * s) / math.tanh(2.4) + 1) / 2


def pen(draw, points, swell):
    """Ink a path by stamping round nibs close together: round ends and joins for free.
    swell(i) gives each point's width factor, so the line breathes like a brush pen."""
    for i, (x, y) in enumerate(points):
        r = PEN * swell(i) / 2
        draw.ellipse((x - r, y - r, x + r, y + r), fill=255)


def main():
    img = Image.new("L", (SIZE * SS, SIZE * SS), 0)
    draw = ImageDraw.Draw(img)

    # the cog: radius follows the tooth wave, with a slight hand-drawn wobble
    n = 4000
    cog = []
    for k in range(n):
        t = 2 * math.pi * k / n + math.pi / TEETH / 2   # a tooth straight up
        r = R_IN + (R_OUT - R_IN) * tooth_wave(t) + 6 * math.sin(3 * t + 0.7)
        cog.append((C + r * SS * math.cos(t), C + r * SS * math.sin(t)))
    pen(draw, cog, lambda i: 1 + 0.07 * math.sin(2 * math.pi * i / n * 2 + 1.1))

    # the inner ring, open at the upper right; it thins a touch towards its ends
    a0, a1 = math.radians(GAP[1]), math.radians(GAP[0] + 360)
    m = 1500
    ring = [(C + RING * SS * math.cos(a), C + RING * SS * math.sin(a))
            for a in np.linspace(a0, a1, m)]
    pen(draw, ring, lambda i: 0.86 + 0.14 * math.sin(math.pi * i / (m - 1)))

    big = img.resize((SIZE, SIZE), Image.LANCZOS)
    out = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    out.putalpha(big)
    out.save(HERE / "installningar.png")
    out.resize((256, 256), Image.LANCZOS).save(HERE.parent.parent / "app/icons/ui/line/installningar.png")


if __name__ == "__main__":
    main()
