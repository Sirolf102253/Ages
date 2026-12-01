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
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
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

# AIC artwork id, sex, tags, nations[, tone]. Tags hint at who the face suits:
# old, young, military, rough, mystic, dark, noble. Nations are the peoples a
# face belongs to: the painter's or sitter's own country for the nations of
# this world (Albion, the Republic, the Electorate, the Tsardom, the Dragon
# Throne, Khem), and a look and a toning for the stranger ones (the drowned of
# Ys, the lamp-lit of Undermere, the Vril-ya, the Morlocks, the Martians'
# Voices, the Starry Wisdom, the Company's men). The same picture may appear
# twice, toned for another nation (its id then takes the tone as a suffix).
PICKS = [
    (11, 'm', '', 'albion sidereal'), (14650, 'm', 'noble', 'republic'), (95183, 'm', 'old rough', 'republic'),
    (31816, 'm', 'rough', ''), (13745, 'm', 'old', 'sidereal'),
    (16558, 'm', 'mystic', 'electorate wisdom'), (120170, 'm', 'dark', 'sidereal'), (136190, 'm', 'noble', 'sidereal albion'),
    (72951, 'm', 'rough dark', 'electorate sidereal'), (40647, 'm', 'old noble', 'sidereal'),
    (7403, 'm', 'young noble', 'albion'), (7410, 'm', 'young', 'republic'), (7175, 'm', '', 'albion'), (7458, 'm', 'old noble', 'albion'),
    (84876, 'm', 'noble', 'albion'), (20822, 'm', 'young noble', 'albion'), (257842, 'm', 'rough', ''),
    (185846, 'm', 'mystic rough', 'wisdom republic'), (192269, 'm', '', 'republic'), (66504, 'm', '', 'albion'),
    (82669, 'm', 'noble', 'albion'), (4545, 'm', 'old mystic', 'wisdom'), (147150, 'm', 'military', 'republic'),
    (234481, 'm', 'military', 'republic'), (126353, 'm', 'military', 'albion'),
    (104032, 'm', 'noble', 'republic'), (66244, 'm', 'mystic', 'sidereal'), (150111, 'm', '', 'albion'), (92144, 'm', 'old', 'republic'),
    (127483, 'm', '', 'republic'), (150088, 'm', 'old noble', 'albion'), (145420, 'm', 'rough', 'hidden'), (14328, 'm', 'mystic', 'albion wisdom'),
    (145847, 'm', 'old mystic', 'hidden'), (111478, 'm', '', 'sidereal'), (65790, 'm', 'young', 'sidereal'),
    (81512, 'f', '', 'republic'), (31285, 'f', 'old', 'sidereal'), (4428, 'f', 'old', 'republic'), (16622, 'f', 'noble', 'republic'),
    (4749, 'f', 'noble', 'albion'), (42949, 'f', 'young', 'republic'), (13742, 'f', 'old rough', 'sidereal'), (36678, 'f', '', 'republic'),
    (110879, 'f', 'dark', 'sidereal'), (14594, 'f', '', 'republic'), (69287, 'f', 'mystic dark', 'republic wisdom'),
    (159722, 'f', 'young noble', 'sidereal'), (222002, 'f', '', 'republic'), (81562, 'f', '', 'republic'), (80463, 'f', 'young', 'republic'),
    (121403, 'f', 'noble', 'sidereal'), (80450, 'f', 'young', 'republic'), (113101, 'f', 'mystic', 'republic wisdom'),
    (39652, 'f', 'old dark', 'sidereal'), (79025, 'f', 'noble', 'sidereal'), (95204, 'f', 'military', 'sidereal'),
    (263516, 'f', 'noble', 'electorate'), (7279, 'f', '', 'albion'), (7424, 'f', 'young noble', 'albion'),
    (5320, 'f', '', 'albion'), (54173, 'f', 'young', 'republic'), (190666, 'f', 'young', 'hidden'), (186429, 'f', 'old', 'sidereal'),
    (192711, 'f', 'mystic', 'wisdom albion'), (220046, 'f', 'mystic', 'hidden'), (209692, 'f', '', 'republic'), (66778, 'f', 'old', 'sidereal'),
    (66768, 'f', 'noble', 'sidereal'), (150122, 'f', '', 'hidden'), (14317, 'f', 'young', 'albion'), (22194, 'f', '', 'republic'),
    # More of this world
    (15708, 'm', 'old', 'albion'), (29230, 'f', 'young', 'albion'), (87467, 'm', 'noble', 'republic'), (4942, 'f', '', 'republic'),
    (241750, 'm', 'noble', 'dragon'),
    # The Vril-ya: ancient marble faces in the vril-light
    (262, 'm', 'young', 'agartha', 'vril'), (7749, 'm', 'old mystic', 'agartha', 'vril'), (11611, 'f', 'young', 'agartha', 'vril'),
    (144965, 'f', 'noble', 'agartha', 'vril'),
    # The Voices of Mars, in red light
    (102074, 'm', 'military', 'mars', 'mars'), (4545, 'm', 'old mystic', 'mars', 'mars'), (16558, 'm', 'mystic', 'mars', 'mars'),
    (192711, 'f', 'mystic', 'mars', 'mars'), (69287, 'f', 'mystic dark', 'mars', 'mars'), (113101, 'f', 'mystic', 'mars', 'mars'),
    # The drowned of Ys
    (81562, 'f', '', 'brine', 'sea'), (80450, 'f', 'young', 'brine', 'sea'), (257842, 'm', 'rough', 'brine', 'sea'),
    # The lamp-lit of Undermere
    (66504, 'm', '', 'undermere', 'lamp'), (150111, 'm', '', 'undermere', 'lamp'), (7458, 'm', 'old noble', 'undermere', 'lamp'),
    (16558, 'm', 'mystic', 'undermere', 'lamp'), (5320, 'f', '', 'undermere', 'lamp'), (110879, 'f', 'dark', 'undermere', 'lamp'),
    (7279, 'f', '', 'undermere', 'lamp'),
    # The Morlocks and their engineer-kings, pale from the dark
    (66244, 'm', 'mystic', 'morlock', 'pale'), (72951, 'm', 'rough dark', 'morlock', 'pale'), (95183, 'm', 'old rough', 'morlock', 'pale'),
    (192269, 'm', '', 'morlock', 'pale'), (13742, 'f', 'old rough', 'morlock', 'pale'), (4428, 'f', 'old', 'morlock', 'pale'),
]

# Wikimedia Commons files (public domain or CC0): title, sex, tags, nations[, tone].
COMMONS = [
    # The Undying Court of Khem: the mummy portraits of Roman Egypt
    ('Fayum mummy portrait (79-120 AD) - British museum, EA74707.jpg', 'm', '', 'khem'),
    ('Fayum mummy portrait (c.140-180 AD) - British museum, EA6713.jpg', 'f', 'young', 'khem'),
    ('Egyptian - Mummy Portrait of a Man - Walters 323.jpg', 'm', 'old', 'khem'),
    ('Fayum mummy portrait (c. 250) - Harvard Art Museums 1923.59.jpg', 'm', '', 'khem'),
    ('Roman Mummy Portrait of a bearded young man, c. 150 AD; found in Fayum, Egypt (28629682292).jpg', 'm', 'young', 'khem'),
    ('Fayum mummy portrait (120-140 AD) - British museum, EA74705.jpg', 'f', '', 'khem'),
    ('Fayum mummy portrait (c. 130-140) - Harvard Art Museums 1923.60.jpg', 'f', 'noble', 'khem'),
    ('Egyptian - Mummy Portrait of a Woman from Fayum, Egypt - Walters 324.jpg', 'f', 'noble', 'khem'),
    ('Fayum Portrait of Woman British Museum.JPG', 'f', '', 'khem'),
    # The Dragon Throne
    ('Li Hung-Chang, 1871.jpg', 'm', 'noble', 'dragon'),
    ('Weijian He 1871 何维键.jpg', 'm', 'young', 'dragon'),
    ('Chinese Military Officer, in Official Uniform and Summer Straw Hat. China, 1874-75 WDL1905.png', 'm', 'military', 'dragon'),
    ('Loewentheil LaiAfong13.jpg', 'm', 'old', 'dragon'),
    ('Manchu Tartar Lady.jpg', 'f', 'noble', 'dragon'),
    ('Manchu or Tatar lady, circa 1868 (Vintage.es) 01.jpg', 'f', 'young', 'dragon'),
    ('Unknown artist, China - Birthday Portrait of a Young Manchu Lady - 2005.54.3 - Minneapolis Institute of Art.jpg', 'f', 'young noble', 'dragon'),
    ('Consort Rong dressed in Manchu Clothes.JPG', 'f', 'noble', 'dragon'),
    # The Boreal Tsardom
    ('Ivan Nikolayevich Kramskoi - Portrait of Leo Tolstoy, 1873.jpg', 'm', 'old', 'tsardom'),
    ('Ivan Nikolayevich Kramskoi - Portrait of Count Piotr Valuyev, 1880.jpg', 'm', 'old noble', 'tsardom'),
    ('Ivan Nikolayevich Kramskoi - Portrait of Ivan Ivanovich Shishkin, 1880.jpg', 'm', 'rough', 'tsardom'),
    ('Kramskoi Farmer.jpg', 'm', 'old rough', 'tsardom'),
    ('Ilya Repin Portrait of the Surgeon Nikolay Pirogov 1881.jpg', 'm', 'old', 'tsardom'),
    ('Ilja Jefimowitsch Repin - Portrait of Vladimir Stasov.jpg', 'm', 'old', 'tsardom'),
    ('Ilya Repin - Portrait of G.G. Ge as Mephistopheles.jpg', 'm', 'mystic dark', 'tsardom'),
    ('Portrait of the Wive (Kramskoi).jpg', 'f', '', 'tsardom'),
    ('Ilya Repin. The blonde woman (portrait of Tevashova).jpg', 'f', 'noble', 'tsardom'),
    ('Portrait of Emilia Vasilievna Borisova (by Ilya Efimovich Repin).jpg', 'f', 'young', 'tsardom'),
    ('Ilya Repin - Portrait of Jelizaveta Zvantseva - Google Art Project.jpg', 'f', 'young', 'tsardom'),
    ('Serov — Portrait of Yevdokia Morozova.jpg', 'f', 'noble', 'tsardom'),
    # The Iron Electorate
    ('Franz von Lenbach - Generalfeldmarschall Graf von Moltke, 1873.jpg', 'm', 'old military', 'electorate'),
    ('Franz von Lenbach - Bildnis des Reichskanzlers Otto Fürst von Bismarck (ca.1900).jpg', 'm', 'old military noble', 'electorate'),
    ('Lenbach Portrait of a peasant.jpg', 'm', 'rough', 'electorate'),
    ('Lenbach Portrait of professor Syboldt.jpg', 'm', 'old', 'electorate'),
    ('Franz von Lenbach - Portrait of a Gentleman.jpg', 'm', 'noble', 'electorate'),
    ('Wilhelm Busch, Portrait by Franz von Lenbach.jpg', 'm', '', 'electorate'),
    ('Wilhelm Leibl - Portrait of the Chemist J Jais.jpg', 'm', 'old', 'electorate'),
    ('Wilhelm Leibl - Max Freiherr von Perfall - 8090 - Bavarian State Painting Collections.jpg', 'm', 'noble', 'electorate'),
    ('Franz von Lenbach - Portrait of a Lady.jpg', 'f', 'noble', 'electorate'),
    ('Franz Seraph von Lenbach - Portrait of a Woman - 1899-H - Museum of Fine Arts Ghent (MSK).jpg', 'f', '', 'electorate'),
    ('Wilhelm Leibl - Bildnis Lina Kirchdorffer (1871).jpg', 'f', 'young', 'electorate'),
    ('Wilhelm Leibl - Portrait of an Old Woman, c1860.jpg', 'f', 'old', 'electorate'),
    ('Wilhelm Maria Hubertus Leibl - Bauernmädchen mit weißem Kopftuch.jpg', 'f', 'young rough', 'electorate'),
    # The drowned of Ys (Breton faces, sea-green)
    ('Olga Boznańska 1890 Bretonka.jpg', 'f', 'rough', 'brine', 'sea'),
    ('Franz Seraph von Lenbach - Portrait of a peasant in a hat – Fisherman - M.Ob.461 - National Museum in Warsaw.jpg', 'm', 'old rough', 'brine', 'sea'),
    # The Sidereal Company: engineers of the railway age
    ('Robert Howlett - Isambard Kingdom Brunel and the launching chains of the Great Eastern - Google Art Project.jpg', 'm', 'noble', 'sidereal'),
    ('Joseph Locke Engineer.jpg', 'm', 'old', 'sidereal'),
    # The Starry Wisdom
    ('Fernand Khnopff Étude de femme.jpeg', 'f', 'mystic', 'wisdom'),
    ('Fernand Khnopff - Portret van Marguerite - Portrait de Marguerite - Erfgoedfonds Koning Boudewijnstichting - Fonds du Patrimoine Fondation Roi Baudouin.jpg', 'f', 'mystic noble', 'wisdom'),
]

# Manual crops (fractions of the image: centre x, centre y, width) where face finding goes astray.
CROPS: dict = {
    257842: (0.5, 0.24, 0.62), 185846: (0.5, 0.45, 0.95), 192269: (0.42, 0.42, 0.42), 145847: (0.4, 0.36, 0.62),
    222002: (0.56, 0.16, 0.42), 192711: (0.5, 0.36, 0.85), 22194: (0.5, 0.34, 0.8),
    # Full-length photographs: the head and shoulders only.
    'Chinese Military Officer, in Official Uniform and Summer Straw Hat. China, 1874-75 WDL1905.png': (0.5, 0.27, 0.55),
    'Manchu Tartar Lady.jpg': (0.5, 0.3, 0.45),
    'Olga Boznańska 1890 Bretonka.jpg': (0.6, 0.45, 0.42),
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


def crop(img, key):
    iw, ih = img.size
    if key in CROPS:
        cx, cy, cw = CROPS[key]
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


# Toning: (shadow, mid, highlight, strength, colour kept). Umber for the world above; the stranger nations their own light.
TONES = {
    'umber': ((18, 12, 9), (128, 104, 80), (236, 222, 196), 0.45, 0.55),
    'sea': ((4, 14, 16), (62, 104, 100), (196, 226, 214), 0.7, 0.35),
    'vril': ((4, 16, 18), (52, 124, 118), (190, 242, 228), 0.72, 0.3),
    'mars': ((22, 6, 4), (142, 66, 44), (244, 200, 168), 0.68, 0.35),
    'lamp': ((16, 9, 3), (150, 100, 44), (252, 222, 150), 0.62, 0.4),
    'pale': ((10, 11, 13), (118, 120, 124), (232, 234, 236), 0.75, 0.2),
}


def treat(img, tone='umber'):
    """Shared look: muted colour, toning, deeper shadows, vignette, grain."""
    black, mid, white, k, keep = TONES[tone]
    img = img.convert('RGB')
    img = ImageEnhance.Color(img).enhance(keep)
    gray = ImageOps.grayscale(img)
    if tone == 'pale':
        gray = ImageEnhance.Brightness(gray).enhance(1.08)
    toned = ImageOps.colorize(gray, black=black, mid=mid, white=white)
    img = Image.blend(img, toned, k)
    img = ImageEnhance.Contrast(img).enhance(1.12)
    img = ImageEnhance.Brightness(img).enhance(0.94)
    # vignette
    mask = Image.new('L', (W, H), 0)
    m = Image.radial_gradient('L').resize((int(W * 1.5), int(H * 1.5))).crop((int(W * 0.25), int(H * 0.22), int(W * 1.25), int(H * 1.22)))
    mask.paste(m)
    dark = Image.new('RGB', (W, H), tuple(max(0, c // 2) for c in black) if tone != 'umber' else (10, 7, 5))
    img = Image.composite(dark, img, mask.point(lambda v: int(max(0, v - 120) * 1.6)))
    # grain
    noise = Image.effect_noise((W, H), 22).convert('RGB')
    img = Image.blend(img, ImageOps.autocontrast(noise), 0.06)
    return img.filter(ImageFilter.UnsharpMask(radius=1.2, percent=40, threshold=2))


# ───────────────────────── Wikimedia Commons ─────────────────────────

WM_UA = {'User-Agent': 'AgesPortraitFetcher/1.0 (open-source hobby game; asset fetch script)'}


def wm_get(url, tries=40):
    """Commons rate-limits hard: wait out each 429 as asked."""
    for _ in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=WM_UA), timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(int(e.headers.get('retry-after') or 20) + 2)
                continue
            raise
        except Exception as e:  # noqa: BLE001
            print('  retry', e, file=sys.stderr)
            time.sleep(5)
    raise SystemExit('download failed: ' + url)


def wm_info(titles):
    """Original URL, size, licence, author and date for each file."""
    out = {}
    for i in range(0, len(titles), 40):
        chunk = titles[i:i + 40]
        q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata',
                                    'titles': '|'.join('File:' + t for t in chunk)})
        d = json.loads(wm_get('https://commons.wikimedia.org/w/api.php?' + q))
        norm = {n['to']: n['from'] for n in d['query'].get('normalized', [])}
        for pg in d['query']['pages'].values():
            if 'imageinfo' not in pg:
                print('missing on Commons:', pg.get('title'), file=sys.stderr)
                continue
            ii = pg['imageinfo'][0]
            md = ii.get('extmetadata') or {}
            val = lambda k: re.sub(r'<[^>]+>', '', (md.get(k) or {}).get('value', '')).strip()
            title = norm.get(pg['title'], pg['title'])[5:]
            out[title] = {'url': ii['url'].split('?')[0], 'width': ii.get('width', 0), 'license': val('LicenseShortName'),
                          'artist': re.sub(r'\s+', ' ', val('Artist'))[:90] or 'Unknown', 'date': val('DateTimeOriginal')[:40],
                          'page': 'https://commons.wikimedia.org/wiki/File:' + urllib.parse.quote(title.replace(' ', '_'))}
    return out


def wm_image(url, width):
    """A thumbnail in one of Commons' standard sizes (it asks that originals not be fetched in bulk)."""
    p = url.split('/wikipedia/commons/')[1]
    fn = p.split('/')[-1]
    ext = '.jpg' if fn.lower().endswith(('.tif', '.tiff')) else ''
    size = max([w for w in (330, 500, 960) if w < width] or [0])
    if not size:
        return wm_get(url)
    return wm_get(f'https://upload.wikimedia.org/wikipedia/commons/thumb/{p}/{"lossy-page1-" if ext else ""}{size}px-{fn}{ext}')


def wm_id(title):
    return 'wm' + hashlib.sha1(title.encode()).hexdigest()[:8]


def main():
    redo = '--redo' in sys.argv
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(CACHE, exist_ok=True)
    out = []
    # The Art Institute of Chicago
    meta = {}
    ids = sorted({p[0] for p in PICKS})
    for i in range(0, len(ids), 50):
        chunk = ','.join(str(x) for x in ids[i:i + 50])
        d = get_json(f'https://api.artic.edu/api/v1/artworks?ids={chunk}&fields=id,title,image_id,artist_title,artist_display,date_display,is_public_domain&limit=100')
        for a in d['data']:
            meta[a['id']] = a
    for pick in PICKS:
        aid, sex, tags, nations = pick[:4]
        tone = pick[4] if len(pick) > 4 else None
        a = meta.get(aid)
        if not a or not a.get('image_id') or not a.get('is_public_domain'):
            print('skip', aid, file=sys.stderr)
            continue
        pid = f'aic{aid}' + (f'-{tone}' if tone else '')
        dest = os.path.join(OUT, pid + '.jpg')
        if redo or not os.path.exists(dest):
            src = os.path.join(CACHE, f'{aid}.jpg')
            if not os.path.exists(src) or os.path.getsize(src) == 0:
                data = get_bytes(f"https://www.artic.edu/iiif/2/{a['image_id']}/full/843,/0/default.jpg")
                with open(src + '.part', 'wb') as fh:
                    fh.write(data)
                os.replace(src + '.part', src)
                time.sleep(0.3)
            img = Image.open(io.BytesIO(open(src, 'rb').read())).convert('RGB')
            treat(crop(img, aid), tone or 'umber').save(dest, quality=84, optimize=True, progressive=True)
            print(pid, a['title'][:50], flush=True)
        out.append({'id': pid, 'sex': sex, 'tags': tags.split(), 'nations': nations.split(), 'title': a['title'],
                    'artist': a.get('artist_title') or 'Unknown', 'date': a.get('date_display') or '',
                    'source': f'https://www.artic.edu/artworks/{aid}', 'license': 'CC0'})
    # Wikimedia Commons
    info = wm_info([c[0] for c in COMMONS])
    for pick in COMMONS:
        title, sex, tags, nations = pick[:4]
        tone = pick[4] if len(pick) > 4 else None
        inf = info.get(title)
        if not inf:
            continue
        if not re.search(r'public domain|^pd|cc0', inf['license'], re.I):
            print('not free:', title, inf['license'], file=sys.stderr)
            continue
        pid = wm_id(title) + (f'-{tone}' if tone else '')
        dest = os.path.join(OUT, pid + '.jpg')
        if redo or not os.path.exists(dest):
            src = os.path.join(CACHE, wm_id(title) + '.img')
            if not os.path.exists(src) or os.path.getsize(src) == 0:
                data = wm_image(inf['url'], inf['width'])
                with open(src + '.part', 'wb') as fh:
                    fh.write(data)
                os.replace(src + '.part', src)
                time.sleep(4)
            img = Image.open(io.BytesIO(open(src, 'rb').read())).convert('RGB')
            treat(crop(img, title), tone or 'umber').save(dest, quality=84, optimize=True, progressive=True)
            print(pid, title[:60], flush=True)
        name = re.sub(r'\.(jpe?g|png|tiff?)$', '', title, flags=re.I)
        out.append({'id': pid, 'sex': sex, 'tags': tags.split(), 'nations': nations.split(), 'title': name,
                    'artist': inf['artist'], 'date': inf['date'], 'source': inf['page'], 'license': inf['license']})
    json.dump(out, open(os.path.join(OUT, 'portraits.json'), 'w'), indent=1, ensure_ascii=False)
    # The rules engine picks portraits for AI heroes without touching the DOM: a small index for it.
    with open(os.path.join(ROOT, 'src', 'core', 'data', 'portraitList.ts'), 'w') as f:
        f.write('/** Hero portraits in public/portraits (written by tools/fetch_portraits.py). */\n')
        f.write('export interface PortraitInfo {\n  id: string;\n  sex: \'m\' | \'f\';\n  tags: string[];\n'
                '  /** The nations the face belongs to. */\n  nations: string[];\n'
                '  /** Kept only for older saved games: offered to no one. */\n  hidden?: boolean;\n}\n\n')
        f.write('export const PORTRAITS: PortraitInfo[] = [\n')
        for p in out:
            hidden = 'hidden' in p['nations']
            nations = [] if hidden else p['nations']
            f.write(f"  {{ id: '{p['id']}', sex: '{p['sex']}', tags: {json.dumps(p['tags'])}, nations: {json.dumps(nations)}{', hidden: true' if hidden else ''} }},\n")
        f.write('];\n')
    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as f:
        f.write('# Portraits\n\nPublic-domain and CC0 works from the [Art Institute of Chicago](https://www.artic.edu/open-access) '
                'open-access collection and [Wikimedia Commons](https://commons.wikimedia.org), cropped and toned by '
                '`tools/fetch_portraits.py`. Pictures used for more than one nation may appear twice, toned differently.\n\n')
        seen = set()
        for p in out:
            if p['source'] in seen:
                continue
            seen.add(p['source'])
            f.write(f"- **{p['title']}** — {p['artist']}, {p['date'] or 'n.d.'}. {p['license']}. [{p['source']}]({p['source']})\n")
    print(len(out), 'portraits')


if __name__ == '__main__':
    main()
