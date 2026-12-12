"""Parse a pg_dump data-only file (INSERT INTO schema.table VALUES (...);) into rows per table."""
import re, sys
from collections import defaultdict

HEAD = re.compile(r'INSERT INTO ([\w."]+) VALUES \(')

def parse_values(s, i):
    """Parse a value tuple starting just after '('. Returns (values, index after ');')."""
    vals = []
    n = len(s)
    while True:
        while s[i] in ' \t\r\n': i += 1
        c = s[i]
        if c == "'" or (c in 'Ee' and s[i+1] == "'"):
            if c != "'": i += 1
            i += 1; buf = []
            while True:
                j = s.index("'", i)
                buf.append(s[i:j])
                if j + 1 < n and s[j+1] == "'":
                    buf.append("'"); i = j + 2
                else:
                    i = j + 1; break
            v = ''.join(buf)
            # optional cast like '...'::type
            m = re.match(r'::[\w ."\[\]]+', s[i:])
            if m: i += m.end()
        else:
            m = re.match(r"NULL|true|false|-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?", s[i:])
            if not m: raise ValueError('bad token at %d: %r' % (i, s[i:i+40]))
            t = m.group(0); i += m.end()
            v = None if t == 'NULL' else True if t == 'true' else False if t == 'false' else (float(t) if re.search(r'[.eE]', t) else int(t))
        vals.append(v)
        while s[i] in ' \t\r\n': i += 1
        if s[i] == ',': i += 1; continue
        if s[i] == ')':
            i += 1
            while s[i] in ' \t\r\n': i += 1
            assert s[i] == ';', s[i:i+20]
            return vals, i + 1
        raise ValueError('unexpected %r at %d' % (s[i:i+40], i))

def parse(path):
    s = open(path, encoding='utf-8').read().replace('\r\n', '\n')
    tables = defaultdict(list)
    pos = 0
    while True:
        m = HEAD.search(s, pos)
        if not m: break
        name = m.group(1).split('.')[-1].strip('"')
        vals, pos = parse_values(s, m.end())
        tables[name].append(vals)
    return tables

if __name__ == '__main__':
    t = parse(sys.argv[1])
    for k, v in t.items():
        print(k, len(v), 'rows', sorted({len(r) for r in v}), 'cols')
