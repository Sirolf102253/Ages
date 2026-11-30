#!/usr/bin/env python3
"""
Fetch the game's music: public-domain / CC0 recordings of nineteenth- and
early twentieth-century orchestral works from Wikimedia Commons, normalised
in loudness and encoded as Opus (public/music/*.ogg), with tracks.json and
CREDITS.md beside them.

    python3 tools/fetch_music.py            # fetch anything missing
    python3 tools/fetch_music.py --force    # re-encode everything

With ffmpeg (libopus) the pieces are loudness-normalised and re-encoded
small; without it, Commons' own Ogg copies are used as they are and the game
levels their loudness while playing. Downloads are cached in
tools/.cache/music. The results are not committed (public/music is ignored):
run this on your own machine, or use Settings → Download period music in
the desktop app.
"""
import shutil
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'music')
CACHE = os.path.join(ROOT, 'tools', '.cache', 'music')
UA = 'AgesAssetFetcher/1.0 (personal hobby game; low-volume asset downloads)'
API = 'https://commons.wikimedia.org/w/api.php'
BITRATE = '56k'
TARGET_LUFS = -20

# (slug, Commons file, composer, title, moods, trim) — trim = (start, end) seconds or None.
# Moods: menu, world0 (the Surface), world1 (the Hollow Earth), world2 (the Aether), battle.
TRACKS = [
    ('elgar-nimrod', 'Elgar; Enigma variations, Theme IX. Nimrod.ogg', 'Edward Elgar', 'Enigma Variations: IX. Nimrod (1899)', ['menu'], None),
    ('grieg-death-of-aase', 'Grieg - Peer Gynt Suite No. 1, Op. 46 - II. The Death of Aase (Musopen Symphony).flac', 'Edvard Grieg', 'Peer Gynt: The Death of Åse', ['menu', 'world1'], None),
    ('dvorak-largo', "Antonin Dvorak - symphony no. 9 in e minor 'from the new world', op. 95 - ii. largo.ogg", 'Antonín Dvořák', 'Symphony No. 9 “From the New World”: II. Largo', ['menu', 'world0'], None),
    ('brahms-3-allegretto', 'Brahms - Symphony No. 3 in F major, Op. 90 - III. Poco allegretto (Musopen Symphony).flac', 'Johannes Brahms', 'Symphony No. 3: III. Poco allegretto', ['menu', 'world0'], None),
    ('grieg-morning', 'Musopen - Morning.ogg', 'Edvard Grieg', 'Peer Gynt: Morning Mood', ['world0'], None),
    ('borodin-steppes', 'Alexander Borodin - In The Steppes Of Central Asia.ogg', 'Alexander Borodin', 'In the Steppes of Central Asia', ['world0'], None),
    ('smetana-vltava', 'Smetana, Má vlast - Vltava - The Moldau.ogg', 'Bedřich Smetana', 'Má vlast: Vltava', ['world0'], None),
    ('tchaikovsky-swan-waltz', 'Tchaikovsky Swan Lake Op.20 No.2.Waltz.ogg', 'Pyotr Ilyich Tchaikovsky', 'Swan Lake: Waltz', ['world0'], None),
    ('elgar-pomp-1', 'ELGAR Pomp and Circumstance in D, Opus 39, No. 1 - United States Marine Band.mp3', 'Edward Elgar', 'Pomp and Circumstance March No. 1 (1901)', ['world0'], None),
    ('sousa-imperial-edward', '"Imperial Edward" (1902) by John Philip Sousa, performed by the U.S. Marine Band directed by Col. Jason K. Fettig.ogg', 'John Philip Sousa', 'Imperial Edward (1902)', ['world0'], None),
    ('grieg-mountain-king', 'Musopen - In the Hall Of The Mountain King.ogg', 'Edvard Grieg', 'Peer Gynt: In the Hall of the Mountain King', ['world1', 'battle'], None),
    ('mussorgsky-bald-mountain', 'Modest Mussorgsky - night on bald mountain.ogg', 'Modest Mussorgsky', 'Night on Bald Mountain', ['world1', 'battle'], None),
    ('saint-saens-danse-macabre', 'PhiladelphiaSymphonyOrchestra-DanseMacabre.ogg', 'Camille Saint-Saëns', 'Danse macabre', ['world1'], None),
    ('rimsky-scheherazade-3', 'Rimsky-Korsakov. Scheherazade, Symphonic Suite, Op. 35 - 03 The Young Prince And Princess.ogg', 'Nikolai Rimsky-Korsakov', 'Scheherazade: III. The Young Prince and the Young Princess', ['world2', 'world1'], None),
    ('debussy-clair-de-lune', 'Clair de Lune by Claude Debussy (1905, piano solo).opus', 'Claude Debussy', 'Suite bergamasque: Clair de lune (1905)', ['world2'], None),
    ('satie-gymnopedie-1', 'Satie Gymnopedie No 1 performed by Michael Laucke.flac', 'Erik Satie', 'Gymnopédie No. 1', ['world2'], None),
    ('holst-mars', 'Holst- mars.ogg', 'Gustav Holst', 'The Planets: Mars, the Bringer of War', ['battle'], None),
    ('wagner-valkyries', 'Richard Wagner - Ride of the Valkyries.ogg', 'Richard Wagner', 'Die Walküre: Ride of the Valkyries', ['battle'], None),
    ('tchaikovsky-6-march', "Tchaikovsky - Symphony No. 6 in B minor, Op. 74 'Pathétique' - III. Allegro molto vivace (Musopen Symphony).flac", 'Pyotr Ilyich Tchaikovsky', 'Symphony No. 6 “Pathétique”: III. Allegro molto vivace', ['battle'], None),
    ('verdi-aida-march', 'Triumphal March from Aida.ogg', 'Giuseppe Verdi', 'Aida: Triumphal March', ['battle', 'world0'], None),
]


def api(params):
    url = API + '?' + urllib.parse.urlencode({**params, 'format': 'json'})
    for _ in range(10):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            wait = int(e.headers.get('retry-after') or 10) + 2
            print(f'  (HTTP {e.code}, waiting {wait}s)')
            time.sleep(wait)
    raise SystemExit('Commons API unavailable')


def strip_html(s):
    s = re.sub(r'<[^>]+>', ' ', s or '')
    s = re.sub(r'\s+', ' ', s).strip()
    return s


def lookup(titles):
    """File info for each title: original url, size, derivatives, licence and credits."""
    out = {}
    for i in range(0, len(titles), 20):
        batch = titles[i:i + 20]
        d = api({'action': 'query', 'titles': '|'.join('File:' + t for t in batch), 'prop': 'videoinfo',
                 'viprop': 'url|size|derivatives|extmetadata|metadata', 'viextmetadatafilter': 'Artist|LicenseShortName|Credit|ObjectName'})
        norm = {n['to']: n['from'] for n in d['query'].get('normalized', [])}
        for p in d['query']['pages'].values():
            title = norm.get(p['title'], p['title'])[5:]
            if 'videoinfo' not in p:
                print('  missing on Commons:', title)
                continue
            vi = p['videoinfo'][0]
            meta = vi.get('extmetadata', {})
            md = {m['name']: m['value'] for m in (vi.get('metadata') or []) if isinstance(m, dict) and 'name' in m}
            out[title] = {
                'length': float(md.get('length') or md.get('playtime_seconds') or 0),
                'url': vi['url'], 'size': vi['size'], 'page': vi.get('descriptionurl', ''),
                'derivatives': vi.get('derivatives', []),
                'artist': strip_html(meta.get('Artist', {}).get('value', '')),
                'license': strip_html(meta.get('LicenseShortName', {}).get('value', '')),
            }
        time.sleep(2)
    return out


def download(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    tmp = dest + '.part'
    for _ in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=300) as r, open(tmp, 'wb') as f:
                while True:
                    chunk = r.read(1 << 16)
                    if not chunk:
                        break
                    f.write(chunk)
            os.replace(tmp, dest)
            return
        except urllib.error.HTTPError as e:
            wait = int(e.headers.get('retry-after') or 15) + 3
            print(f'  (HTTP {e.code}, waiting {wait}s)')
            time.sleep(wait)
    raise SystemExit('download failed: ' + url)


HAVE_FFMPEG = bool(shutil.which('ffmpeg'))


def source_url(info):
    """The original if small (and playable), else Commons' own transcode (an Ogg Vorbis or MP3 copy)."""
    playable = info['url'].lower().split('?')[0].endswith(('.ogg', '.oga', '.opus', '.mp3'))
    if info['size'] <= 25_000_000 and (HAVE_FFMPEG or playable):
        return info['url']
    for want in ('audio/ogg', 'audio/mpeg'):
        for d in info['derivatives']:
            if d.get('type', '').startswith(want) and 'transcoded' in d.get('src', ''):
                return d['src']
    return info['url']


def encode(src, dest, trim):
    cut = []
    if trim:
        cut = ['-ss', str(trim[0]), '-to', str(trim[1])]
    # Two-pass EBU R128 normalisation, linear where possible so the dynamics survive.
    probe = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *cut, '-i', src, '-af', f'loudnorm=I={TARGET_LUFS}:TP=-1.5:LRA=18:print_format=json', '-f', 'null', '-'],
                           capture_output=True, text=True)
    m = re.search(r'\{[^{}]*"input_i"[^{}]*\}', probe.stderr, re.S)
    meas = json.loads(m.group(0)) if m else None
    af = f'loudnorm=I={TARGET_LUFS}:TP=-1.5:LRA=18'
    if meas:
        af += (f":measured_I={meas['input_i']}:measured_TP={meas['input_tp']}:measured_LRA={meas['input_lra']}"
               f":measured_thresh={meas['input_thresh']}:offset={meas['target_offset']}:linear=true")
    fade = 'afade=t=in:d=1.5'
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *cut, '-i', src, '-vn', '-af', f'{af},{fade}',
                    '-ar', '48000', '-ac', '2', '-c:a', 'libopus', '-b:a', BITRATE, '-vbr', 'on', '-application', 'audio', dest], check=True)


def duration(path, fallback=0):
    if not shutil.which('ffprobe'):
        return round(fallback or 0)
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True)
    try:
        return round(float(r.stdout.strip()))
    except ValueError:
        return round(fallback or 0)


def main():
    force = '--force' in sys.argv
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(CACHE, exist_ok=True)
    info = lookup([t[1] for t in TRACKS])
    manifest, credits = [], []
    for slug, title, composer, name, moods, trim in TRACKS:
        meta = info.get(title)
        if not meta:
            continue
        print(f'[{len(manifest) + 1}/{len(TRACKS)}] {composer}: {name}', flush=True)
        url = source_url(meta)
        ext = os.path.splitext(urllib.parse.urlparse(url).path)[1].lower() or '.ogg'
        # Encoded files are Opus in Ogg; unencoded ones keep their own container.
        out_ext = '.ogg' if HAVE_FFMPEG else ext
        dest = os.path.join(OUT, slug + out_ext)
        if force or not os.path.exists(dest):
            src = os.path.join(CACHE, slug + ext)
            print(f'{slug}: downloading {url.split("/")[-1][:70]}', flush=True)
            download(url, src)
            if HAVE_FFMPEG:
                print(f'{slug}: encoding', flush=True)
                encode(src, dest, trim)
            else:
                shutil.copyfile(src, dest)
            time.sleep(1)
        performer = meta['artist'] or 'Unknown performers'
        # The Artist field usually names the composer first; keep the performers.
        performer = re.sub(r'^.*?(Musopen Symphony Orchestra|United States Marine Band|U\.S\. Marine Band)', r'\1', performer) if 'Musopen' in performer or 'Marine Band' in performer else performer
        manifest.append({'file': os.path.basename(dest), 'title': name, 'composer': composer, 'performer': performer[:120],
                         'license': meta['license'], 'source': meta['page'], 'moods': moods, 'seconds': duration(dest, meta['length']),
                         'normalized': HAVE_FFMPEG})
        credits.append(f'- **{composer}: {name}** — {performer[:160]}. {meta["license"]}. [{title}]({meta["page"]})')
    with open(os.path.join(OUT, 'tracks.json'), 'w') as f:
        json.dump(manifest, f, indent=1, ensure_ascii=False)
    total = sum(t['seconds'] for t in manifest)
    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as f:
        f.write('# Music\n\nRecordings of nineteenth- and early twentieth-century works, all in the public domain or released under CC0, '
                'from [Wikimedia Commons](https://commons.wikimedia.org). Normalised in loudness and re-encoded as Opus by '
                '`tools/fetch_music.py`.\n\n' + '\n'.join(credits) + f'\n\n{len(manifest)} pieces, {total // 60} minutes.\n')
    print(f'{len(manifest)} tracks, {total // 60} min, {sum(os.path.getsize(os.path.join(OUT, t["file"])) for t in manifest) / 1e6:.1f} MB'
          + ('' if HAVE_FFMPEG else ' (no ffmpeg: original files, levelled in the game)'), flush=True)


if __name__ == '__main__':
    main()
