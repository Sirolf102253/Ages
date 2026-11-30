#!/usr/bin/env python3
"""
Fetch hero portraits: public-domain (CC0) paintings, drawings and early
photographs from the Art Institute of Chicago's open-access collection,
cropped to head and shoulders and given one shared treatment (toned,
vignetted, a little grain) so they sit together on screen.

    python3 tools/fetch_portraits.py

Needs Pillow; with OpenCV (opencv-python-headless) faces are found
automatically for the crop, otherwise the upper middle of each picture is
used. Writes public/portraits/*.jpg, portraits.json and CREDITS.md.
"""
import io
import json
import os
import sys
import time
import urllib.request

from PIL import Image, ImageEnhance, ImageFilter, ImageOps

try:
    import cv2
    import numpy as np
except ImportError:  # pragma: no cover
    cv2 = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'portraits')
CACHE = os.path.join(ROOT, 'tools', '.cache', 'portraits')
UA = {'User-Agent': 'AgesAssetFetcher/1.0 (personal hobby game)'}
W, H = 320, 400

# AIC artwork id, sex, tags. Tags hint at who the face suits:
# old, young, military, rough, mystic, dark (for eldritch or undying sorts), noble.
PICKS = [
    (11, 'm', ''), (14650, 'm', 'noble'), (95183, 'm', 'old rough'), (31816, 'm', 'rough'), (13745, 'm', 'old'),
    (16558, 'm', 'mystic'), (120170, 'm', 'dark'), (136190, 'm', 'noble'), (72951, 'm', 'rough dark'), (40647, 'm', 'old noble'),
    (7403, 'm', 'young noble'), (7410, 'm', 'young'), (7175, 'm', ''), (7458, 'm', 'old noble'), (84876, 'm', 'noble'),
    (20822, 'm', 'young noble'), (257842, 'm', 'rough'), (185846, 'm', 'mystic rough'), (192269, 'm', ''), (66504, 'm', ''),
    (82669, 'm', 'noble'), (4545, 'm', 'old mystic'), (147150, 'm', 'military'), (234481, 'm', 'military'), (126353, 'm', 'military'),
    (104032, 'm', 'noble'), (66244, 'm', 'mystic'), (150111, 'm', ''), (92144, 'm', 'old'), (127483, 'm', ''),
    (150088, 'm', 'old noble'), (145420, 'm', 'rough'), (14328, 'm', 'mystic'), (145847, 'm', 'old mystic'),
    (111478, 'm', ''), (65790, 'm', 'young'),
    (81512, 'f', ''), (31285, 'f', 'old'), (4428, 'f', 'old'), (16622, 'f', 'noble'), (4749, 'f', 'noble'),
    (42949, 'f', 'young'), (13742, 'f', 'old rough'), (36678, 'f', ''), (110879, 'f', 'dark'), (14594, 'f', ''),
    (69287, 'f', 'mystic dark'), (159722, 'f', 'young noble'), (222002, 'f', ''), (81562, 'f', ''), (80463, 'f', 'young'),
    (121403, 'f', 'noble'), (80450, 'f', 'young'), (113101, 'f', 'mystic'), (39652, 'f', 'old dark'),
    (79025, 'f', 'noble'), (95204, 'f', 'military'), (263516, 'f', 'noble'), (7279, 'f', ''), (7424, 'f', 'young noble'),
    (5320, 'f', ''), (54173, 'f', 'young'), (190666, 'f', 'young'), (186429, 'f', 'old'), (192711, 'f', 'mystic'),
    (220046, 'f', 'mystic'), (209692, 'f', ''), (66778, 'f', 'old'), (66768, 'f', 'noble'), (150122, 'f', ''),
    (14317, 'f', 'young'), (22194, 'f', ''),
]

# Manual crops (fractions of the image: centre x, centre y, width) where face finding goes astray.
CROPS: dict = {
    257842: (0.5, 0.24, 0.62), 185846: (0.5, 0.45, 0.95), 192269: (0.42, 0.42, 0.42), 145847: (0.4, 0.36, 0.62),
    222002: (0.56, 0.16, 0.42), 192711: (0.5, 0.36, 0.85), 22194: (0.5, 0.34, 0.8),
}


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return json.load(r)


def get_bytes(url):
    for i in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            print('  retry', e, file=sys.stderr)
            time.sleep(3 + i * 3)
    raise SystemExit('download failed: ' + url)


def find_face(img):
    if cv2 is None:
        return None
    a = np.array(img.convert('L'))
    best = None
    for name in ('haarcascade_frontalface_default.xml', 'haarcascade_frontalface_alt2.xml', 'haarcascade_profileface.xml'):
        cas = cv2.CascadeClassifier(os.path.join(cv2.data.haarcascades, name))
        min_side = max(24, int(min(a.shape) * 0.06))
        faces = cas.detectMultiScale(a, scaleFactor=1.08, minNeighbors=6, minSize=(min_side, min_side))
        for (x, y, w, h) in faces:
            # prefer large faces high in the picture
            score = w * h * (1.4 - y / a.shape[0])
            if best is None or score > best[0]:
                best = (score, x, y, w, h)
        if best:
            break
    return best[1:] if best else None


def crop(img, aid):
    iw, ih = img.size
    if aid in CROPS:
        cx, cy, cw = CROPS[aid]
        w = cw * iw
        box = (cx * iw - w / 2, cy * ih - w * H / W / 2, cx * iw + w / 2, cy * ih + w * H / W / 2)
    else:
        f = find_face(img)
        if f:
            x, y, w, h = f
            cw = w * 2.7
            ch = cw * H / W
            cx = x + w / 2
            top = y - h * 0.8
            box = (cx - cw / 2, top, cx + cw / 2, top + ch)
        else:
            cw = iw * 0.78
            ch = cw * H / W
            box = (iw / 2 - cw / 2, ih * 0.04, iw / 2 + cw / 2, ih * 0.04 + ch)
    # keep inside the picture
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    if bw > iw:
        bw, bh = iw, iw * H / W
    if bh > ih:
        bh, bw = ih, ih * W / H
    x0 = min(max(0, x0 + ((x1 - x0) - bw) / 2), iw - bw)
    y0 = min(max(0, y0), ih - bh)
    return img.crop((int(x0), int(y0), int(x0 + bw), int(y0 + bh))).resize((W, H), Image.LANCZOS)


def treat(img):
    """Shared look: muted colour, warm-umber toning, deeper shadows, vignette, grain."""
    img = img.convert('RGB')
    img = ImageEnhance.Color(img).enhance(0.55)
    gray = ImageOps.grayscale(img)
    toned = ImageOps.colorize(gray, black=(18, 12, 9), mid=(128, 104, 80), white=(236, 222, 196))
    img = Image.blend(img, toned, 0.45)
    img = ImageEnhance.Contrast(img).enhance(1.12)
    img = ImageEnhance.Brightness(img).enhance(0.94)
    # vignette
    mask = Image.new('L', (W, H), 0)
    m = Image.radial_gradient('L').resize((int(W * 1.5), int(H * 1.5))).crop((int(W * 0.25), int(H * 0.22), int(W * 1.25), int(H * 1.22)))
    mask.paste(m)
    dark = Image.new('RGB', (W, H), (10, 7, 5))
    img = Image.composite(dark, img, mask.point(lambda v: int(max(0, v - 120) * 1.6)))
    # grain
    noise = Image.effect_noise((W, H), 22).convert('RGB')
    img = Image.blend(img, ImageOps.autocontrast(noise), 0.06)
    return img.filter(ImageFilter.UnsharpMask(radius=1.2, percent=40, threshold=2))


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(CACHE, exist_ok=True)
    ids = ','.join(str(p[0]) for p in PICKS)
    meta = {}
    for i in range(0, len(PICKS), 50):
        chunk = ','.join(str(p[0]) for p in PICKS[i:i + 50])
        d = get_json(f'https://api.artic.edu/api/v1/artworks?ids={chunk}&fields=id,title,image_id,artist_title,artist_display,date_display,is_public_domain&limit=100')
        for a in d['data']:
            meta[a['id']] = a
    _ = ids
    out = []
    for aid, sex, tags in PICKS:
        a = meta.get(aid)
        if not a or not a.get('image_id') or not a.get('is_public_domain'):
            print('skip', aid, file=sys.stderr)
            continue
        src = os.path.join(CACHE, f'{aid}.jpg')
        if not os.path.exists(src) or os.path.getsize(src) == 0:
            data = get_bytes(f"https://www.artic.edu/iiif/2/{a['image_id']}/full/843,/0/default.jpg")
            with open(src + '.part', 'wb') as fh:
                fh.write(data)
            os.replace(src + '.part', src)
            time.sleep(0.3)
        img = Image.open(io.BytesIO(open(src, 'rb').read())).convert('RGB')
        pid = f'aic{aid}'
        treat(crop(img, aid)).save(os.path.join(OUT, pid + '.jpg'), quality=84, optimize=True, progressive=True)
        out.append({'id': pid, 'sex': sex, 'tags': tags.split(), 'title': a['title'], 'artist': a.get('artist_title') or 'Unknown',
                    'date': a.get('date_display') or '', 'source': f'https://www.artic.edu/artworks/{aid}'})
        print(pid, a['title'][:50], flush=True)
    json.dump(out, open(os.path.join(OUT, 'portraits.json'), 'w'), indent=1, ensure_ascii=False)
    # The rules engine picks portraits for AI heroes without touching the DOM: a small index for it.
    with open(os.path.join(ROOT, 'src', 'core', 'data', 'portraitList.ts'), 'w') as f:
        f.write('/** Hero portraits in public/portraits (written by tools/fetch_portraits.py). */\n')
        f.write('export interface PortraitInfo {\n  id: string;\n  sex: \'m\' | \'f\';\n  tags: string[];\n}\n\n')
        f.write('export const PORTRAITS: PortraitInfo[] = [\n')
        for p in out:
            f.write(f"  {{ id: '{p['id']}', sex: '{p['sex']}', tags: {json.dumps(p['tags'])} }},\n")
        f.write('];\n')
    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as f:
        f.write('# Portraits\n\nPublic-domain works from the [Art Institute of Chicago](https://www.artic.edu/open-access) open-access collection '
                '(CC0), cropped and toned by `tools/fetch_portraits.py`.\n\n')
        for p in out:
            f.write(f"- **{p['title']}** — {p['artist']}, {p['date']}. [{p['source']}]({p['source']})\n")
    print(len(out), 'portraits')


if __name__ == '__main__':
    main()
