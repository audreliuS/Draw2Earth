"""Check cached OSM lineage, label constraints, access and geometry."""
import json, sqlite3, collections, sys, re
from math import isfinite
from turkey_build import db, BASE, QUOTA, LINEAR

def verify():
    origin='istanbul' if '--istanbul' in sys.argv else 'turkey'
    data=(BASE/'dist'/'turkey.json').read_bytes()
    rows=json.loads(data)
    assert 1000<=len(rows)<=6000 and len(data)<=10_000_000
    assert len({r['id'] for r in rows})==len(rows)
    lookup={r['id'][1:].split('-')[0] for r in rows}
    tags=collections.defaultdict(list)
    for region in [origin,'groningen','croatia']:
        for osm_id,modes,cat in db(region).execute('SELECT osm_id,modes,cat FROM features'):
            if osm_id in lookup:tags[osm_id].append((modes,cat))
    for r in rows:
        assert r['source']=='OSM' and r['cat'] in QUOTA
        assert r['country'] in ('TR','NL','HR') and r['city'] and r['name']
        source=re.fullmatch(r't([wr])(\d+)-(.+)',r['id'])
        assert source and source.group(3)==r['cat']
        kind='way' if source.group(1)=='w' else 'relation'
        assert r['url']==f'https://www.openstreetmap.org/{kind}/{source.group(2)}'
        assert len(r['paths'])==1
        path=r['paths'][0]
        assert 3<=len(path)<=80 and len({tuple(p) for p in path})>=3
        assert all(isfinite(x) and isfinite(y) and 7<x<45 and 35<y<54 for x,y in path)
        if r['country']=='TR':
            assert all(25<x<45 and 35<y<43 for x,y in path)
        if r['cat'] in LINEAR-{'river'}:
            assert r['modes'] and set(r['modes'])<={'walking','bicycling','driving'}
            if r['cat']=='motorway':assert r['modes']==['driving']
        else:assert 'modes' not in r
        expect=(','.join(r.get('modes',[])),r['cat'] if r['country']=='TR' else 'foreign')
        assert expect in tags[source.group(1)+source.group(2)],r['id']
    cities=collections.Counter(r['city'] for r in rows if r['country']=='TR')
    if origin=='turkey':
        assert len(cities)==81, (len(cities),list(cities))
        assert all(cities[name]>10 for name in ('İstanbul','Ankara','İzmir','Bursa','Antalya'))
    assert any(r['name']=='Galešnjak' for r in rows)
    assert any('Bourtange' in r['name'] for r in rows)
    print(len(rows),'rows',len(data),'bytes',len(cities),'provinces')
    print('Classes',dict(collections.Counter(r['cat'] for r in rows)))
    print('Access',dict(collections.Counter(m for r in rows for m in r.get('modes',[]))))
    print('Most represented',cities.most_common(10))
if __name__=='__main__':verify()

