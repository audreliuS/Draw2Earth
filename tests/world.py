"""Run from the repository root with python -B tests/world.py."""
from collections import Counter
from itertools import pairwise
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parent / 'earth-cache' / 'world' / 'deps'))
from shapely.geometry import Polygon, shape

dist = ROOT / 'dist'
data = json.loads((dist/'world.json').read_text(encoding='utf-8'))
assert 5000 <= len(data) <= 11000
assert (dist/'world.json').stat().st_size < 14_000_000
assert len({r['id'] for r in data}) == len(data)
assert len({str(r['paths']) for r in data}) == len(data)
for row in data:
    assert row['id'].startswith('w')
    assert row['source']=='NE' and row['url'].startswith('https://www.naturalearthdata.com/downloads/')
    assert isinstance(row['city'],str) and isinstance(row['natural'],bool)
    assert row['name'].strip() and '?' not in row['name']
    assert row['country']=='' or re.fullmatch('[A-Z]{2}',row['country'])
    assert row['country'] not in ('XX','ZZ','XK')
    assert 4 <= sum(map(len,row['paths'])) <= 85, row['id']
    for path in row['paths']:
        assert len({tuple(p) for p in path})>=3
        assert all(-180<=lon<=180 and -90<=lat<=90 for lon,lat in path)
        assert all(a!=b and abs(a[0]-b[0])<=180 for a,b in pairwise(path))
        if path[0]==path[-1]:
            assert Polygon(path).is_valid, row['id']
counts=Counter(x['cat'] for x in data)
for key, minimum in dict(country=220,city=4000,island=200,terrain=300,road=1000,coast=100,lake=500,river=700).items():
    assert counts[key]>=minimum, key
tr=[r for r in data if r['country']=='TR']
provinces={r['city'] for r in tr if r['cat']=='city'}
assert len(provinces)==81 and {'İstanbul','Ankara','İzmir','Ağrı','Mersin','Van'}<=provinces
assert {'Kızılırmak','Tuz Gölü','Van Gölü','Türkiye','Dicle · Türkiye kesimi','Fırat · Türkiye kesimi','Toros Dağları','İstanbul kıyısı'} <= {r['name'] for r in tr}
assert {'US','BR','ZA','AU','CN','JP','FR','DE','ID','TR'} <= {r['country'] for r in data if r['cat']=='country'}
land=json.loads((dist/'land.json').read_text(encoding='utf-8'))
assert land['type']=='FeatureCollection' and len(land['features'])>=225
assert (dist/'land.json').stat().st_size<500000
assert all(shape(f['geometry']).is_valid and not shape(f['geometry']).is_empty for f in land['features'])
print(len(data),'unique records',dict(counts))
print(len(tr),'TR features,',len(provinces),'provinces,',len(land['features']),'valid basemap geometries')

