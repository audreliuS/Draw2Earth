import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {metadata,filterRows,distance,maps,defaults,lat,merc,projected} from '../dist/geo.mjs'
import {contours,examples,fit} from '../dist/draw.mjs'
import {search,makeIndex} from '../dist/engine.mjs'
const rows=['world','turkey','extra'].flatMap(k=>JSON.parse(read(new URL('../dist/'+k+'.json',import.meta.url),'utf8')))
for(const r of rows)Object.assign(r,metadata(r))
const filter=(opts,pos)=>filterRows(rows,{...defaults(),...opts},pos).map(i=>rows[i])
test('WGS84, drawn filters and official Maps URL forms across all indexed features',()=>{
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length)
 for(let r of rows){
  assert.ok(r.center.every(Number.isFinite)&&r.length>0&&r.center[1]<=90&&r.center[1]>=-90&&r.center[0]<=180&&r.center[0]>=-180,r.id)
  assert.ok(new URL(r.url).protocol==='https:',r.id)
  let {search,directions,pin,sat}=maps(r)
  assert.equal(new URL(search).searchParams.get('query'),pin)
  assert.equal(new URL(directions).searchParams.get('destination'),pin)
  assert.equal(new URL(sat).searchParams.get('basemap'),'satellite')
  assert.equal(new URL(sat).searchParams.get('center'),pin)
  for(let url of [search,directions,sat]){let u=new URL(url);assert.equal(u.origin,'https://www.google.com');assert.equal(u.searchParams.get('api'),'1')}
  for(const mode of r.modes||[]){
    let p=new URL(maps(r,mode).directions).searchParams
    assert.equal(p.get('travelmode'),mode)
    assert.ok(p.has('origin')&&p.has('destination'))
    assert.ok((p.get('waypoints')?.split('|').length||0)<=3)
  }
 }
})
test('map centres, box, distance and date line',()=>{
 for(let y of [-80,-52,0,40,82])assert.ok(Math.abs(lat(merc(y))-y)<1e-8)
 assert.ok(Math.abs(distance([0,0],[1,0])-111.195)<.005)
 assert.ok(metadata({paths:[[[179,20],[-179,20]]]}).span<230)
 const r=rows.find(r=>r.name==='Galešnjak')
 assert.ok(filter({scope:'box',bounds:[15.36,44,15.4,43.9]}).includes(r))
 assert.ok(filter({scope:'near',radius:2},r.center).includes(r))
 assert.equal(filter({scope:'near'}).length,0)
})
test('city, category, satellite, activity and length filters',()=>{
 const roads=filter({scope:'TR',city:'İstanbul',cat:'road',mode:'route',travel:'walking',min:.01,max:20})
 assert.ok(roads.length>0&&roads.every(x=>x.country==='TR'&&x.modes.includes('walking')&&x.city==='İstanbul'&&x.length>=.01&&x.length<=20))
 assert.equal(filter({cat:'sat'}).length,13)
 assert.ok(filter({cat:'sat'}).every(x=>x.iou>=.63&&x.sat))
 assert.equal(filter({min:1e6}).length,0)
 assert.ok(filter({type:'natural'}).every(r=>r.natural))
 assert.ok(filter({type:'built'}).every(r=>!r.natural))
})
test('registered shape can be traced and scored alone, including route geometry',()=>{
 const row=filter({mode:'route',travel:'walking'})[0]
 const r=search(fit(projected(row)),[row],makeIndex([row]),{})
 assert.equal(r[0].score,100)
 assert.ok(r[0].aligned.flat(2).every(Number.isFinite))
 assert.equal(search([], [row],makeIndex([row]),{}).length,0)
})
test('trace multiple disconnected silhouettes from an image and reject flat masks',()=>{
 const n=60,image=new Uint8ClampedArray(n*n*4).fill(255)
 assert.deepEqual(contours(image,n),[])
 for(let y=12;y<=40;y++)for(let x of [10,11,12,13,14,15,16,36,37,38,39,40,41,42])image.fill(0,(y*n+x)*4,(y*n+x)*4+3)
 const result=contours(image,n)
 assert.equal(result.length,2)
 assert.ok(result[0][0][0]<result[1][0][0])
 for(let path of result)assert.deepEqual(path.at(-1),path[0])
})
test('seeded arbitrary freehand queries return finite ranked matches, no fabricated feature',()=>{
 const pool=rows.filter((_,i)=>i%44===0),index=makeIndex(pool)
 let seed=69
 const u=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 for(let j=0;j<10;j++){
  const sketch=[Array.from({length:30},(_,i)=>[i*6,90*u()])]
  const answers=search(sketch,pool,index,{mirror:j%2===0,rotate:j%3===0})
  assert.equal(answers.length,20)
  assert.ok(answers.every((v,i)=>pool[v.i]&&v.score>=0&&v.score<=100&&(!i||v.score<=answers[i-1].score)))
 }
})
test('concave areas and coastlines send a representative map pin',()=>{
 const outline=[[0,0],[4,0],[4,1],[1,1],[1,3],[4,3],[4,4],[0,4],[0,0]]
 const {center}=metadata({cat:'park',paths:[outline]})
 assert.ok(center[0]>0&&center[0]<1&&center[1]>1&&center[1]<3)
 const line=metadata({cat:'coast',paths:[outline]})
 assert.ok(outline.includes(line.center))
})

