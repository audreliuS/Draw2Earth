import {rad,wrap,clamp,lat,merc} from './geo.mjs'
const $=s=>document.querySelector(s)
function stars(){
 let c=document.createElement('canvas');c.width=1950;c.height=1060
 let ctx=c.getContext('2d')
 for(let i=0;i<1380;i++){
  ctx.fillStyle='rgba(158,205,255,'+(.14+Math.random()*.59)+')'
  ctx.beginPath();ctx.arc(Math.random()*1950,Math.random()*1060,Math.random()**4*1.1+.35,0,7);ctx.fill()
 }
 $('#sky').append(c)
}
const image=async url=>{let a=new Image();a.src=url;await a.decode();return a}
// Keep the full image for the satellite view but sample a smaller globe on phones.
function pixels(a,w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h
 const g=c.getContext('2d')
 try{
  g.drawImage(a,0,0,w,h)
  return g.getImageData(0,0,w,h).data
 }finally{c.width=c.height=1}
}
export function atlas({onPick,lang,icon}){
 const canvas=$('#atlas'),g=canvas.getContext('2d'),labels=$('#labels'),tiles=$('#tiles'),stage=$('#stage')
 let width,height,ratio,day,texWidth,texHeight,land,nightPixels,dayPixels,globeCache,cacheKey='',mapCache=new Map()
 let lon=31,latitude=31,z=3,scale=1,layer='globe',compare='overlay',alpha=.88,selection=null,marks=[],timer,frame,loc=null
 const en=(a,b)=>lang()==='tr'?a:b
 const refresh=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=null;render()})}
 stars()
 window.addEventListener('offline',refresh)
 window.addEventListener('online',()=>{
  for(const [id,node] of mapCache)if(node.dataset.fail){node.remove();mapCache.delete(id)}
  refresh()
 })
 Promise.all([image('night.jpg'),image('day.jpg')]).then(([n,d])=>{
  day=d
  texWidth=Math.min(n.width,matchMedia('(pointer:coarse)').matches||innerWidth<=900?2048:4096)
  texHeight=Math.round(texWidth*n.height/n.width)
  nightPixels=pixels(n,texWidth,texHeight);dayPixels=pixels(d,texWidth,texHeight)
  refresh()
 }).catch(()=>{refresh()})
 fetch('land.json').then(r=>r.json()).then(r=>{land=r.features;refresh()}).catch(()=>{})
 let pointers=new Map(),drag=null
 function globeRadius(){return Math.min(width*.425,(height-106)*.455)*scale}
 function globe(){
  const r=globeRadius(),cx=width*.49,cy=(height-52)*.493
  const R=r*1.34,bg=g.createRadialGradient(cx,cy,Math.max(.01,r*.97),cx,cy,R)
  bg.addColorStop(0,'#00bbffb0');bg.addColorStop(.11,'#0078fa47');bg.addColorStop(.42,'#156bfc15');bg.addColorStop(1,'#1e4aa100')
  g.fillStyle=bg;g.fillRect(0,0,width,height)
  const n=Math.max(100,Math.round(Math.min(1470,2*r*(pointers.size?.5:ratio)))),key=[n,lon,latitude,!!day].join(',')
  const s=Math.sin(latitude*rad),c=Math.cos(latitude*rad)
  if(key!==cacheKey){
   globeCache??=document.createElement('canvas');if(globeCache.width!==n||globeCache.height!==n)globeCache.width=globeCache.height=n
   const ctx=globeCache.getContext('2d'),frame=ctx.createImageData(n,n),out=frame.data,N=nightPixels,D=dayPixels
   for(let j=0;j<n;j++){
    const b=1-(2*j+1)/n
    for(let i=0;i<n;i++){
     const a=(2*i+1)/n-1,h=1-a*a-b*b
     if(h<0)continue
     const f=Math.sqrt(h),idx=(j*n+i)*4
     let red=8,green=32,blue=66
     if(N&&D){
      const x=Math.atan2(a,f*c-b*s)/rad+lon,y=Math.asin(clamp(b*c+f*s,-1,1))/rad
      let k=4*(Math.floor((x+540)/360*texWidth)%texWidth+clamp(Math.floor((90-y)/180*texHeight),0,texHeight-1)*texWidth)
      const light=clamp(.29-a*.64+b*.67,0,1),city=Math.max(0,N[k]-15)*.6
      const v=(D[k]*.45+D[k+1]*.55)*(.15+light*.59)
      const water=clamp((D[k+2]-D[k])/48,0,1)
      red=2+v*.60+city+N[k]*.22
      green=10+v*.88+N[k+1]*.45+city*.62+water*6
      blue=17+v*.92+N[k+2]*.6+water*(22+D[k+2]*.22)+city*.18+light*12
     }
     let rim=(1-f)**3.9*(.8+.4*b-.3*a)
     out[idx]=red+65*rim;out[idx+1]=green+168*rim;out[idx+2]=blue+235*rim;out[idx+3]=255
    }
   }
   ctx.putImageData(frame,0,0);cacheKey=key
  }
  g.drawImage(globeCache,cx-r,cy-r,2*r,2*r)
  g.beginPath();g.arc(cx,cy,r,0,Math.PI*2);g.strokeStyle='#7bdeff9c';g.lineWidth=1.5;g.stroke()
  function project([x,y]){
   x=(x-lon)*rad;y*=rad
   const q=Math.cos(y)*Math.cos(x),k=Math.sin(y)
   if(q*c+k*s<.11)return null
   return [cx+r*Math.cos(y)*Math.sin(x),cy-r*(k*c-q*s)]
  }
  if(!pointers.size){
   g.lineWidth=.65;g.strokeStyle='#bce5ff20'
   for(let i=-180;i<=180;i+=15){
    for(const vertical of [true,false]){
     if(!vertical&&Math.abs(i)>75)continue
     let start=false;g.beginPath()
     for(let k=vertical?-90:-180;k<=(vertical?90:180);k+=2){
      let p=project(vertical?[i,k]:[k,i])
      if(!p)start=false;else {if(start)g.lineTo(...p);else g.moveTo(...p);start=true}
     }
     g.stroke()
    }
   }
  }
  labels.replaceChildren()
  let busy=[]
  for(const m of marks){
   if(busy.length>=(width<480?3:5))break
   const p=project(m.center);if(!p)continue
   const [x,y]=p
   if(pointers.size||x<9||x>width-9||y<16||y>height-99)continue
   let dir=x<cx?-1:1,ty=y+(m.dy||0),l=dir<0?x-143:x+29
   if(l<2||l>width-126){dir=-dir;l=dir<0?x-143:x+29}
   if(l<0||l>width-110||l>width-180&&ty>height-240||ty<22||ty>height-99||busy.some(([a,b])=>Math.abs(a-l)<140&&Math.abs(b-ty)<60))continue
   busy.push([l,ty])
   g.beginPath();g.moveTo(x,y);g.lineTo(x+dir*19,ty);g.lineTo(x+dir*35,ty)
   g.strokeStyle='#88ffef9c';g.lineWidth=1;g.stroke()
   g.fillStyle='#1dfff84d';g.beginPath();g.arc(x,y,10,0,7);g.fill()
   g.fillStyle='#72fff5';g.shadowBlur=10;g.shadowColor='#16ffed';g.beginPath();g.arc(x,y,4,0,7);g.fill();g.shadowBlur=0
   const btn=document.createElement('button');btn.className='tag';btn.innerHTML=icon('map-pin')
   btn.append(document.createTextNode(m.name))
   btn.title=en('Bu şekli dene','Try this outline');btn.style.top=ty+'px';btn.style.left=x+dir*29+'px';btn.style.transform='translate('+(dir<0?'-100%':'0')+',-50%)'
   btn.onclick=()=>onPick(m);labels.append(btn)
  }
 }
 function dims(){return [width,height,256*2**z/360]}
 function bounds(){const [w,h,k]=dims();return [lon-w/(2*k),lat(merc(latitude)-h/(2*k)),lon+w/(2*k),lat(merc(latitude)+h/(2*k))]}
 function backdrop(){
  const [w,h,k]=dims(),Y=merc(latitude)
  let pt=([x,y])=>[w/2+wrap(x-lon)*k,h/2+(merc(y)-Y)*k]
  function credit(t){if($('#credit').innerHTML!==t)$('#credit').innerHTML=t}
  const nasa='three-globe · Blue Marble',osm='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>'
  const basemap=layer==='sat'&&day
  if(basemap){
   tiles.hidden=true;g.fillStyle='#071931';g.fillRect(0,0,w,h)
   const rows=Math.ceil(h/2)
   for(let j=0;j<rows;j++){
    let y=Y+(j*2-h/2)/k
    if(Math.abs(y)>180)continue
    let a=(90-lat(y))/180*day.height,b=(90-lat(y+2/k))/180*day.height
    for(let repeat=-1;repeat<=1;repeat++){
     g.drawImage(day,0,a,day.width,Math.max(.2,b-a),w/2+(-180-lon+repeat*360)*k,j*2,360*k,2.1)
    }
   }
   credit(nasa+' · '+en('yaklaşık 10 km/px','about 10 km/px')+(selection?.row.source==='OSM'?' · '+osm:''))
  }else{
   tiles.hidden=false
   const level=clamp(Math.round(z+.15),1,18),count=2**level,size=360*k/count
   const x=(lon+180)*k-w/2,y=(Y+180)*k-h/2
   let need=new Set()
   if(navigator.onLine!==false)for(let i=Math.floor(x/size);i<(x+w)/size;i++)for(let j=Math.max(0,Math.floor(y/size));j<Math.min(count,(y+h)/size);j++){
    const key=[level,i,j].join('/')
    need.add(key)
    let node=mapCache.get(key)
    if(!node){
     node=new Image();node.alt='';node.decoding='async'
     node.onerror=()=>{node.dataset.fail='1';node.hidden=true;refresh()}
     node.onload=refresh
     node.src='https://tile.openstreetmap.org/'+level+'/'+((i%count+count)%count)+'/'+j+'.png'
     mapCache.set(key,node);tiles.append(node)
    }
    node.style.cssText='left:'+(i*size-x)+'px;top:'+(j*size-y)+'px;width:'+(size+.6)+'px;height:'+(size+.6)+'px'
   }
   for(let [id,node] of mapCache)if(!need.has(id)){node.remove();mapCache.delete(id)}
   const loaded=Array.from(mapCache.values()).some(n=>n.complete&&n.naturalWidth>0)
   if(!loaded&&land){
    g.fillStyle='#152c44';g.strokeStyle='#2b546e';g.lineWidth=.8
    for(const f of land){
     let ps=f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[f.geometry.coordinates]
     for(const poly of ps){
      g.beginPath()
      for(const line of poly){let prev;for(const q of line){
       const p=pt(q);if(prev&&Math.abs(p[0]-prev)<180*k)g.lineTo(...p);else g.moveTo(...p);prev=p
      }}
      g.fill('evenodd');g.stroke()
     }
    }
   }
   if(loaded){g.fillStyle='rgba(6,20,49,.32)';g.fillRect(0,0,w,h)}
   credit((loaded?'':'Natural Earth · ')+osm)
  }
  if(loc){
   g.fillStyle='#238aff';g.strokeStyle='white';g.lineWidth=2;g.beginPath();g.arc(...pt(loc),6,0,7);g.fill();g.stroke()
  }
  if(!selection)return
  const {row,match}=selection,real=row.paths.map(q=>q.map(pt)),sketch=match?.aligned.map(q=>q.map(pt))||[]
  const draw=(list,col,thick,dash=[],opacity=1)=>{
   g.save();g.lineJoin=g.lineCap='round';g.globalAlpha=opacity
   for(const p of list){
    g.beginPath();let prev
    for(const q of p){if(prev&&Math.abs(prev[0]-q[0])<180*k)g.lineTo(...q);else g.moveTo(...q);prev=q}
    g.lineWidth=thick+2.6;g.strokeStyle='rgba(3,15,34,.78)';g.setLineDash(dash);g.stroke()
    g.lineWidth=thick;g.strokeStyle=col;g.stroke()
   }g.restore()
  }
  draw(real,'#35f9d3',4.2)
  if(compare==='overlay')draw(sketch,'#ffd05b',2.8,[9,5],alpha)
  if(compare==='diff'){
   const unit=k*Math.hypot(row.bbox[2]-row.bbox[0],row.bbox[3]-row.bbox[1])
   for(const q of sketch)for(let t=1;t<q.length;t++){
    const [x,y]=q[t-1],[u,v]=q[t],count=clamp(Math.ceil(Math.hypot(x-u,y-v)/6),1,75)
    for(let m=0;m<count;m++){
     const a=x+(u-x)*m/count,b=y+(v-y)*m/count
     let d=Infinity
     for(const p of real)for(let j=1;j<p.length;j++){
      const [l,h]=p[j-1],dx=p[j][0]-l,dy=p[j][1]-h,ratio=clamp(((a-l)*dx+(b-h)*dy)/(dx*dx+dy*dy||1),0,1)
      d=Math.min(d,Math.hypot(a-l-dx*ratio,b-h-dy*ratio))
     }
     g.beginPath();g.moveTo(a,b);g.lineTo(a+(u-x)/count,b+(v-y)/count);g.strokeStyle=d>unit*.045?'#ff5967':d>unit*.015?'#ffb64e':'#b8ff5e';g.lineWidth=4;g.globalAlpha=alpha;g.stroke();g.globalAlpha=1
    }
   }
  }
  if(compare==='side'){
   g.fillStyle='#061127f7';g.fillRect(0,0,width/2,height)
   g.save();g.beginPath();g.rect(0,0,width/2,height);g.clip();g.translate(-width/2,0)
   draw(sketch,'#ffd05b',3,[],alpha);g.restore()
  }
 }
 function render(){
  width=canvas.clientWidth;height=canvas.clientHeight
  if(!width||!height)return
  ratio=Math.min(devicePixelRatio||1,2)
  if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){
   canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
  }
  g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,width,height)
  const globeMode=layer==='globe'
  tiles.hidden=globeMode
  $('#hint').hidden=labels.hidden=!globeMode
  $('#pos').textContent=Math.abs(latitude).toFixed(3)+'° '+(latitude<0?'S':'N')+'　 '+Math.abs(lon).toFixed(3)+'° '+(lon<0?'W':'E')
  for(let el of document.querySelectorAll('[data-layer]'))el.classList.toggle('on',el.dataset.layer===layer)
  if(globeMode){$('#credit').textContent='three-globe · Earth';globe()}
  else backdrop()
 }
 function resize(){if(selection)frameFit();else refresh()}
 new ResizeObserver(resize).observe(canvas)
 function frameFit(){
  if(!selection)return refresh()
  let {mid,bbox:[a,b,c,d]}=selection.row
  lon=mid[0];latitude=clamp(mid[1],-84.9,84.9)
  let w=canvas.clientWidth,h=canvas.clientHeight
  const k=Math.min(Math.max(85,(compare==='side'?.37:.73)*w)/(c-a||.00001),Math.max(84,(h-155)*.836)/(d-b||.00001))
  z=clamp(Math.log2(k*360/256),1,20)
  if(compare==='side')lon=wrap(lon-w*.25*360/256/2**z)
  if(layer==='globe')scale=1
  refresh()
 }
 function setLayer(key){
  if(key==='globe'&&selection)return
  layer=key;stage.classList.toggle('flat',key!=='globe')
  if(key==='globe'){scale=1}
  refresh()
 }
 function zoom(delta){
  if(layer==='globe'){
   scale=clamp(scale*2**(delta*.42),.62,3)
   if(scale>2.25){z=3.7;setLayer('sat')}
  }else z=clamp(z+delta,1,20)
  refresh()
 }
 function getDrag(){
  const p=Array.from(pointers.values())
  const [a,b]=p
  if(!a)return null
  return {x:b?(a[0]+b[0])/2:a[0],y:b?(a[1]+b[1])/2:a[1],dist:b?Math.hypot(b[0]-a[0],b[1]-a[1]):0}
 }
 canvas.onpointerdown=e=>{
  if(e.button!==0)return
  pointers.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture(e.pointerId);drag=getDrag()
 }
 canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId)||!drag)return
  pointers.set(e.pointerId,[e.clientX,e.clientY]);let cur=getDrag(),dx=cur.x-drag.x,dy=cur.y-drag.y
  if(layer==='globe'){
   lon=wrap(lon-dx/globeRadius()/rad);latitude=clamp(latitude+dy/globeRadius()/rad,-85,85)
  }else{
   const k=dims()[2];lon=wrap(lon-dx/k);latitude=clamp(lat(merc(latitude)-dy/k),-85,85)
  }
  if(drag.dist>2&&cur.dist>2)zoom(Math.log2(cur.dist/drag.dist))
  drag=cur;refresh()
 }
 canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{pointers.delete(e.pointerId);drag=getDrag();refresh()}
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(-clamp(e.deltaY*.003,-1,1))},{passive:false})
 $('#plus').onclick=()=>zoom(.85);$('#minus').onclick=()=>zoom(-.85)
 function home(){lon=31;latitude=31;scale=1;z=3;refresh()}
 $('#recenter').onclick=()=>selection?frameFit():home()
 $('#layers').onclick=e=>{let a=e.target.closest('button');if(a)setLayer(a.dataset.layer)}
 return {
  refresh,bounds,setLayer,
  set marks(m){marks=m;refresh()},
  get layer(){return layer},get active(){return selection},
  select(row,match){selection={row,match};compare='overlay';alpha=.88;setLayer('map');frameFit()},
  deselect(){selection=null;setLayer('globe');home()},
  compare(m,v){if(compare!==m){compare=m;frameFit()}alpha=+v;refresh()},
  locate(p){loc=p;lon=p[0];latitude=p[1];z=11;setLayer('map')},
  set location(p){loc=p;refresh()}
 }
}
