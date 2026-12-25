"""division.parquet (from probe.py) -> public/map/places.json: town names in ja / en / zh-Hant / zh-Hans."""
import json, os, re, shapely, pyarrow.parquet as pq
from opencc import OpenCC
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/map/places.json')
cc = OpenCC('tw2sp'); rows = []
for r in pq.read_table('division.parquet', columns=['subtype', 'class', 'names', 'population', 'geometry']).to_pylist():
    k = 'pref' if r['subtype'] == 'region' else r['class'] if r['class'] in ('city', 'town') else 'town' if r['class'] == 'village' else None
    if not k: continue
    n = r['names']['primary']; c = dict(r['names']['common'] or []); hant = c.get('zh-Hant') or n
    g = shapely.from_wkb(r['geometry'])
    rows.append([n, k, round(g.y, 4), round(g.x, 4), r['population'] or 0, re.sub(r' (Prefecture|City)$', '', c.get('en') or n), hant, c.get('zh-Hans') or cc.convert(hant)])
rows.sort(key=lambda x: ({'pref': 0, 'city': 1, 'town': 2}[x[1]], -x[4]))
with open(OUT, 'w', encoding='utf-8') as f: f.write('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in rows) + '\n]')
print(len(rows), 'places')
