"""Curate spatially diverse transport and landmark contours from the OSM cache."""
import json,sqlite3,sys,math,hashlib,heapq,itertools,collections,re
import shapely as sh
from turkey_extract import BASE,CACHE

# Upper bounds, split between Istanbul and other provinces in the national build.
QUOTA={'road':900,'path':460,'motorway':350,'junction':560,'river':470,
       'lake':380,'park':620,'building':740,'city':270,'terrain':240,'coast':245,'island':215}
CITIES={'İstanbul','Ankara','İzmir','Bursa','Antalya','Eskişehir','Kocaeli','Konya',
        'Diyarbakır','Gaziantep','Trabzon','Balıkesir','Samsun','Ankara','Kayseri',
        'Muğla','Adana','Mersin','Çanakkale','Hatay','Van','Erzurum','Aydın'}
FEATURED=('Ayasofya','Kız Kulesi','Galata Kulesi','Rumeli Hisarı','Anıtkabir','Topkapı Sarayı',
          'Dolmabahçe Sarayı','Yerebatan Sarnıcı','Aspendos','Süleymaniye Camii','Sultan Ahmet Camii',
          'Emirgan Korusu','Gülhane Parkı','İstiklal Caddesi','Bağdat Caddesi','Atatürk Bulvarı',
          'Boğaziçi Köprüsü','15 Temmuz Şehitler Köprüsü','Fatih Sultan Mehmet Köprüsü',
          'Yavuz Sultan Selim Köprüsü','Osmangazi Köprüsü','1915 Çanakkale Köprüsü','Van Gölü',
          'Salda Gölü','Tuz Gölü','Eğirdir Gölü','Beyşehir Gölü','Uzungöl','Gökçeada','Bozcaada',
          'Heybeliada','Büyükada','Kınalıada','Kızılırmak','Yeşilırmak','Sakarya Nehri','Gediz Nehri',
          'Dicle Nehri','Fırat Nehri','Büyük Menderes','Likya Yolu','Kordon','Kemeraltı','Çırağan Caddesi',
          'Kuzey Marmara Otoyolu','Avrupa Otoyolu','Anadolu Otoyolu','Yıldız Parkı','Gezi Parkı',
          'Ankara Kalesi','Taksim Meydanı','Konak Meydanı','Sazova','Simena','Aspendos')
DEPRIORITIZE=re.compile(r'(?i)cezaevi|ceza infaz|askeri|jandarma|karakol|mühimmat|askerî|kışla|lojman|apartmanı|rezidans|konutları|villa|blok [a-z]$|[a-z] blok$|^blok|^ada [0-9]|[0-9]+\. sokak|^\d+\. cadde|^\d+ sk|^park$|^parkı$|^sokak$|^isimsiz|^bilinmiyor|^golet$')
NATURAL={'island','coast','lake','river','terrain'}
LINEAR={'road','path','motorway','junction','river'}
AREA={'city','terrain','island','lake','building','park'}
URL='https://www.openstreetmap.org/'
def db(region):
    return sqlite3.connect('file:'+str(CACHE/(region+'.sqlite'))+'?mode=ro',uri=True)

def simplify(g,limit=80):
    # Operate on the original vertices. Do not create an artificial closing segment.
    maxdim=max(g.bounds[2]-g.bounds[0],g.bounds[3]-g.bounds[1])
    if not maxdim:return []
    low,high=0,maxdim*0.45
    h=sh.simplify(g,maxdim/850,preserve_topology=False)
    if sh.get_num_coordinates(h)>limit:
        for _ in range(15):
            mid=(low+high)/2
            h=sh.simplify(g,mid,preserve_topology=False)
            if sh.get_num_coordinates(h)>limit:low=mid
            else:high=mid
        h=sh.simplify(g,high,preserve_topology=False)
    pts=[]
    for x,y in h.coords:
        p=[round(x,6),round(y,6)]
        if not pts or pts[-1]!=p:pts.append(p)
    return pts if 3<=len(pts)<=limit and len(set(map(tuple,pts)))>=3 else []

def record(id,name,cat,city,country,pts,modes='',manmade=False):
    prefix='relation/' if id.startswith('r') else 'way/'
    r={'id':'t'+id+'-'+cat,'name':name,'city':city,'country':country,
       'cat':cat,'paths':[pts],'source':'OSM','url':URL+prefix+id[1:],
       'natural':cat in NATURAL and not manmade}
    if modes:r['modes']=modes.split(',')
    return r

def outside():
    for region,id,cat,name,city,country in [
       ('croatia','w8838220','island','Galešnjak','Pašman','HR'),
       ('groningen','w320882492','building','Vesting Bourtange · yıldız tabya','Bourtange','NL'),
       ('groningen','w222272320','building','Vesting Bourtange · dış sınır','Bourtange','NL')]:
        if not (CACHE/(region+'.sqlite')).exists():continue
        geoms=[sh.from_wkb(blob) for blob, in db(region).execute('SELECT geom FROM features WHERE osm_id=?',(id,))]
        g=next(g for g in geoms if g.geom_type=='LineString')
        if id=='w320882492':
            # Actual outer face of the double-backed earthwork between the two entrance tips.
            # Keep the real gate opening. The inner face would trace the star a second time.
            coords=list(g.coords)[:-1]
            x0,y0=7.1919,53.0067
            def near(x,y):return min(range(len(coords)),key=lambda i:((coords[i][0]-x0)*67000-x)**2+((coords[i][1]-y0)*111000-y)**2)
            a,b=sorted([near(38,-81),near(34,-83)])
            runs=[coords[a:b+1],coords[b:]+coords[:a+1]]
            g=sh.LineString(max(runs,key=lambda line:sum(math.hypot((x-x0)*67000,(y-y0)*111000) for x,y in line)/len(line)))
            assert g.length>.009 and g.length<.019, 'Inspect Bourtange after source change'
        yield record(id,name,cat,city,country,simplify(g))

def locations(con,partial):
    if partial:return lambda p:'İstanbul'
    polys=[];names=[]
    for name,blob in con.execute("SELECT name,geom FROM features WHERE cat='city' AND kind LIKE 'TR-%'"):
        polys.append(sh.from_wkb(blob));names.append(name)
    print('provinces',len(names),flush=True)
    assert len(names)>=65
    idx=sh.STRtree(polys)
    def locate(point):
        ix=idx.query(point,predicate='intersects')
        if len(ix):return names[ix[0]]
        return ''
    return locate

def groups(con,cat):
    sql='SELECT name,modes,osm_id,kind,geom FROM features WHERE cat=? ORDER BY name,modes,osm_id'
    source=con.execute(sql,(cat,))
    for (name,modes),group in itertools.groupby(source,key=lambda r:r[:2]):
        if DEPRIORITIZE.search(name) or len(name)>86:continue
        if cat not in LINEAR:
            for _,_,id,kind,blob in group:
                if cat=='city' and not (kind.startswith('TR-') or kind=='6'):continue
                if cat=='building' and len(blob)<160 and name not in FEATURED:continue
                g=sh.from_wkb(blob)
                if cat in AREA:g=max(g.geoms,key=lambda p:p.area).exterior
                if cat=='coast' and g.is_ring and name:continue
                yield name,modes,id,kind,g
            continue
        rows=list(group)
        if len(rows)==1:
            _,_,id,kind,blob=rows[0]
            if len(blob)<89:continue
            yield name,modes,id,kind,sh.from_wkb(blob)
        else:
            # Keep original direction and join only at equal end/start coordinates.
            # Unequal modal access stays in different groups. Never bridge a spatial gap.
            order={}
            segments=[]
            for _,_,id,kind,blob in rows:
                g=sh.from_wkb(blob)
                order[g.coords[0]]=id,kind
                segments.append(g)
            merged=sh.line_merge(sh.multilinestrings(segments),directed=True)
            for g in sh.get_parts(merged):
                id,kind=order[g.coords[0]]
                yield name,modes,id,kind,g

def shortlist(con,cat,partial):
    pools=collections.defaultdict(list)
    count=0
    for name,modes,id,kind,g in groups(con,cat):
        if sh.get_num_coordinates(g)<4:continue
        l,b,r,t=g.bounds
        x,y=(l+r)/2,(b+t)/2
        if not partial and not (25.6<x<45 and 35.75<y<42.2):continue
        extent=max((r-l)*.77,t-b)
        featured=name in FEATURED or (cat=='city' and kind.startswith('TR-'))
        if extent<(.00026 if cat=='building' else .00055) and not featured:continue
        # Prefer curves at several scales and reject almost straight / tiny geometry.
        sm=sh.simplify(g,extent/120,preserve_topology=False)
        corners=sh.get_num_coordinates(sm)
        if corners<4 and not featured:continue
        if cat=='building' and corners<7 and not featured:continue
        score=math.log1p(min(75,corners))*1.8+math.log1p(extent*3000)*.55
        score+=2.3 if cat=='road' and kind in ('primary','secondary','trunk') else 0
        score+=1.4 if cat=='river' and kind=='river' else 0
        score+=2 if cat=='path' and ('bicycling' in modes or 'Parkur' in name) else 0
        score+=2.4 if cat=='building' and re.search(r'Stad|Müze|Camii|Kale|Kule|Sarayı|Opera|Anıt|Hisar|Kilise',name) else 0
        if featured:score+=100
        if cat in ('motorway','junction','road','path') and not name:continue
        count+=1
        size=.035 if cat in ('road','junction','park','path','building') else .12
        key=math.floor(x/size),math.floor(y/size)
        bucket=pools[key]
        cap=(60 if partial else 15) if 28.45<x<29.56 and 40.76<y<41.37 else 6
        item=(score,count,name,modes,id,kind,g)
        if len(bucket)<cap:heapq.heappush(bucket,item)
        elif score>bucket[0][0]:heapq.heapreplace(bucket,item)
    return sorted(itertools.chain.from_iterable(pools.values()),reverse=True)

def main(partial=False):
    con=db('istanbul' if partial else 'turkey')
    locate=locations(con,partial)
    records=list(outside())
    seen=set()
    for cat,target in QUOTA.items():
        candidates=shortlist(con,cat,partial)
        focus=[]
        others=[]
        rest=[]
        limits=collections.Counter()
        names=collections.Counter()
        for score,_,name,modes,id,kind,g in candidates:
            if (id,cat) in seen:continue
            middle=g.interpolate(.5,normalized=True)
            anchor=sh.Polygon(g).representative_point() if cat in AREA else middle
            city=locate(anchor) if cat!='city' or kind=='6' else name
            if not city:continue
            if cat=='city' and kind=='6':name=name+' ilçesi'
            if cat=='coast' and not name:
                name=city+' kıyısı'
            limit={'motorway':12,'junction':3,'coast':12,'river':2}.get(cat,1)
            nk=city,name.casefold()
            if names[nk]>=limit:continue
            pts=simplify(g)
            if not pts or (len(pts)<5 and not score>90):continue
            if cat in ('coast','junction','motorway') and (cat=='coast' or names[nk]>0):
                # Segment locator, not an invented place name.
                name+=' · '+f'{middle.y:.3f}°N {middle.x:.3f}°E'
            names[nk]+=1
            seen.add((id,cat))
            if cat=='city' and kind.startswith('TR-'):
                name+=' ili'
            row=record(id,name,cat,city,'TR',pts,modes,kind in ('reservoir','canal','pond') or 'Baraj' in name or 'Gölet' in name)
            if city=='İstanbul':focus.append(row)
            else:
                limits[city]+=1
                (others if score>90 or limits[city]<=max(6,target//(19 if city in CITIES else 36)) else rest).append(row)
            if partial and len(focus)>=target:break
            if not partial and len(focus)>target*.4 and len(others)>target:break
        if partial:
            chosen=focus[:target]
        else:
            n=min(len(focus),max(int(target*.25),target-len(others)))
            chosen=focus[:n]+(others+rest)[:target-n]
        print(cat,len(chosen),len(candidates),flush=True)
        records.extend(chosen)
    assert len(set(r['id'] for r in records))==len(records)
    for r in records:
        assert 3<=len(r['paths'][0])<=80 and r['name'] and r['id'].startswith('t')
        if 'modes' in r:assert set(r['modes'])<={'walking','bicycling','driving'}
    result=json.dumps(records,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
    print(len(result),len(records),collections.Counter(r['city'] for r in records).most_common(16))
    assert 1000<=len(records)<=6000 and len(result)<10000000
    (BASE/'dist'/'turkey.json').write_bytes(result)

if __name__=='__main__':main('--istanbul' in sys.argv)

