"""Turn an iPhone screen recording into the install guide's clip.

Usage: python tools/install-video.py <ScreenRecording.MP4> app/img/install/iphone.mp4

Trims (KEEP), blurs private things (BLUR), draws a ring where each tap is
(TAPS), drops the sound and compresses to a small H.264 MP4 that plays on
every phone. Also writes the poster (the first frame) next to it as .webp.
Needs ffmpeg and: pip install pillow

The numbers below are for the recording of 2026-11-03 (on workers.dev). A new
recording needs new ones: look at its frames, e.g.
  ffmpeg -i rec.MP4 -vf "fps=4,scale=390:-2" /tmp/f/%03d.png
and read times (frame n = (n-1)/4 s) and positions in those 390-wide frames.
Check every frame of the output for names and faces before publishing.
"""
import subprocess, sys, tempfile
from pathlib import Path
from PIL import Image, ImageDraw

src, out = sys.argv[1], Path(sys.argv[2])
W, H = 584, 1264  # half the recording; H.264 needs even sizes
K = W / 390  # measured coordinates → output

# Private things in the share sheet: the contacts row (names + photos) and the
# list's own apps. (t0, t1, x, y, w, h) – seconds in the recording, 390-wide frames.
BLUR = [
    (8.06, 8.20, 30, 340, 320, 450),   # the sheet growing (it appears at 8.05)
    (8.20, 9.30, 0, 428, 390, 134),    # contacts row, sheet half up
    (9.30, 9.60, 0, 186, 390, 378),    # ...while it's dragged up
    (9.60, 10.60, 0, 180, 390, 130),   # ...sheet full height
    (10.55, 10.85, 0, 116, 390, 194),  # ...scrolling away under the header
    (10.60, 12.20, 0, 716, 390, 128),  # Bitwarden / Grok at the bottom of the list (until the dialog covers it)
]
# Taps are invisible in a screen recording. (t0, t1, x, y, ring) – ring 0 for a button, 1 around an icon.
TAPS = [
    (6.95, 7.65, 187, 790, 0),    # dela-knappen
    (11.30, 11.95, 44, 532, 0),   # Lägg till på hemskärmen – on its ⊕, so the words stay readable
    (13.60, 14.30, 323, 85, 0),   # Lägg till
    (18.45, 19.20, 60, 98, 1),    # the new icon (pressed at 19.15) – a white ring on a white icon is invisible
]
KEEP = [(6.50, 14.45), (16.60, 23.19)]  # cut: Control Center, Safari's start page, the Mail folder, a long pause

# a tap marker: a light disc with a dark and a white edge, readable on light and dark screens
RINGS = [40, 64]  # radius in output px
tmp = Path(tempfile.mkdtemp())
for n, R in enumerate(RINGS):
    im = Image.new("RGBA", (2 * R, 2 * R), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((2, 2, 2 * R - 3, 2 * R - 3), fill=(255, 255, 255, 45), outline=(255, 255, 255, 230), width=4)
    d.ellipse((6, 6, 2 * R - 7, 2 * R - 7), outline=(30, 30, 30, 200), width=3)
    im.save(tmp / f"ring-{n}.png")

f = [f"[0:v]fps=30,scale={W}:{H}[v0]"]
cur = "v0"
for i, (t0, t1, x, y, w, h) in enumerate(BLUR):
    x, y, w, h = round(x * K), round(y * K), round(w * K), round(h * K)
    h = min(h, H - y)
    f.append(f"[{cur}]split[b{i}a][b{i}b]")
    f.append(f"[b{i}b]crop={w}:{h}:{x}:{y},boxblur=24:3[b{i}c]")
    f.append(f"[b{i}a][b{i}c]overlay={x}:{y}:enable='between(t,{t0},{t1})'[v{i + 1}]")
    cur = f"v{i + 1}"
for i, (t0, t1, cx, cy, n) in enumerate(TAPS):
    x, y = round(cx * K) - RINGS[n], round(cy * K) - RINGS[n]
    f.append(f"[{cur}][{n + 1}:v]overlay={x}:{y}:enable='between(t,{t0},{t1})'[r{i}]")
    cur = f"r{i}"
# blur and rings are placed in the recording's time, so cut last
f.append(f"[{cur}]split={len(KEEP)}" + "".join(f"[k{i}]" for i in range(len(KEEP))))
for i, (a, b) in enumerate(KEEP):
    f.append(f"[k{i}]trim={a}:{b},setpts=PTS-STARTPTS[p{i}]")
f.append("".join(f"[p{i}]" for i in range(len(KEEP))) + f"concat=n={len(KEEP)}:v=1:a=0,format=yuv420p[out]")

subprocess.run([
    "ffmpeg", "-v", "error", "-y", "-i", src,
    *[a for n in range(len(RINGS)) for a in ("-loop", "1", "-i", str(tmp / f"ring-{n}.png"))],
    "-filter_complex", ";".join(f), "-map", "[out]", "-an",
    # +faststart: the phone can start playing before the whole file is in
    "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-profile:v", "high", "-movflags", "+faststart",
    str(out),
], check=True)

# the poster: what shows before the clip plays (and while autoplay is blocked)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(out), "-frames:v", "1", str(tmp / "poster.png")], check=True)
Image.open(tmp / "poster.png").convert("RGB").save(out.with_suffix(".webp"), "WEBP", quality=72, method=6)
print(out, f"{out.stat().st_size // 1024} KB", out.with_suffix(".webp"))
