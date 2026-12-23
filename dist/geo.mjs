export const rad=Math.PI/180
export const clamp=(v,a,b)=>Math.min(b,Math.max(v,a))
export const wrap=x=>((x+180)%360+360)%360-180
export const merc=y=>-Math.asinh(Math.tan(clamp(y,-85.05112878,85.05112878)*rad))/rad
export const lat=y=>Math.atan(Math.sinh(-y*rad))/rad
export function distance([x,y],[X,Y]){
 const h=Math.sin(rad*(Y-y)/2)**2+Math.cos(rad*y)*Math.cos(rad*Y)*Math.sin(rad*(X-x)/2)**2
 return 12742.0176*Math.asin(Math.min(1,Math.sqrt(h)))
}
export function metadata(f){
 const ref=f.paths[0][0][0]
 let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity,length=0,center=null,near=Infinity
 for(const p of f.paths){
  for(let i=0;i<p.length;i++){
   let [u,v]=p[i],x=ref+wrap(u-ref),y=merc(v)
   a=Math.min(a,x);c=Math.max(c,x);b=Math.min(b,y);d=Math.max(d,y)
   if(i)length+=distance(p[i-1],p[i])
  }
 }
 const mid=[wrap((a+c)/2),lat((b+d)/2)]
 // Target a real vertex of a linear feature, not a random point inside its bounding box.
 if(['path','road','motorway','junction','river','coast'].includes(f.cat)){
  for(const p of f.paths)for(const v of p){
   const dist=distance(v,mid)
   if(dist<near){near=dist;center=v}
  }
 }
 else {
  // Intersect the horizontal centreline of each ring with the actual outline.
  // Concave areas can have a bounding box centre in water or another province.
  let widest=0,chosen
  for(const p of f.paths){
   if(p.length<4||p[0][0]!==p.at(-1)[0]||p[0][1]!==p.at(-1)[1])continue
   const Y=p.map(v=>v[1]),y0=(Math.max(...Y)+Math.min(...Y))/2
   for(const y of [mid[1],y0]){
    let cross=[]
    for(let i=1;i<p.length;i++){
     const [x1,y1]=p[i-1],[x2,y2]=p[i]
     if((y1>y)!==(y2>y))cross.push(wrap(x1-mid[0])+wrap(x2-x1)*(y-y1)/(y2-y1))
    }
    cross.sort((a,b)=>a-b)
    for(let i=1;i<cross.length;i+=2){
     const l=cross[i-1],right=cross[i]
     if(y===mid[1]&&l<=0&&right>=0)chosen=mid
     if(right-l>widest){center=[wrap(mid[0]+(l+right)/2),y];widest=right-l}
    }
   }
  }
  center=chosen||center||mid
 }
 return {center,mid,length,bbox:[a,b,c,d],span:distance([a,lat(b)],[c,lat(d)])}
}
const coord=v=>[v[1],v[0]].map(c=>c.toFixed(6)).join(',')
export function maps(f,mode){
 const pin=coord(f.center),base='https://www.google.com/maps/'
 const link=(route,params)=>base+route+'/?'+new URLSearchParams({api:'1',...params})
 const q={destination:pin}
 if(mode){
  const p=f.paths[0],k=p.length-1
  q.travelmode=mode
  q.origin=coord(p[0]);q.destination=coord(p[k])
  const stops=[...new Set([1,2,3].map(i=>Math.round(i*k/4)))].filter(i=>i>0&&i<k).map(i=>coord(p[i]))
  if(stops.length)q.waypoints=stops.join('|')
 }
 const z=clamp(Math.round(Math.log2(44000*Math.cos(f.center[1]*rad)/Math.max(.05,f.span||1))),1,20)
 return {sat:base+'@?'+new URLSearchParams({api:'1',map_action:'map',center:pin,zoom:z,basemap:'satellite'}),search:link('search',{query:pin}),directions:link('dir',q),pin}
}
export const defaults=()=>({scope:'all',country:'',city:'',min:0,max:0,cat:'',type:'',rotate:true,mirror:false,high:false,mode:'all',travel:'walking',radius:100,bounds:null})
export function filterRows(rows,f,pos){
 const ids=[]
 for(let i=0;i<rows.length;i++){
  const x=rows[i]
  if(f.scope==='TR'&&x.country!=='TR'||f.scope==='country'&&f.country&&x.country!==f.country||f.city&&x.city!==f.city)continue
  if(f.scope==='box'&&f.bounds){
   const [west,north,east,south]=f.bounds,dx=wrap(x.center[0]-(west+east)/2)
   if(Math.abs(dx)>(east-west)/2||x.center[1]>north||x.center[1]<south)continue
  }
  if(f.scope==='near'&&(!pos||distance(x.center,pos)>f.radius))continue
  if(f.mode==='route'&&!x.modes?.includes(f.travel))continue
  if(f.type==='natural'&&!x.natural||f.type==='built'&&(x.natural||['country','city'].includes(x.cat)))continue
  if(f.cat==='sat'?!x.sat:f.cat&&x.cat!==f.cat)continue
  if(x.length<f.min||f.max&&x.length>f.max)continue
  ids.push(i)
 }
 return ids
}
export function projected(f){return f.paths.map(p=>p.map(([x,y])=>[wrap(x-f.mid[0]),merc(y)-merc(f.mid[1])]))}

