#!/usr/bin/env python3
"""Build the static MBK site data from a Postgres data-only dump.

Usage:  python3 -I tools/build.py path/to/dump.sql docs/

Reads the INSERT statements, keeps only public catalogue tables
(song, lyrics, media, raaga, taala, song_type, accompaniment_type) and writes
docs/data.js. User accounts, e-mails, favourites etc. are never exported.
Re-run it whenever you have a newer dump. Python 3 standard library only.
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parse_dump import parse

# Column positions inferred from the dump (it has no CREATE TABLE statements).
# Names marked GUESS are inferred from the values, not from the real schema.
SONG = dict(id=0, composer=1, created=2, description=4, lyrics_text=8,
            mridangam=10,   # GUESS: e.g. "Burra Sriram" (mridangam in description)
            date=11,        # GUESS: performance / publish date
            artist=12, title=13, updated=14,
            violin=16,      # GUESS: e.g. "VL Kumar", "Annavarapu Ramaswami"
            raaga=17, song_type=18, taala=19, lyrics_id=20, accompaniments=21)
MEDIA = dict(id=0, key=2, url=4, location_type=5, media_type=6, song_id=7)
LYRICS = dict(id=0, title=1, text=2)

YT = re.compile(r'(?:v=|youtu\.be/|/embed/|/shorts/|/live/)([\w-]{11})')

def clean(v):
    if v is None: return ''
    v = str(v).replace(' ', '\n').replace(' ', '\n')
    return v.strip()

def main(dump, out_dir):
    t = parse(dump)
    lookup = lambda name: {r[0]: clean(r[2]) for r in t.get(name, [])}
    raagas, taalas, types = lookup('raaga'), lookup('taala'), lookup('song_type')
    mtypes = {r[0]: clean(r[2]) for r in t.get('media_type', [])}
    mloc = {r[0]: clean(r[2]) for r in t.get('media_location_type', [])}

    media = {}
    for m in t.get('media', []):
        url = clean(m[MEDIA['url']])
        g = YT.search(url) or YT.search('v=' + clean(m[MEDIA['key']]))
        media[m[MEDIA['song_id']]] = dict(
            url=url if url.startswith('http') or not url else 'https://' + re.sub(r'^w+\.', 'www.', url),
            yt=g.group(1) if g and 'youtube' in mloc.get(m[MEDIA['location_type']], 'YouTube').lower() else '',
            kind=mtypes.get(m[MEDIA['media_type']], ''))

    comps = {}
    for r in t.get('lyrics', []):
        comps[r[0]] = dict(id=r[0], title=clean(r[LYRICS['title']]), lyrics=clean(r[LYRICS['text']]))

    songs = []
    for r in t['song']:
        g = lambda k: r[SONG[k]] if SONG[k] < len(r) else None
        acc = []
        try:
            for a in json.loads(g('accompaniments') or '[]'):
                names = [clean(n) for n in a.get('playedBy') or [] if clean(n)]
                if names: acc.append([clean(a.get('accompanimentTypeName')), names])
        except ValueError:
            pass
        for k, inst in (('violin', 'Violin'), ('mridangam', 'Mridangam')):
            n = clean(g(k))
            if n and not any(n in ns for i, ns in acc if i == inst):
                acc.append([inst, [n]])
        m = media.get(g('id'), {})
        date = clean(g('date'))[:10]
        songs.append(dict(
            id=g('id'), t=clean(g('title')), c=g('lyrics_id') if g('lyrics_id') in comps else None,
            r=raagas.get(g('raaga'), clean(g('raaga'))), tl=taalas.get(g('taala'), clean(g('taala'))),
            ty=types.get(g('song_type'), clean(g('song_type'))),
            a=clean(g('artist')), cp=re.sub(r'^Dr\. ?M\.? ', 'Dr. M. ', clean(g('composer'))),
            d=date if date[:1].isdigit() else '', acc=acc,
            m=m.get('kind', ''), yt=m.get('yt', ''), u=m.get('url', ''),
            de=clean(g('description')), ly=clean(g('lyrics_text'))))
    songs.sort(key=lambda s: (s['t'].lower(), s['d']))

    used = {s['c'] for s in songs}
    data = dict(generated=os.path.basename(dump), songs=songs,
                compositions=[c for c in comps.values() if c['id'] in used])
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, 'data.js'), 'w', encoding='utf-8') as f:
        f.write('window.MBK_DATA=')
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print(f"{len(songs)} recordings, {len(data['compositions'])} compositions -> {out_dir}/data.js")

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'docs')
