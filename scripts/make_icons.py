"""Generate PNG icons for the PWA and the Android app (run: python scripts/make_icons.py).

Рисует фирменный знак tr5pl (GDZ): голубая плитка, белая страница с галочкой и «плюс»
в круге. Без внешних картинок — те же пропорции, что в public/favicon.svg.
"""
import os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "icons")
os.makedirs(OUT, exist_ok=True)

C1 = (74, 198, 242)    # #4ac6f2
C2 = (22, 87, 196)     # #1657c4
PAGE_TOP = (255, 255, 255)
PAGE_BOTTOM = (219, 236, 253)
CHECK = (28, 108, 196)
BADGE = (140, 228, 255)
BADGE_STROKE = (17, 96, 184)
SS = 4  # supersampling


def _gradient(size):
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = min(1.0, max(0.0, x / size * 0.5 + y / size * 0.5))
            px[x, y] = (
                int(C1[0] + (C2[0] - C1[0]) * t),
                int(C1[1] + (C2[1] - C1[1]) * t),
                int(C1[2] + (C2[2] - C1[2]) * t),
            )
    return img


def _page(size):
    """Белая страница с мягким вертикальным градиентом."""
    img = Image.new("RGB", (size, size), PAGE_TOP)
    px = img.load()
    for y in range(size):
        t = y / size
        px_row = tuple(int(PAGE_TOP[i] + (PAGE_BOTTOM[i] - PAGE_TOP[i]) * t) for i in range(3))
        for x in range(size):
            px[x, y] = px_row
    return img


def draw_logo(size, full_bleed=False):
    size = int(size)
    s = size * SS
    tile = _gradient(s)

    if full_bleed:
        base = tile
    else:
        base = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        mask = Image.new("L", (s, s), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.235), fill=255)
        base.paste(tile, (0, 0), mask)

    def r(v):
        return int(v / 64 * s)

    # страница
    page = _page(r(30))
    page_mask = Image.new("L", page.size, 0)
    ImageDraw.Draw(page_mask).rounded_rectangle([0, 0, page.size[0] - 1, page.size[1] - 1],
                                               radius=int(page.size[0] * 0.22), fill=255)
    base.paste(page, (r(14), r(12)), page_mask)

    d = ImageDraw.Draw(base)
    # галочка
    w = max(1, int(r(4.4)))
    d.line([(r(21), r(32.5)), (r(26.4), r(38.1)), (r(37.6), r(26.2))], fill=CHECK, width=w, joint="curve")
    for (cx, cy) in ((r(21), r(32.5)), (r(26.4), r(38.1)), (r(37.6), r(26.2))):
        d.ellipse([cx - w // 2, cy - w // 2, cx + w // 2, cy + w // 2], fill=CHECK)
    # плюс в круге
    d.ellipse([r(37.5), r(30), r(55.5), r(48)], fill=BADGE)
    pw = max(1, int(r(3)))
    d.line([(r(46.5), r(33.8)), (r(46.5), r(44.2))], fill=BADGE_STROKE, width=pw)
    d.line([(r(41.3), r(39)), (r(51.7), r(39))], fill=BADGE_STROKE, width=pw)

    return base.resize((size, size), Image.LANCZOS)


def save(size, name, full_bleed=False):
    img = draw_logo(size, full_bleed=full_bleed)
    path = os.path.join(OUT, name)
    img.save(path, "PNG", optimize=True)
    print("wrote", path, img.size)


save(192, "icon-192.png")
save(512, "icon-512.png")
save(512, "maskable-512.png", full_bleed=True)
save(180, "apple-touch-icon.png")
save(32, "favicon-32.png")

# Android launcher bitmaps for API < 26 (adaptive XML covers 26+).
# Манифест ссылается и на иконку, и на roundIcon на один и тот же mipmap/ic_launcher,
# поэтому дубли ic_launcher_round не нужны — это ~35 КБ впустую в APK.
ANDROID_RES = os.path.join(os.path.dirname(__file__), "..", "android", "app", "src", "main", "res")
for density, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    folder = os.path.join(ANDROID_RES, f"mipmap-{density}")
    os.makedirs(folder, exist_ok=True)
    for stale in ("ic_launcher_round.png", "ic_launcher_round.webp"):
        path = os.path.join(folder, stale)
        if os.path.exists(path):
            os.remove(path)
    # WebP без потерь: заметно легче PNG при том же качестве, поддержка с Android 4.2.
    img = draw_logo(px)
    img.save(os.path.join(folder, "ic_launcher.webp"), "WEBP", lossless=True, quality=90, method=6)
    print("wrote", folder)
