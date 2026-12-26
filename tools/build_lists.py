"""data/lists/*.json -> public/lists/all.json (names and positions, loaded first) and public/lists/text-<language>.json (the introductions
of the places, loaded for one language at a time). Run after editing any list. data/groups.json says under which heading a list is shown, and in which order.
Never change the id of a list or place that is already online: visited records are stored against it."""
import glob, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = ROOT + '/data/lists/', ROOT + '/public/lists/'
LANGS = ['zh-Hant', 'zh-Hans', 'en', 'ja']

def main():
    groups = json.load(open(ROOT + '/data/groups.json', encoding='utf-8'))
    order = [i for g in groups.values() for i in g]; group = {i: k for k, g in groups.items() for i in g}
    lists, bad, seen, text = [], [], set(), {k: {} for k in LANGS}
    if len(set(order)) != len(order): bad.append('a list is in two groups')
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
    for i in seen ^ set(order): bad.append(f'{i} must be in both data/lists and data/groups.json')
    if bad: sys.exit('\n'.join(bad))
    lists.sort(key=lambda d: order.index(d['id']))
    q = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    keep = lambda d: {k: d.get(k) or e for k, e in (('id', ''), ('name', ''), ('group', ''), ('description', ''), ('source_urls', []), ('i18n', {}))}
    def core(lid, p):
        """The place without its introductions, which go into the language files. The one without a language is in traditional Chinese."""
        p = dict(p); words = {k: dict(v) for k, v in (p.pop('i18n', None) or {}).items()}; plain = p.pop('description', '')
        for k in LANGS:
            t = words.get(k, {}).pop('description', '') or (plain if k == 'zh-Hant' else '')
            if t: text[k].setdefault(lid, {})[p['id']] = t
        words = {k: v for k, v in words.items() if v}
        return {**p, 'i18n': words} if words else p
    with open(OUT + 'all.json', 'w', encoding='utf-8') as o:
        o.write('[\n' + ',\n'.join(q(keep({**d, 'group': group[d['id']]}))[:-1] + ',"places":[\n' + ',\n'.join(q(core(d['id'], p)) for p in d['places']) + '\n]}' for d in lists) + '\n]')
    for k in LANGS:
        with open(f'{OUT}text-{k}.json', 'w', encoding='utf-8') as o:
            o.write('{\n' + ',\n'.join(q(i) + ':{\n' + ',\n'.join(q(a) + ':' + q(b) for a, b in t.items()) + '\n}' for i, t in text[k].items()) + '\n}')
    print(len(lists), 'lists,', sum(len(d['places']) for d in lists), 'places')
main()
