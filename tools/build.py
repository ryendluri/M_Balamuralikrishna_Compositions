#!/usr/bin/env python3
"""Build the static MBK site data from a Postgres pg_dump file.

Usage:  python3 -I tools/build.py path/to/dump.sql docs/

Reads the INSERT or COPY data, keeps only public catalogue tables
(song, lyrics, media, raaga, taala, song_type, accompaniment_type) and writes
docs/data.js (docs/edits.js, written by edit.html, is left alone). User accounts, e-mails, favourites etc. are never exported.
Re-run it whenever you have a newer dump. Python 3 standard library only.
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parse_dump import parse, COLUMNS

# Column names from the real schema (COPY headers in the 15 Dec 2026 dump).
# Dumps that name their columns (COPY) override these; older INSERT-only dumps
# use the same order, so these lists are used for them by position.
SCHEMA = dict(
    song=['id', 'composer', 'created_at', 'created_by', 'description',
          'flute_accompaniments', 'ghatam_accompaniments', 'kanjeera_accompaniments',
          'lyrics', 'morsing_accompaniments', 'mridangam_accompaniments',
          'recording_date', 'singer', 'title', 'updated_at', 'updated_by',
          'violion_accompaniments', 'raaga_id', 'song_type_id', 'taala_id',
          'lyrics_id', 'accompaniments'],
    media=['id', 'created_at', 'external_media_id', 'updated_at', 'url',
           'media_loc_type_id', 'media_type_id', 'song_id'],
    lyrics=['id', 'name', 'content'])
LOOKUP = ['id', 'created_at', 'description', 'updated_at']  # raaga, taala, song_type, media_*
# Old single-column accompanist fields, merged into the accompaniments list.
OLD_ACC = [('flute', 'Flute'), ('ghatam', 'Ghatam'), ('kanjeera', 'Kanjeera'),
           ('morsing', 'Morsing'), ('mridangam', 'Mridangam'), ('violion', 'Violin')]

YT = re.compile(r'(?:v=|youtu\.be/|/embed/|/shorts/|/live/)([\w-]{11})')

def clean(v):
    if v is None: return ''
    v = str(v).replace('\u2028', '\n').replace('\u2029', '\n')
    return v.strip()

def num(v):
    return int(v) if isinstance(v, str) and v.isdigit() else v

def rows(t, name):
    cols = COLUMNS.get(name) or SCHEMA.get(name) or LOOKUP
    return [dict(zip(cols, r)) for r in t.get(name, [])]

def main(dump, out_dir):
    t = parse(dump)
    lookup = lambda name: {num(r['id']): clean(r['description']) for r in rows(t, name)}
    raagas, taalas, types = lookup('raaga'), lookup('taala'), lookup('song_type')
    mtypes, mloc = lookup('media_type'), lookup('media_location_type')

    media = {}
    for m in rows(t, 'media'):
        url = clean(m['url'])
        g = YT.search(url) or YT.search('v=' + clean(m['external_media_id']))
        media[num(m['song_id'])] = dict(
            url=url if url.startswith('http') or not url else 'https://' + re.sub(r'^w+\.', 'www.', url),
            yt=g.group(1) if g and 'youtube' in mloc.get(num(m['media_loc_type_id']), 'YouTube').lower() else '',
            kind=mtypes.get(num(m['media_type_id']), ''))

    comps = {}
    for r in rows(t, 'lyrics'):
        comps[num(r['id'])] = dict(id=num(r['id']), title=clean(r['name']), lyrics=clean(r['content']))

    songs = []
    for r in rows(t, 'song'):
        g = lambda k: r.get(k)
        acc = []
        try:
            for a in json.loads(g('accompaniments') or '[]'):
                names = [clean(n) for n in a.get('playedBy') or [] if clean(n)]
                if names: acc.append([clean(a.get('accompanimentTypeName')), names])
        except ValueError:
            pass
        for k, inst in OLD_ACC:
            n = clean(g(k + '_accompaniments'))
            if n and not any(n in ns for i, ns in acc if i == inst):
                acc.append([inst, [n]])
        sid, lid = num(g('id')), num(g('lyrics_id'))
        m = media.get(sid, {})
        date = clean(g('recording_date'))[:10]
        songs.append(dict(
            id=sid, t=clean(g('title')), c=lid if lid in comps else None,
            r=raagas.get(num(g('raaga_id')), clean(g('raaga_id'))),
            tl=taalas.get(num(g('taala_id')), clean(g('taala_id'))),
            ty=types.get(num(g('song_type_id')), clean(g('song_type_id'))),
            a=clean(g('singer')), cp=re.sub(r'^Dr\. ?M\.? ', 'Dr. M. ', clean(g('composer'))),
            d=date if date[:1].isdigit() else '', acc=acc,
            m=m.get('kind', ''), yt=m.get('yt', ''), u=m.get('url', ''),
            de=clean(g('description')), ly=clean(g('lyrics'))))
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
    edits = os.path.join(out_dir, 'edits.js')
    if os.path.exists(edits) and '"songs":{}' not in open(edits, encoding='utf-8').read().replace(' ', '').replace('\n', ''):
        print(f"Note: {edits} holds changes made on edit.html. They still apply on top of the new data.")

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'docs')
