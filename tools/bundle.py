#!/usr/bin/env python3
"""Pack docs/ into one self-contained HTML file (CSS, JS, data and images inlined).

Usage:  python3 -I tools/bundle.py docs mbk-archive.html

The result opens by double-click with no internet (fonts fall back to system fonts
offline; YouTube links need internet). Run tools/build.py first after a new dump.
"""
import base64, mimetypes, os, re, sys

def data_uri(path):
    mime = mimetypes.guess_type(path)[0] or ('image/webp' if path.endswith('.webp') else 'application/octet-stream')
    return f'data:{mime};base64,' + base64.b64encode(open(path, 'rb').read()).decode()

def main(src, out):
    rd = lambda n: open(os.path.join(src, n), encoding='utf-8').read()
    html = rd('index.html')
    css = re.sub(r'url\((img/[^)]+)\)', lambda m: f'url({data_uri(os.path.join(src, m.group(1)))})', rd('style.css'))
    js = lambda n: rd(n).replace('</', '<\\/')
    html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + css + '</style>')
    html = html.replace('<script src="data.js"></script>', '<script>' + js('data.js') + '</script>')
    html = html.replace('<script src="edits.js"></script>', '<script>' + js('edits.js') + '</script>')
    html = html.replace('<script src="app.js"></script>', '<script>\n' + js('app.js') + '</script>')
    html = re.sub(r'src="(img/[^"]+)"', lambda m: f'src="{data_uri(os.path.join(src, m.group(1)))}"', html)
    # YouTube refuses to play embedded videos from a local file, so link out instead.
    html = html.replace('<html lang="en">', '<html lang="en" data-embeds="off">', 1)
    assert 'src="img/' not in html and 'href="style.css"' not in html
    open(out, 'w', encoding='utf-8').write(html)
    print(f'{out}: {os.path.getsize(out) / 1e6:.1f} MB')

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'docs', sys.argv[2] if len(sys.argv) > 2 else 'mbk-archive.html')
