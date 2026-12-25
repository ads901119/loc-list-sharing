"""data/lists/*.json -> public/lists/all.json (what the site loads). Run after editing any list.
Never change the id of a list or place that is already online: visited records are stored against it."""
import glob, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = ROOT + '/data/lists/', ROOT + '/public/lists/all.json'

def main():
    order = [x['id'] for x in json.load(open(SRC + 'index.json', encoding='utf-8'))]
    lists, bad, seen = [], [], set()
    for f in glob.glob(SRC + '*.json'):
        if f.endswith('/index.json'): continue
        d = json.load(open(f, encoding='utf-8')); lid = d['id']
        if not re.fullmatch(r'[A-Za-z0-9_-]+', lid) or '--' in lid or lid in seen: bad.append(f'bad or repeated list id {lid}')
        seen.add(lid); ids = [p['id'] for p in d['places']]
        if len(set(ids)) != len(ids): bad.append(f'{lid}: repeated place id')
        for p in d['places']:
            if not re.fullmatch(r'[A-Za-z0-9_-]+', p['id']): bad.append(f"{lid}: bad place id {p['id']}")
            if not p.get('name'): bad.append(f"{lid}: {p['id']} has no name")
            la, ln = p.get('lat'), p.get('lng')
            if (la is None) != (ln is None) or la is not None and not (-90 <= la <= 90 and -180 <= ln <= 180): bad.append(f"{lid}: {p['id']} has bad coordinates")
        lists.append(d)
    if bad: sys.exit('\n'.join(bad))
    lists.sort(key=lambda d: (order.index(d['id']) if d['id'] in order else len(order), d['id']))
    q = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    keep = lambda d: {k: d.get(k) or e for k, e in (('id', ''), ('name', ''), ('description', ''), ('source_urls', []), ('i18n', {}))}
    with open(OUT, 'w', encoding='utf-8') as o:
        o.write('[\n' + ',\n'.join(q(keep(d))[:-1] + ',"places":[\n' + ',\n'.join(map(q, d['places'])) + '\n]}' for d in lists) + '\n]')
    print(len(lists), 'lists,', sum(len(d['places']) for d in lists), 'places')
main()
