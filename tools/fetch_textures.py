#!/usr/bin/env python3
"""
Download the CC0 ground textures the terrain shader uses from ambientCG
(https://ambientcg.com, public domain) and write web-sized colour and
normal maps to public/textures/.

    python3 tools/fetch_textures.py

Needs network access to ambientcg.com and its download host, and Pillow.
"""
import io
import pathlib
import urllib.request
import zipfile

from PIL import Image

OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'textures'
QUALITY = 86

# game name -> (ambientCG asset id, size)
TEXTURES = {
    'ground': ('Ground037', 1024),  # grass worn through to dirt
    'dirt': ('Ground109', 1024),  # churned, trampled earth
    'rock': ('Rock030', 1024),  # dark weathered rock
    # building surfaces (seen small, so half size)
    'brick': ('Bricks105', 512),
    'stone': ('Bricks113A', 512),
    'slate': ('RoofingTiles003', 512),
    'plaster': ('Plaster001', 512),
    'planks': ('Planks037A', 512),
}


def fetch(asset: str) -> zipfile.ZipFile:
    url = f'https://ambientcg.com/get?file={asset}_1K-JPG.zip'
    req = urllib.request.Request(url, headers={'User-Agent': 'ages-texture-fetch'})
    with urllib.request.urlopen(req, timeout=180) as r:
        return zipfile.ZipFile(io.BytesIO(r.read()))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (asset, size) in TEXTURES.items():
        z = fetch(asset)
        for kind, suffix in (('color', 'Color'), ('normal', 'NormalGL')):
            member = next(n for n in z.namelist() if n.endswith(f'_{suffix}.jpg'))
            im = Image.open(io.BytesIO(z.read(member))).convert('RGB')
            if im.size != (size, size):
                im = im.resize((size, size), Image.LANCZOS)
            path = OUT / f'{name}_{kind}.jpg'
            im.save(path, quality=QUALITY, optimize=True)
            print(f'{asset} {suffix} -> {path.relative_to(OUT.parent.parent)} ({path.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
