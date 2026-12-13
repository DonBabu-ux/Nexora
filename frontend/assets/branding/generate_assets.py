#!/usr/bin/env python3
"""Generate Kenya Konnect brand assets: KK shield logo set, launcher PNGs,
master splash poster, and 20 distinct alternative splash compositions.
All artwork is procedural (PIL) so it is reproducible offline; no stock
photography or network access is used. Run from repo root:
    python3 frontend/assets/branding/generate_assets.py
"""
import json
import math
import os
import random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
BRAND = os.path.join(ROOT, 'frontend', 'assets', 'branding')
SPLASH_MASTER = os.path.join(ROOT, 'frontend', 'assets', 'splash', 'master')
SPLASH_ALT = os.path.join(ROOT, 'frontend', 'assets', 'splash', 'alternatives')
SPLASH_META = os.path.join(ROOT, 'frontend', 'assets', 'splash', 'metadata')
RES = os.path.join(ROOT, 'frontend', 'android', 'app', 'src', 'main', 'res')
for d in [BRAND, SPLASH_MASTER, SPLASH_ALT, SPLASH_META]:
    os.makedirs(d, exist_ok=True)

FONT_BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
NAVY = (5, 13, 31)
NAVY2 = (11, 30, 53)
SILVER = (205, 220, 235)
PINK = (255, 79, 139)
BLUE = (76, 141, 255)
CYAN = (80, 200, 255)
RED = (212, 61, 42)
GREEN = (25, 183, 101)
BLACK = (17, 17, 17)
WHITE = (255, 255, 255)


def font(size):
    try:
        return ImageFont.truetype(FONT_BOLD, size)
    except Exception:
        return ImageFont.load_default(size=size)


def shield_points(w, h):
    # Classic heater shield with a gentle top-center dip, sampled smoothly.
    pts = []
    cx = w * 0.5
    # right half: top corner -> side -> taper to bottom point
    right = [
        (0.50, 0.06), (0.66, 0.10), (0.80, 0.14), (0.84, 0.20),
        (0.84, 0.42), (0.80, 0.60), (0.70, 0.76), (0.58, 0.88), (0.50, 0.94),
    ]
    left = [(1.0 - x, y) for x, y in reversed(right)]
    return [(x * w, y * h) for x, y in left + right[1:]]


def shield_mask(size):
    m = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(m)
    d.polygon(shield_points(size, size), fill=255)
    return m.filter(ImageFilter.GaussianBlur(max(1, size // 200)))


def vgradient(w, h, top, bottom):
    img = Image.new('RGB', (1, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        px[0, y] = tuple(int(round(top[i] + (bottom[i] - top[i]) * t)) for i in range(3))
    return img.resize((w, h))


def draw_emblem(size=1024, mono=None, with_orbit=True):
    """KK shield emblem on transparent background (supersampled 3x)."""
    S = 3
    W = size * S
    out = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    # pink orbit (rotated ellipse ring behind shield)
    if with_orbit and mono is None:
        ring = Image.new('RGBA', (W, W), (0, 0, 0, 0))
        rd = ImageDraw.Draw(ring)
        m = W * 0.04
        rd.ellipse([m, W * 0.20, W - m, W * 0.80], outline=PINK + (255,), width=max(2, W // 140))
        ring = ring.rotate(-16, resample=Image.BICUBIC, center=(W / 2, W / 2))
        out = Image.alpha_composite(out, ring)
    mask = shield_mask(W)
    if mono is not None:
        body = Image.new('RGBA', (W, W), mono + (255,))
    else:
        body = vgradient(W, W, (16, 42, 78), (6, 16, 36)).convert('RGBA')
        bd = ImageDraw.Draw(body)
        # cool blue highlight sweep upper-left inside shield
        bd.ellipse([-W * 0.2, -W * 0.3, W * 0.7, W * 0.45], fill=(70, 130, 200, 46))
    out = Image.composite(body, out, mask)
    d = ImageDraw.Draw(out)
    pts = shield_points(W, W)
    if mono is None:
        # Kenyan ribbon clipped to shield: black/red/green bands, slight rise
        ribbon = Image.new('RGBA', (W, W), (0, 0, 0, 0))
        rd = ImageDraw.Draw(ribbon)
        y0 = W * 0.585
        bands = [(BLACK, 0.0), (WHITE, 0.16), (RED, 0.30), (WHITE, 0.55), (GREEN, 0.68)]
        band_h = W * 0.045
        for i, (col, off) in enumerate(bands):
            y = y0 + off * band_h * 2.2
            hgt = band_h * (0.9 if col == WHITE else 1.5)
            rd.polygon([(W * 0.10, y + W * 0.03), (W * 0.90, y - W * 0.01),
                        (W * 0.90, y - W * 0.01 + hgt), (W * 0.10, y + W * 0.03 + hgt)], fill=col + (255,))
        out = Image.composite(Image.alpha_composite(out, ribbon), out, mask)
        d = ImageDraw.Draw(out)
    # KK monogram
    kk_color = mono if mono is not None else WHITE
    f = font(int(W * 0.30))
    text = 'KK'
    bbox = d.textbbox((0, 0), text, font=f, stroke_width=max(1, W // 160))
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((W - tw) / 2 - bbox[0], W * 0.30 - bbox[1]), text, font=f, fill=kk_color + (255,),
           stroke_width=max(1, W // 200), stroke_fill=kk_color + (255,))
    # metallic silver outline + inner highlight
    if mono is None:
        d.polygon(pts, outline=SILVER + (255,), width=max(2, W // 90))
        inner = [(x * 0.93 + W * 0.035, y * 0.93 + W * 0.035) for x, y in pts]
        d.polygon(inner, outline=(150, 180, 215, 160), width=max(1, W // 220))
    else:
        d.polygon(pts, outline=mono + (255,), width=max(2, W // 90))
    return out.resize((size, size), Image.LANCZOS)


def save_emblem(name, size=1024, mono=None):
    img = draw_emblem(size, mono=mono)
    img.save(os.path.join(BRAND, 'logo', name))
    return img


def wordmark(name, kenya_color, konnect_color=PINK, emblem_mono=None, bg=None):
    W, H = 1800, 480
    S = 2
    canvas = Image.new('RGBA', (W * S, H * S), bg + (255,) if bg else (0, 0, 0, 0))
    emb = draw_emblem(360 * S, mono=emblem_mono)
    canvas.alpha_composite(emb, (30 * S, 60 * S))
    d = ImageDraw.Draw(canvas)
    f = font(int(150 * S))
    x = 430 * S
    d.text((x, 150 * S), 'Kenya', font=f, fill=kenya_color + (255,))
    w1 = d.textlength('Kenya ', font=f)
    d.text((x + w1, 150 * S), 'Konnect', font=f, fill=konnect_color + (255,))
    canvas.resize((W, H), Image.LANCZOS).save(os.path.join(BRAND, 'logo', name))


print('=== logo assets ===')
os.makedirs(os.path.join(BRAND, 'logo'), exist_ok=True)
os.makedirs(os.path.join(BRAND, 'icons'), exist_ok=True)
save_emblem('emblem-1024.png', 1024)
save_emblem('emblem-512.png', 512)
save_emblem('emblem-compact-256.png', 256)
save_emblem('splash-emblem-1024.png', 1024)
save_emblem('logo-mono-white.png', 1024, mono=(255, 255, 255))
save_emblem('logo-mono-black.png', 1024, mono=(10, 10, 10))
save_emblem('logo-navigation-128.png', 128, mono=None)
wordmark('wordmark-dark-bg.png', WHITE, PINK, bg=NAVY)
wordmark('wordmark-light-bg.png', (11, 30, 53), PINK, bg=(244, 247, 255))
wordmark('wordmark-transparent.png', WHITE, PINK, bg=None)

# Legacy launcher PNGs (API 24/25) — navy field + emblem, per density.
print('=== launcher PNGs ===')
densities = {'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192}
for folder, px in densities.items():
    d = os.path.join(RES, folder)
    os.makedirs(d, exist_ok=True)
    bg = Image.new('RGBA', (px, px), NAVY + (255,))
    emb = draw_emblem(int(px * 0.72))
    off = (px - emb.width) // 2
    bg.alpha_composite(emb, (off, off))
    bg.convert('RGB').save(os.path.join(d, 'ic_launcher.png'))
    # round icon: circular-cropped variant
    mask = Image.new('L', (px, px), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, px - 1, px - 1], fill=255)
    rnd = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    rnd.paste(bg, (0, 0), mask)
    rnd.save(os.path.join(d, 'ic_launcher_round.png'))
print('launcher PNGs written')


# ---------------------------------------------------------------- splash art
def skyline(img, rng, base_y, color, max_h_frac=0.16, windows=True):
    d = ImageDraw.Draw(img)
    W, H = img.size
    x = -rng.randint(0, 30)
    while x < W:
        bw = rng.randint(int(W * 0.05), int(W * 0.13))
        bh = rng.randint(int(H * 0.05), int(H * max_h_frac))
        d.rectangle([x, base_y - bh, x + bw, base_y], fill=color)
        if rng.random() < 0.3:  # antenna/spire
            d.line([x + bw // 2, base_y - bh, x + bw // 2, base_y - bh - rng.randint(10, 40)], fill=color, width=3)
        if windows:
            for _ in range(rng.randint(4, 26)):
                wx = rng.randint(x + 4, max(x + 5, x + bw - 8))
                wy = rng.randint(base_y - bh + 6, base_y - 10)
                if rng.random() < 0.75:
                    wc = (255, 214, 140, rng.randint(120, 230)) if rng.random() < 0.8 else (160, 210, 255, 180)
                    d.rectangle([wx, wy, wx + 4, wy + 6], fill=wc)
        x += bw + rng.randint(2, 14)


def nodes(img, rng, n, y_range=(0.08, 0.55), color=CYAN):
    d = ImageDraw.Draw(img)
    W, H = img.size
    pts = []
    for _ in range(n):
        pts.append((rng.randint(30, W - 30), rng.randint(int(H * y_range[0]), int(H * y_range[1]))))
    for i, p in enumerate(pts):
        for q in pts[i + 1:]:
            dist = math.dist(p, q)
            if dist < W * 0.28:
                d.line([p, q], fill=color + (max(18, 90 - int(dist)),), width=1)
    for p in pts:
        r = rng.randint(2, 5)
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color + (230,))
        d.ellipse([p[0] - r * 3, p[1] - r * 3, p[0] + r * 3, p[1] + r * 3], outline=color + (70,), width=1)


def dot_map(img, rng, n=1100):
    W, H = img.size
    blobs = [(0.20, 0.30, 0.17, 0.11), (0.30, 0.50, 0.09, 0.13), (0.52, 0.25, 0.09, 0.07),
             (0.56, 0.44, 0.10, 0.13), (0.73, 0.27, 0.17, 0.12), (0.83, 0.54, 0.08, 0.07)]
    d = ImageDraw.Draw(img)
    placed = 0
    tries = 0
    while placed < n and tries < n * 12:
        tries += 1
        x, y = rng.random(), rng.random() * 0.62 + 0.06
        for cx, cy, rx, ry in blobs:
            if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1.0:
                a = rng.randint(70, 200)
                d.ellipse([x * W - 3, y * H - 3, x * W + 3, y * H + 3], fill=(120, 190, 255, a))
                placed += 1
                break


def routes(img, rng, n=7):
    d = ImageDraw.Draw(img)
    W, H = img.size
    for _ in range(n):
        x1, y1 = rng.randint(0, W // 2), rng.randint(int(H * 0.12), int(H * 0.4))
        x2, y2 = rng.randint(W // 2, W), rng.randint(int(H * 0.12), int(H * 0.5))
        mx, my = (x1 + x2) // 2, min(y1, y2) - rng.randint(40, 180)
        pts = []
        for i in range(41):
            t = i / 40
            x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * mx + t * t * x2
            y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * my + t * t * y2
            pts.append((x, y))
        d.line(pts, fill=(110, 190, 255, 150), width=3)
        d.ellipse([x1 - 5, y1 - 5, x1 + 5, y1 + 5], fill=(170, 225, 255, 240))
        d.ellipse([x2 - 5, y2 - 5, x2 + 5, y2 + 5], fill=(255, 150, 190, 240))


def finish(img, seed, kenyan_bar=True):
    W, H = img.size
    # vignette darkening at bottom for legibility of overlaid brand
    grad = vgradient(W, H, (0, 0, 0), (0, 0, 0))
    overlay = Image.new('RGBA', (W, H), (3, 8, 20, 0))
    od = ImageDraw.Draw(overlay)
    for y in range(int(H * 0.62), H, 4):
        a = int(150 * ((y - H * 0.62) / (H * 0.38)))
        od.line([(0, y), (W, y)], fill=(3, 8, 20, a))
    img = Image.alpha_composite(img.convert('RGBA'), overlay)
    if kenyan_bar:
        d = ImageDraw.Draw(img)
        bar_h = max(6, H // 160)
        cols = [BLACK, RED, GREEN, WHITE]
        y = H - bar_h * 4
        for c in cols:
            d.rectangle([0, y, W, y + bar_h], fill=c + (235,))
            y += bar_h
    return img


def make_master():
    W, H = 1080, 1920
    rng = random.Random(42)
    img = vgradient(W, H, (4, 10, 26), (10, 26, 54)).convert('RGBA')
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W * 0.15, H * 0.05, W * 0.85, H * 0.42], fill=(40, 90, 180, 60))
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(60)))
    dot_map(img, rng, 1300)
    routes(img, rng, 8)
    nodes(img, rng, 26)
    skyline(img, rng, H - 40, (8, 16, 32, 255), 0.15)
    skyline(img, rng, H, (4, 8, 18, 255), 0.10)
    img = finish(img, 42)
    img.convert('RGB').save(os.path.join(SPLASH_MASTER, 'master.jpg'), quality=86)
    print('master splash written')


ALTS = [
    ('alt-01-earth-space', 'Earth from space with global connections', (4, 12, 30), (14, 44, 86), 'nodes'),
    ('alt-02-tokyo-night', 'Tokyo at night', (8, 10, 34), (30, 22, 62), 'skyline'),
    ('alt-03-london-skyline', 'London skyline', (10, 16, 38), (24, 40, 74), 'skyline'),
    ('alt-04-new-york-skyline', 'New York skyline', (6, 10, 26), (18, 34, 66), 'skyline'),
    ('alt-05-singapore-skyline', 'Singapore skyline', (4, 18, 34), (10, 52, 66), 'skyline'),
    ('alt-06-frankfurt', 'Frankfurt cityscape', (8, 16, 40), (26, 44, 78), 'skyline'),
    ('alt-07-amsterdam', 'Amsterdam cityscape', (6, 14, 30), (20, 48, 70), 'skyline'),
    ('alt-08-johannesburg', 'Johannesburg skyline', (10, 12, 30), (34, 30, 60), 'skyline'),
    ('alt-09-nairobi-sunset', 'Nairobi at sunset', (16, 14, 44), (96, 44, 66), 'sunset'),
    ('alt-10-global-routes', 'Blue global network routes', (4, 12, 28), (12, 40, 80), 'routes'),
    ('alt-11-secure-pathways', 'Secure digital pathways', (5, 12, 32), (16, 36, 70), 'nodes'),
    ('alt-12-encrypted-network', 'Abstract encrypted network', (6, 8, 24), (20, 24, 58), 'abstract'),
    ('alt-13-gateway-map', 'International gateway map', (4, 10, 26), (10, 38, 76), 'map'),
    ('alt-14-minimal-navy-pink', 'Minimal navy and pink', (5, 10, 24), (12, 22, 46), 'minimal'),
    ('alt-15-global-travel', 'Global travel aesthetic', (8, 14, 36), (24, 52, 84), 'routes'),
    ('alt-16-connected-continents', 'Connected continents', (4, 12, 30), (14, 42, 82), 'map'),
    ('alt-17-shield-nodes', 'Shield surrounded by digital nodes', (6, 12, 28), (18, 40, 72), 'nodes'),
    ('alt-18-blue-atmosphere', 'Premium blue atmospheric lighting', (4, 14, 34), (12, 48, 88), 'sunset'),
    ('alt-19-kenya-global-tech', 'Kenya-inspired global technology', (6, 16, 30), (16, 46, 60), 'map'),
    ('alt-20-digital-grid', 'Digital grid horizon', (5, 10, 22), (16, 30, 64), 'abstract'),
]


def make_alt(idx, slug, title, top, bottom, kind):
    W, H = 720, 1280
    rng = random.Random(1000 + idx)
    img = vgradient(W, H, top, bottom).convert('RGBA')
    if kind == 'sunset':
        glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse([W * 0.25, H * 0.30, W * 0.75, H * 0.52], fill=(255, 150, 90, 70))
        img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(40)))
    if kind in ('skyline', 'sunset'):
        skyline(img, rng, H - 30, (7, 14, 28, 255), 0.17)
        nodes(img, rng, rng.randint(8, 16))
    elif kind == 'routes':
        routes(img, rng, 6)
        skyline(img, rng, H - 20, (7, 14, 28, 255), 0.12)
    elif kind == 'map':
        dot_map(img, rng, 700)
        routes(img, rng, 4)
    elif kind == 'nodes':
        nodes(img, rng, 30)
        skyline(img, rng, H - 20, (7, 14, 28, 255), 0.10)
    elif kind == 'abstract':
        d = ImageDraw.Draw(img)
        for _ in range(26):
            x, y = rng.randint(0, W), rng.randint(0, H)
            r = rng.randint(30, 180)
            col = rng.choice([(80, 160, 255), (170, 120, 255), (255, 110, 170), (90, 220, 255)])
            d.ellipse([x - r, y - r // 2, x + r, y + r // 2], outline=col + (rng.randint(40, 110),), width=2)
        skyline(img, rng, H - 16, (7, 14, 28, 255), 0.09)
    elif kind == 'minimal':
        d = ImageDraw.Draw(img)
        d.ellipse([W * 0.18, H * 0.16, W * 0.82, H * 0.42], outline=PINK + (160,), width=3)
        nodes(img, rng, 10)
    img = finish(img, idx)
    path = os.path.join(SPLASH_ALT, f'{slug}.jpg')
    img.convert('RGB').save(path, quality=82)
    return {'id': slug, 'file': f'alternatives/{slug}.jpg', 'title': title, 'theme': kind, 'width': W, 'height': H}


print('=== splash art ===')
make_master()
manifest = [{'id': 'master', 'file': 'master/master.jpg', 'title': 'Master Nairobi/global-network poster', 'theme': 'master', 'width': 1080, 'height': 1920}]
for i, (slug, title, top, bottom, kind) in enumerate(ALTS):
    manifest.append(make_alt(i, slug, title, top, bottom, kind))
    print('alt', slug)
with open(os.path.join(SPLASH_META, 'manifest.json'), 'w') as f:
    json.dump(manifest, f, indent=2)
print('manifest written with', len(manifest), 'entries')
print('DONE')
