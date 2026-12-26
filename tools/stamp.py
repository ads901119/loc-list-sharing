#!/usr/bin/env python3
"""Mark every file that index.html loads with one version, so that a browser never mixes a new page with older scripts or styles from its cache.

    python3 tools/stamp.py <site folder> <version>

Used by the deployment, on its own copy. The index.html in the repo stays as it is."""
import re
import sys
from pathlib import Path


def stamp(html, version):
    """Return the marked page and the number of addresses changed."""
    if not re.fullmatch(r'[A-Za-z0-9]+', version):
        raise ValueError('the version may only have letters and digits')
    root = re.search(r'<html\b[^>]*>', html)
    if not root:
        raise ValueError('no <html> element')
    if re.search(r'\sdata-v\s*=', root[0]):
        raise ValueError('the page already has a version')
    done = []

    def address(m):
        url = m[3]
        if re.match(r'[a-z][a-z0-9+.-]*:|//', url, re.I):
            return m[0]
        done.append(url)
        return f'{m[1]}{m[2]}{url}{"&" if "?" in url else "?"}v={version}{m[2]}'

    def tag(m):
        if m[1] == 'script':
            return re.sub(r'''(\ssrc=)(["'])(.*?)\2''', address, m[0])
        if re.search(r'''\srel=(["'])(?:stylesheet|icon)\1''', m[0]):
            return re.sub(r'''(\shref=)(["'])(.*?)\2''', address, m[0])
        return m[0]

    html = html.replace(root[0], f'{root[0][:-1]} data-v="{version}">', 1)
    html = re.sub(r'<(script|link)\b[^>]*>', tag, html)
    for need in ('app.js', 'app.css'):
        if need not in done:
            raise ValueError(f'{need} is not in the page')
    return html, len(done)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('usage: stamp.py <site folder> <version>')
    page = Path(sys.argv[1]) / 'index.html'
    try:
        text, count = stamp(page.read_text(encoding='utf-8'), sys.argv[2])
    except (OSError, ValueError) as e:
        sys.exit(f'stamp.py: {e}')
    page.write_text(text, encoding='utf-8')
    print(f'{count} addresses marked with version {sys.argv[2]}')
