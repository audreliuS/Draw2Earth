"""Learn and index reproducible, coarse lake silhouettes in Blue Marble."""
import json, shapefile
import numpy as np
from PIL import Image,ImageDraw
from pathlib import Path
from shapely.geometry import shape,box
from shapely.ops import unary_union
from scipy import ndimage as nd
from sklearn.ensemble import RandomForestClassifier
D=Path('dist')
img=np.array(Image.open(D/'day.jpg').convert('RGB'))
h,w=img.shape[:2]
land=json.loads((D/'land.json').read_text())
regions=[(x['properties']['iso'],shape(x['geometry']).buffer(0)) for x in land['features']]
lakefile=shapefile.Reader('../earth-cache/world/ne_10m_lakes.zip')
samples=[]
for row in lakefile.iterShapeRecords():
 name=row.record.name_tr or row.record.name
 if not name:continue
 p=shape(row.shape.__geo_interface__)
 if p.geom_type=='MultiPolygon':p=max(p.geoms,key=lambda g:g.area)
 if not p.is_valid or p.area<.4 or p.bounds[2]-p.bounds[0]>40:continue
 ring=np.array(p.exterior.coords)
 pix=np.array([(ring[:,0]+180)*w/360,(90-ring[:,1])*h/180]).T
 x,y=np.floor(pix.min(axis=0)-6).astype(int)
 X,Y=np.ceil(pix.max(axis=0)+6).astype(int)
 if x<0 or y<0 or X>w or Y>h:continue
 mask=Image.new('1',(X-x,Y-y)); ImageDraw.Draw(mask).polygon([tuple(v) for v in pix-[x,y]],fill=1)
 samples.append((name,img[y:Y,x:X],np.array(mask),p,x,y,row.record.wikidataid))
def train(items):
 X=[];Y=[]
 for _,frame,mask,*_ in items:
  for lb,area in [(1,nd.binary_erosion(mask)),(0,~nd.binary_dilation(mask,iterations=2))]:
   idx=np.where(area.reshape(-1))[0]
   vals=frame.reshape(-1,3)[rng.choice(idx,min(len(idx),90),replace=False)]
   X.extend(vals);Y.extend([lb]*len(vals))
 return RandomForestClassifier(n_estimators=36,max_depth=10,random_state=19,class_weight='balanced').fit(X,Y)
rng=np.random.default_rng(412)
out=[];scores=[]
for fold in range(4):
 model=train([v for i,v in enumerate(samples) if i%4!=fold])
 for i,(name,frame,mask,p,x,y,wiki) in enumerate(samples):
  if i%4!=fold:continue
  probs=model.predict_proba(frame.reshape(-1,3))[:,1].reshape(mask.shape)
  regions0,count=nd.label(nd.binary_closing(probs>.58))
  if not count:continue
  overlaps=np.bincount(regions0[mask],minlength=count+1)
  region=regions0==(np.argmax(overlaps[1:])+1)
  j=(region&mask).sum()/(region|mask).sum()
  scores.append(j)
  if j<.63 or region.sum()<90:continue
  rects=[]
  for iy,line in enumerate(region):
   for l,r in np.flatnonzero(np.diff(np.r_[False,line,False])).reshape(-1,2):
    rects.append(box(l,iy,r,iy+1))
  poly=unary_union(rects)
  if poly.geom_type=='MultiPolygon':poly=max(poly.geoms,key=lambda v:v.area)
  pol=poly.simplify(max(1.,poly.length/175))
  lonlat=[[round(360*(float(a)+x)/w-180,5),round(90-180*(float(b)+y)/h,5)] for a,b in pol.exterior.coords]
  iso=next((cc for cc,geom in regions if geom.contains(p.representative_point()) and len(cc)==2),'')
  out.append(dict(id='s'+str(i),name=name,country=iso,city='',cat='lake',natural=True,paths=[lonlat],sat=True,iou=round(float(j),3),source='Blue Marble · NE',url='https://github.com/vasturiano/three-globe/blob/master/example/img/earth-blue-marble.jpg'))
print('held out',len(samples),'nonempty predictions',len(scores),'accepted',len(out),'TR',[a['name'] for a in out if a['country']=='TR'])
assert len(out)>3
(D/'extra.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
(D/'satellite-metrics.json').write_text(json.dumps(dict(heldout=len(samples),accepted=len(out),nonempty=len(scores),median_iou=round(float(np.median(scores)),4),threshold=.63,minimum_pixels=90)))
