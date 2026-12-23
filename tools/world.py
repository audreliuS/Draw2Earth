#!/usr/bin/env python3
"""Build the Draw2Earth world corpus from Natural Earth public-domain vectors."""
from __future__ import annotations

import argparse
from collections import defaultdict, Counter
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
from itertools import pairwise
import json
from pathlib import Path
import re
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT.parent / 'earth-cache' / 'world'
DIST = ROOT / 'dist'
sys.path.insert(0, str(CACHE / 'deps'))

import shapefile
import shapely as shp
from shapely.geometry import shape, MultiPolygon, LineString, Point
from shapely.strtree import STRtree

PHYSICAL = 'https://www.naturalearthdata.com/downloads/10m-physical-vectors/'
CULTURAL = 'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/'
LAYERS = {name:'physical' for name in (
    'coastline','rivers_lake_centerlines','lakes','geography_regions_polys')}
LAYERS.update({name:'cultural' for name in ('admin_0_countries','admin_1_states_provinces','roads')})
LAYERS['50m_admin_0_countries'] = 'cultural'

def filename(layer):
    return 'ne_' + (layer if layer.startswith('50m_') else '10m_' + layer)

def fetch(layer):
    base = filename(layer)
    path = CACHE / (base + '.zip')
    if not path.is_file():
        url = f'https://naturalearth.s3.amazonaws.com/{base.split("_")[1]}_{LAYERS[layer]}/{path.name}'
        with urllib.request.urlopen(url, timeout=90) as response:
            body = response.read()
        if not zipfile.is_zipfile(BytesIO(body)):
            raise ValueError(f'Not an archive: {url}')
        path.write_bytes(body)

def records(layer):
    base = filename(layer)
    with zipfile.ZipFile(CACHE / (base + '.zip')) as archive:
        streams = {e: BytesIO(archive.read(base + '.' + e)) for e in ('shp','shx','dbf')}
    with shapefile.Reader(**streams) as reader:
        for row in reader.iterShapeRecords():
            if row.shape.points:
                yield {k.lower(): v for k,v in row.record.as_dict().items()}, row.shape

def label(row):
    return ' '.join((row.get('name_tr') or row.get('name_en') or row.get('name') or '').split())

def iso(row):
    code = row.get('iso_a2_eh') or row.get('iso_a2','')
    return code if re.fullmatch('[A-Z]{2}', code) and code not in ('XK','XX','ZZ') else ''

def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',',':'), allow_nan=False)

def save(name, payload):
    path = DIST / name
    temp = path.with_suffix('.tmp')
    temp.write_text(compact(payload), encoding='utf-8')
    temp.replace(path)
    print(name, path.stat().st_size, 'bytes', flush=True)

def basemap():
    # Shared borders must be simplified once across all countries to avoid cracks.
    geoms, props = [], []
    for row, raw in records('50m_admin_0_countries'):
        g = shape(raw.__geo_interface__)
        parts = sorted(shp.get_parts(g),key=lambda x:-x.area)
        geoms.append(MultiPolygon([p for p in parts if p.area>=0.025 or p is parts[0]]))
        props.append(dict(iso=iso(row),name=label(row)))
    reduced = shp.coverage_simplify(geoms,0.135)
    features=[]
    for properties, g in zip(props,reduced):
        # Reject invalid rounding, increasing precision locally if necessary.
        for digits in (3,4,5,6,9):
            geometry=shp.transform(g,lambda coords:coords.round(digits))
            if geometry.is_valid:
                break
        features.append(dict(type='Feature',properties=properties,geometry=geometry.__geo_interface__))
    save('land.json',dict(type='FeatureCollection',features=features))

def components(g):
    if g.geom_type in ('MultiLineString','MultiPolygon','GeometryCollection'):
        for part in g.geoms:
            yield from components(part)
    elif g.geom_type=='Polygon' and not g.is_empty:
        yield LineString(g.exterior)
    elif g.geom_type in ('LineString','LinearRing') and not g.is_empty:
        yield g

def simplify(line, budget, *, preserve=False):
    # Douglas-Peucker tolerance is local to each geometry. Never fabricate points.
    coords=line.coords
    if preserve:
        original=shp.Polygon(line)
        if not original.is_valid:
            return []
    if len(coords)>budget:
        x,y,x1,y1=line.bounds
        lo,hi=0.,max(x1-x,y1-y)
        for _ in range(15):
            mid=(lo+hi)/2
            reduced=(original.simplify(mid, preserve_topology=True).exterior if preserve
                     else line.simplify(mid,preserve_topology=False))
            if len(reduced.coords)>budget:
                lo=mid
            else:
                hi=mid
                coords=reduced.coords
    out=[]
    for x,y in coords:
        point=[round(max(-180.,min(180.,x)),4),round(max(-90.,min(90.,y)),4)]
        if not out or point!=out[-1]:
            out.append(point)
    if line.is_closed and (len(out)<4 or not shp.Polygon(out).is_valid):
        # A narrow bay can intersect itself after ordinary line simplification.
        if not preserve:
            return simplify(line, budget, preserve=True)
        return []
    return out

def trace(lines,budget):
    # Retain separate strokes for each major island or disconnected section.
    ranked=sorted((l for l in lines if not l.is_empty and l.length>0),key=lambda l:-l.length)
    if not ranked:
        return []
    origin=ranked[0].centroid.x
    chosen=[l for l in ranked[:6] if l.length>=ranked[0].length*.09
            and abs(l.centroid.x-origin)<160]
    weights=[l.length**.65 for l in chosen]
    paths=[]
    for i,line in enumerate(chosen):
        allowance=5+int((budget-5*len(chosen))*weights[i]/sum(weights))
        points=simplify(line,allowance)
        if len(set(map(tuple,points)))<3:
            continue
        if any(abs(b[0]-a[0])>180 for a,b in pairwise(points)):
            continue
        paths.append(points)
    return paths

class Gazetteer:
    def __init__(self):
        self.items=[]
        self.shapes=set()
        self.countries=[]
        self.codes=[]
        self.a3={}
        self.tr_provinces=[]
        self.province_names=[]
        self.tr_idx=None
        self.coast_edges=set()

    def add(self,key,name,cc,cat,lines,*,city='',natural=True,budget=64,url=PHYSICAL):
        if not name or name.startswith('_'):
            return
        paths=trace(lines,budget)
        if not paths or sum(map(len,paths)) < (4 if cat=='coast' else 5):
            return
        # Identical geometry conveys no new matching information.
        signature=tuple(tuple(tuple(p) for p in path) for path in paths)
        if signature in self.shapes:
            return
        self.shapes.add(signature)
        self.items.append(dict(id='w'+str(key),name=name,country=cc,city=city,cat=cat,
                               paths=paths,source='NE',url=url,natural=natural))

    def country_at(self,point):
        found=self.idx.query(point,predicate='within')
        return self.codes[min(found)] if len(found) else ''

    def province_at(self,point):
        found=self.tr_idx.query(point,predicate='within')
        return self.province_names[min(found)] if len(found) else ''

    def geography(self):
        for _,raw in records('coastline'):
            for line in components(shape(raw.__geo_interface__)):
                for a,b in pairwise(line.coords):
                    self.coast_edges.add(self.edge(a,b))
        for row,raw in records('admin_0_countries'):
            cc=iso(row)
            name=label(row)
            g=shape(raw.__geo_interface__)
            if not g.is_valid:
                g=shp.make_valid(g)
            self.countries.append(g)
            self.codes.append(cc)
            if cc:
                self.a3[row['adm0_a3']]=cc
            if not cc or (row['iso_a2']=='-99' and row['adm0_a3'] not in ('NOR','FRA')):
                continue
            self.add('c'+cc,name,cc,'country',components(g),natural=False,budget=85,url=CULTURAL)
            self.add('k'+cc,name+' kıyısı',cc,'coast',self.coast(g),budget=72)
        self.idx=STRtree(self.countries)
        admin=list(records('admin_1_states_provinces'))
        labels=Counter((row['adm0_a3'],label(row)) for row,_ in admin)
        for row,raw in admin:
            cc=self.a3.get(row['adm0_a3'],'')
            name=label(row)
            # Several source translations share a regional name across distinct districts.
            if labels[(row['adm0_a3'],name)]>1 and row['name']:
                name=row['name']
            if cc=='TR':
                name=name.replace('â','a')
            if not cc or not name:
                continue
            g=shape(raw.__geo_interface__)
            key=str(row['ne_id'])
            if cc=='TR':
                self.tr_provinces.append(g)
                self.province_names.append(name)
                self.add('p'+key,name+' ili',cc,'city',components(g),city=name,natural=False,
                         budget=84,url=CULTURAL)
                self.add('s'+key,name+' kıyısı',cc,'coast',self.coast(g),city=name,budget=72)
            else:
                self.add('p'+key,name,cc,'city',components(g),natural=False,budget=54,url=CULTURAL)
        self.tr_idx=STRtree(self.tr_provinces)
        self.coast_edges.clear()

    @staticmethod
    def edge(a,b):
        a=(round(a[0]*1e5),round(a[1]*1e5))
        b=(round(b[0]*1e5),round(b[1]*1e5))
        return (a,b) if a<b else (b,a)

    def coast(self,g):
        for ring in components(g):
            runs=[]
            pts=[]
            for a,b in pairwise(ring.coords):
                if self.edge(a,b) in self.coast_edges:
                    if not pts:
                        pts=[a]
                    pts.append(b)
                elif pts:
                    runs.append(pts)
                    pts=[]
            if pts:
                runs.append(pts)
            if len(runs)>1 and runs[-1][-1]==runs[0][0]:
                runs[0]=runs.pop()[:-1]+runs[0]
            for run in runs:
                if len(run)>=3:
                    yield LineString(run)

    def physical(self):
        for layer in ('lakes','geography_regions_polys'):
            for seq,(row,raw) in enumerate(records(layer)):
                fc=row['featurecla']
                name=label(row)
                if not name or (fc in ('Dragons-be-here','Continent','Lake') and layer!='lakes'):
                    continue
                g=shape(raw.__geo_interface__)
                at=g.representative_point()
                cc=self.country_at(at)
                city=''
                if layer=='lakes':
                    cat='lake'
                    if cc=='TR':
                        # The Turkish label for Karakaya in NE names a nearby mountain.
                        if row.get('dam_name')=='Karakaya':
                            name='Karakaya Baraj Gölü'
                        elif 'Gölü' not in name:
                            name=name.removesuffix(' Barajı')+' Baraj Gölü' if fc=='Reservoir' else name+' Gölü'
                        city=self.province_at(at)
                else:
                    cat='island' if fc in ('Island','Island group') else 'terrain'
                    if fc=='Coast':
                        # Physical-label polygons are regions, not measured shorelines.
                        cat='terrain'
                    if cc=='TR' and fc=='Island':
                        city=self.province_at(at)
                self.add('g'+str(row['ne_id'])+'_'+str(seq),name,cc,cat,components(g),city=city,
                         natural=fc!='Reservoir',budget=76)
        rivers=defaultdict(list)
        for row,raw in records('rivers_lake_centerlines'):
            if not label(row):
                continue
            key=row['wikidataid'] or ('r'+str(row['rivernum']) if row['rivernum'] else str(row['ne_id']))
            rivers[key].append((row,shape(raw.__geo_interface__)))
        turkey=self.countries[self.codes.index('TR')]
        for key,group in rivers.items():
            if all(row['featurecla']=='Lake Centerline' for row,g in group):
                continue
            row=max(group,key=lambda item:item[1].length)[0]
            lines=[line for r,g in group for line in components(g)]
            merged=list(components(shp.line_merge(shp.MultiLineString(lines))))
            if not merged:
                continue
            main=max(merged,key=lambda line:line.length)
            cc=self.country_at(main.interpolate(.5,normalized=True))
            name=label(row)
            self.add('r'+key,name,cc,'river',merged,natural=row['featurecla']!='Canal',budget=74)
            if cc!='TR' and any(turkey.intersects(segment) for segment in merged):
                domestic=turkey.intersection(shp.MultiLineString(merged))
                if domestic.length>.15:
                    self.add('t'+key,name+' · Türkiye kesimi','TR','river',components(domestic),budget=74)

    def roads(self):
        by_route=defaultdict(list)
        for row,raw in records('roads'):
            ident=(row['label'] or row['name']).strip()
            if (not ident or '?' in ident or row['featurecla']!='Road' or row['type'].startswith('Ferry')
                or row['ignore'] or 'untitled' in ident.lower()):
                continue
            cc=self.a3.get(row['sov_a3'],'')
            geom=shape(raw.__geo_interface__)
            if not cc:
                cc=self.country_at(geom.interpolate(.5,normalized=True))
            if not cc:
                continue
            # Give numbered routes their actual label, never a guessed street name.
            if cc=='US' and row['level'] in ('Interstate','Federal') and ident.isdigit():
                ident=('I-' if row['level']=='Interstate' else 'US ')+ident
            elif ident.isdigit():
                ident=ident+' numaralı yol'
            by_route[(cc,ident)].extend(components(geom))
        for (cc,ident),lines in sorted(by_route.items()):
            merged=sorted(components(shp.line_merge(shp.MultiLineString(lines))),key=lambda l:-l.length)
            # State routes can share a number. Keep one continuous real section.
            if not merged or len(merged[0].coords)<6:
                continue
            key=sha256((cc+'|'+ident).encode()).hexdigest()[:12]
            self.add('h'+key,ident,cc,'road',[merged[0]],natural=False,budget=57,url=CULTURAL)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline',action='store_true',help='Read the existing ZIP cache only.')
    parser.add_argument('--land-only',action='store_true')
    args=parser.parse_args()
    CACHE.mkdir(parents=True,exist_ok=True)
    DIST.mkdir(exist_ok=True)
    if not args.offline:
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(fetch,['50m_admin_0_countries'] if args.land_only else LAYERS))
    basemap()
    if args.land_only:
        return
    db=Gazetteer()
    for step in (db.geography,db.physical,db.roads):
        step()
        print(step.__name__,len(db.items),Counter(x['cat'] for x in db.items),flush=True)
    duplicates=[k for k,v in Counter(x['id'] for x in db.items).items() if v>1]
    if duplicates:
        raise ValueError('Duplicate IDs: '+str(duplicates[:10]))
    print('TR',Counter(x['cat'] for x in db.items if x['country']=='TR'))
    save('world.json',db.items)

if __name__=='__main__':
    main()

