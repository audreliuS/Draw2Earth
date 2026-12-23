"""Extract named OpenStreetMap geometry into a rebuildable cache (not delivered)."""
from pathlib import Path
import os, sys, sqlite3, requests, osmium, hashlib
import shapely as sh

BASE = Path(__file__).resolve().parents[1]
CACHE = BASE.parent/'earth-cache'/'turkey'
EXTRACTS = {
    'istanbul': 'https://download.bbbike.org/osm/bbbike/Istanbul/Istanbul.osm.pbf',
    'turkey': 'https://download.geofabrik.de/europe/turkey-latest.osm.pbf',
    'croatia': 'https://download.geofabrik.de/europe/croatia-latest.osm.pbf',
    'groningen': 'https://download.geofabrik.de/europe/netherlands/groningen-latest.osm.pbf',
}
ROADS = {'motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','service'}
PATHS = {'footway','pedestrian','cycleway','path','track','steps','bridleway'}
ALLOW = {'designated','yes','permissive','official'}
CLOSED = {'no','private','agricultural','forestry','customers','delivery','permit','destination'}

def access(tags, kind):
    """Conservative OSM road-class inference. No turn or route guarantee."""
    base = kind.removesuffix('_link')
    public = tags.get('access')
    def allowed(keys, default):
        for key in keys:
            value=tags.get(key)
            if value:
                return value in ALLOW
        return default and (public is None or public in ALLOW)
    modes=[]
    if allowed(('motorcar','motor_vehicle','vehicle'),base in ROADS-{'service'}):
        modes.append('driving')
    if base not in {'motorway','trunk'} and tags.get('motorroad')!='yes' and tags.get('expressway')!='yes':
        if allowed(('foot',),base not in {'cycleway','bridleway','service'}):
            modes.append('walking')
        if allowed(('bicycle','vehicle'),base in (ROADS-{'service'})|{'cycleway'}):
            modes.append('bicycling')
    return ','.join(modes)

def extract(region):
    CACHE.mkdir(parents=True,exist_ok=True)
    raw=CACHE/(region+'.osm.pbf')
    if not raw.exists():
        with requests.get(EXTRACTS[region],stream=True,timeout=180) as stream:
            stream.raise_for_status()
            temp=raw.with_suffix('.download')
            with temp.open('wb') as f:
                for chunk in stream.iter_content(1024*1024): f.write(chunk)
            temp.replace(raw)
    dbpath=CACHE/(region+'.sqlite')
    dest=sqlite3.connect(dbpath.with_suffix('.pending'))
    dest.executescript('''PRAGMA synchronous=OFF;
        DROP TABLE IF EXISTS features;
        CREATE TABLE features(cat TEXT,osm_id TEXT,name TEXT,modes TEXT,kind TEXT,geom BLOB);
        DROP TABLE IF EXISTS source;
        CREATE TABLE source(url TEXT,stamp TEXT,sha256 TEXT);''')
    insert='INSERT INTO features VALUES(?,?,?,?,?,?)'
    fac=osmium.geom.WKBFactory()
    fp=osmium.FileProcessor(str(raw)).with_locations('flex_mem').with_areas(osmium.filter.KeyFilter('name','name:tr','boundary','place','historic'))
    with raw.open('rb') as f: sha=hashlib.file_digest(f,'sha256').hexdigest()
    stamp=fp.header.get('osmosis_replication_timestamp')
    print(region,stamp,sha,flush=True)
    dest.execute('INSERT INTO source VALUES(?,?,?)',(EXTRACTS[region],stamp,sha))
    fp=fp.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY|osmium.osm.AREA))
    if region in ('croatia','groningen'):
        fp=fp.with_filter(osmium.filter.KeyFilter('name','historic','natural','barrier','waterway','man_made'))
    else:
        fp=fp.with_filter(osmium.filter.KeyFilter('name','name:tr','bridge:name','ref','destination','junction:ref','natural'))
    count=0
    for o in fp:
        t=o.tags
        isarea=o.is_area()
        h=t.get('highway')
        natural=t.get('natural')
        name=t.get('name:tr') or t.get('name') or ''
        if region in ('croatia','groningen'):
            # Strictly limit overseas candidates to two small windows.
            if region=='croatia' and 'galešnjak' not in name.lower() and not (natural=='coastline' and o.is_way()):
                continue
            if isarea:
                try: p=next(iter(o.outer_rings()))[0].location
                except (StopIteration,IndexError,RuntimeError): continue
            else: p=o.nodes[0].location
            if not p.valid():continue
            if region=='croatia' and not (15.37<p.lon<15.40 and 43.97<p.lat<44.0):continue
            if region=='groningen' and not (7.182<p.lon<7.204 and 53.001<p.lat<53.014):continue
            kind=';'.join(k+'='+t[k] for k in ['historic','natural','water','waterway','barrier','man_made','place','leisure','landuse','building'] if k in t)
            modes=''
            cat='foreign'
        else:
            modes=''
            kind=''
            if isarea:
                if not name:continue
                if t.get('boundary')=='administrative' and t.get('admin_level') in ('4','6'):
                    cat='city'
                    kind=t.get('ISO3166-2') or t.get('admin_level')
                elif t.get('place') in ('island','islet'):
                    cat='island'
                elif natural=='water' and t.get('water') not in {'river','canal','stream','ditch','pool','basin','wastewater','fishpond'}:
                    cat='lake'
                    kind=t.get('water') or ''
                elif t.get('leisure') in ('park','garden','nature_reserve','recreation_ground') or t.get('boundary')=='national_park':
                    cat='park'
                elif 'building' in t and t.get('building') not in ('no','construction','roof','shed','garage','apartments','residential','house','detached'):
                    cat='building'
                    kind=t.get('building')
                elif natural in ('wood','beach','wetland','rock','glacier','scree'):
                    cat='terrain'
                    kind=natural
                else:continue
            elif h and (h in PATHS or h in ROADS or h.endswith('_link')):
                if t.get('area')=='yes' or t.get('construction') or t.get('indoor')=='yes' or t.get('access') in CLOSED: continue
                if h.endswith('_link') or t.get('junction') in ('roundabout','circular'):
                    cat='junction'
                    if not name:
                        ref=t.get('junction:ref')
                        toward=t.get('destination','').split(';')[0].strip()
                        if not (ref or toward):continue
                        name=' · '.join(x for x in (ref,toward+' yönü' if toward else 'Bağlantı rampası') if x)
                elif h in PATHS:
                    cat='path'
                    if not name:continue
                elif h=='motorway':
                    cat='motorway'
                    name=name or t.get('ref')
                else:
                    cat='road'
                    name=t.get('bridge:name') or name
                    if not name or h=='service' or (h=='residential' and len(o.nodes)<6): continue
                if not name or (not h.endswith('_link') and name.split('.')[0].isnumeric() and h!='motorway'):continue
                modes=access(t,h)
                if not modes:continue
                kind=h
            elif t.get('waterway') in ('river','stream','canal') and name:
                cat='river'
                kind=t.get('waterway')
            elif natural=='coastline':
                cat='coast'
            else: continue
        try:
            if isarea:
                osm_id=('w' if o.from_way() else 'r')+str(o.orig_id())
                geom=bytes.fromhex(fac.create_multipolygon(o))
            else:
                osm_id='w'+str(o.id)
                geom=bytes.fromhex(fac.create_linestring(o))
        except (RuntimeError,ValueError):continue
        name=' '.join(name.split())
        if len(name)>110 or (name and (name.isnumeric() or len(name)<2)): continue
        dest.execute(insert,(cat,osm_id,name,modes,kind,geom))
        count+=1
        if count%100000==0:print(region,count,flush=True)
    dest.execute('CREATE INDEX bycategory ON features(cat,name,modes)')
    dest.commit()
    print(region,list(dest.execute('SELECT cat,count(*) FROM features GROUP BY cat')),flush=True)
    dest.close()
    dbpath.with_suffix('.pending').replace(dbpath)

if __name__=='__main__':
    for name in sys.argv[1:] or ['turkey','croatia','groningen']: extract(name)

