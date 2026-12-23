import {search, indexLength} from './engine.mjs'
import {metadata,filterRows,distance} from './geo.mjs'
let rows,index
async function load(name){
 const r=await fetch(name)
 if(!r.ok)throw Error(name+' · '+r.status)
 return name.endsWith('bin')?r.arrayBuffer():r.json()
}
async function init(){
 const [world,tr,sat,buf]=await Promise.all(['world.json','turkey.json','extra.json','index.bin'].map(load))
 index=new Float32Array(buf);rows=world.concat(tr,sat)
 if(index.length!==indexLength(rows.length))throw Error('index')
 const cities={},counts={},marks=[],cats={},ids={},samples=['Galešnjak','Van Gölü','Victoria','Baykal','Madagaskar','Büyük Britanya','İzlanda','Superior','Fas','Beyşehir Gölü','İrlanda','Mısır','Tazmanya','Japonya','Grönland','Nova Scotia','Hawaii','Avustralya','Arjantin','Teksas']
 for(let [i,r] of rows.entries()){
  Object.assign(r,metadata(r))
  ids[r.id]=i
  cats[r.cat]=(cats[r.cat]||0)+1
  if(r.country){
   counts[r.country]=(counts[r.country]||0)+1
   if(!cities[r.country])cities[r.country]=new Set()
   if(r.city)cities[r.country].add(r.city)
  }
  if(samples.includes(r.name)&&!marks.some(x=>x.name===r.name)&&['lake','country','island'].includes(r.cat))marks.push({id:r.id,name:r.name,center:r.center,dy:r.name==='Galešnjak'?-45:r.name==='Van Gölü'?28:-20})
 }
 marks.sort((a,b)=>samples.indexOf(a.name)-samples.indexOf(b.name))
 postMessage({type:'ready',cities:Object.fromEntries(Object.entries(cities).map(([k,v])=>[k,Array.from(v)])),cats,counts,marks,n:rows.length,osm:tr.length,world:world.length,sat:sat.length})
 self.onmessage=e=>{
  const {type,seq,paths,filters,pos,keys}=e.data
  if(type==='get'){
   const entries=keys.filter(id=>Object.hasOwn(ids,id)).map(id=>rows[ids[id]])
   return postMessage({type,seq,entries})
  }
  try{
   const time=performance.now(),keep=filterRows(rows,filters,pos)
   const threshold=filters.mode==='exact'?98:filters.high?90:0
   const results=search(paths,rows,index,{ids:keep,rotate:filters.rotate,mirror:filters.mirror,limit:filters.scope==='near'?45:20})
      .filter(x=>x.score>=threshold)
   if(filters.scope==='near'&&pos){
    // Keep the strongest similarity band first, order its members by distance.
    results.sort((a,b)=>Math.floor(b.score/5)-Math.floor(a.score/5)||distance(rows[a.i].center,pos)-distance(rows[b.i].center,pos))
   }
   postMessage({type:'results',seq,duration:Math.round(performance.now()-time),count:keep.length,threshold,items:results.slice(0,20).map(m=>({match:m,row:rows[m.i]}))})
  }catch(e){postMessage({type:'error',seq,error:String(e)})}
 }
}
init().catch(e=>postMessage({type:'failed',error:String(e)}))
