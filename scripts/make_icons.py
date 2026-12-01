"""Generate PNG icons for the PWA and the Android app (run: python scripts/make_icons.py)."""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "icons")
os.makedirs(OUT, exist_ok=True)

C1 = (99, 102, 241)   # indigo
C2 = (168, 85, 247)   # violet
BG = (11, 16, 32)


def font(size, bold=True):
    candidates = [
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/segoeuib.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                pass
    return ImageFont.load_default()


def rounded_mask(size, radius):
    mask = Image.new("L", (size * 4, size * 4), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=radius * 4, fill=255)
    return mask.resize((size, size), Image.LANCZOS)


def gradient(size, full_bleed=False):
    img = Image.new("RGB", (size, size), BG)
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x / size * 0.45 + y / size * 0.55)
            r = int(C1[0] + (C2[0] - C1[0]) * t)
            g = int(C1[1] + (C2[1] - C1[1]) * t)
            b = int(C1[2] + (C2[2] - C1[2]) * t)
            px[x, y] = (r, g, b)
    if not full_bleed:
        # dark outer frame gives the rounded tile a nice edge on any background
        frame = Image.new("RGB", (size, size), BG)
        frame.paste(img, (0, 0), rounded_mask(size, int(size * 0.23)))
        img = frame
    return img


def label(img, text_size, with_ai=True):
    size = img.size[0]
    d = ImageDraw.Draw(img)
    f = font(text_size)
    text = "ГДЗ"
    bbox = d.textbbox((0, 0), text, font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    y = size // 2 - th // 2 - bbox[1] - (size * 0.04 if with_ai else 0)
    x = size // 2 - tw // 2 - bbox[0]
    d.text((x, y), text, font=f, fill=(255, 255, 255, 255))
    if with_ai:
        small = font(int(size * 0.10))
        b2 = d.textbbox((0, 0), "AI", font=small)
        w2 = b2[2] - b2[0]
        d.rounded_rectangle(
            [size // 2 - w2 // 2 - size * 0.045, y + th + size * 0.035,
             size // 2 + w2 // 2 + size * 0.045, y + th + size * 0.16],
            radius=size * 0.045, fill=(255, 255, 255, 40)
        )
        d.text((size // 2 - w2 // 2, y + th + size * 0.045), "AI", font=small, fill=(255, 255, 255, 255))
    return img


def save(size, name, full_bleed=False):
    img = gradient(size, full_bleed)
    scale = 0.30 if full_bleed else 0.34
    img = label(img, int(size * scale), with_ai=size >= 192)
    path = os.path.join(OUT, name)
    img.save(path, "PNG", optimize=True)
    print("wrote", path, img.size)


save(192, "icon-192.png")
save(512, "icon-512.png")
save(512, "maskable-512.png", full_bleed=True)
save(180, "apple-touch-icon.png")
save(32, "favicon-32.png")


# Android launcher bitmaps for API < 26 (adaptive XML covers 26+).
ANDROID_RES = os.path.join(os.path.dirname(__file__), "..", "android", "app", "src", "main", "res")
for density, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    folder = os.path.join(ANDROID_RES, f"mipmap-{density}")
    os.makedirs(folder, exist_ok=True)
    img = label(gradient(px), int(px * 0.34), with_ai=px >= 72)
    for name in ("ic_launcher.png", "ic_launcher_round.png"):
        img.save(os.path.join(folder, name), "PNG", optimize=True)
    print("wrote", folder)
