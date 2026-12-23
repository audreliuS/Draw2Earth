// Canvas drawing data stay in memory. The logical viewport is always 600 by 340.
const W=600,H=340, tau=Math.PI*2
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const sample=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n))
export function fit(strokes,w=470,h=264){
 const a=strokes.flat()
 if(!a.length)return []
 let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity
 for(const [u,v] of a){x=Math.min(x,u);y=Math.min(y,v);X=Math.max(X,u);Y=Math.max(Y,v)}
 const f=Math.min(w/(X-x||1),h/(Y-y||1))
 return strokes.map(p=>p.map(([u,v])=>[W/2+(u-(x+X)/2)*f,H/2+(v-(y+Y)/2)*f]))
}
export const examples={
 heart:()=>fit([sample(120,i=>{let t=i*tau;return [16*Math.sin(t)**3,-13*Math.cos(t)+5*Math.cos(2*t)+2*Math.cos(3*t)+Math.cos(4*t)]})],240,217),
 star:()=>fit([sample(10,t=>{let r=Math.round(t*10)%2?.5:1;return [r*Math.sin(t*tau),-r*Math.cos(t*tau)]})],248,215),
 wave:()=>fit([sample(80,t=>[t*5,Math.sin(t*tau-.5)])],360,193),
 loop:()=>fit([sample(120,i=>[Math.cos(tau*i),.53*Math.sin(2*tau*i)])],367,204)
}
function smooth(path){
 if(path.length<4)return path
 return path.map(([x,y],i)=>i===0||i===path.length-1?[x,y]:[(path[i-1][0]+x*2+path[i+1][0])/4,(path[i-1][1]+y*2+path[i+1][1])/4])
}
function shape(tool,a,b){
 const [x,y]=a,[u,v]=b
 if(tool==='minus')return [a,b]
 if(tool==='square')return [a,[u,y],b,[x,v],a]
 if(tool==='triangle')return [[(x+u)/2,y],[u,v],[x,v],[(x+u)/2,y]]
 if(tool==='circle')return sample(78,t=>[(x+u+(u-x)*Math.cos(t*tau))/2,(y+v+(v-y)*Math.sin(t*tau))/2])
 if(tool==='spline')return sample(40,t=>[x+(u-x)*t,y+(v-y)*4*t*(1-t)])
 return [a,b]
}
export function sketch(canvas,change){
 const ctx=canvas.getContext('2d'),undo=[],redo=[]
 let strokes=[],tool='pencil',thick=5,auto=true,example='',pending,active,old,tip
 const point=e=>{let r=canvas.getBoundingClientRect();return [(e.clientX-r.left)/r.width*W,(e.clientY-r.top)/r.height*H]}
 const state=()=>({strokes,example})
 function notify(){render();change({empty:!strokes.length,example,undo:!!undo.length,redo:!!redo.length})}
 function set(s){strokes=s.strokes;example=s.example;notify()}
 function commit(paths,ex='',oldState=state()){
   undo.push(oldState);if(undo.length>55)undo.shift()
   redo.length=0;set({strokes:paths,example:ex})
 }
 function render(){
  let ratio=Math.min(2.25,devicePixelRatio||1),width=Math.round(canvas.clientWidth*ratio),height=Math.round(canvas.clientHeight*ratio)
  if(!width||!height)return
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  ctx.resetTransform();ctx.clearRect(0,0,width,height);ctx.setTransform(width/W,0,0,height/H,0,0)
  ctx.lineJoin=ctx.lineCap='round';ctx.lineWidth=thick
  const line=ctx.createLinearGradient(160,100,440,225)
  line.addColorStop(0,'#4aa4ff');line.addColorStop(.47,'#46dbff');line.addColorStop(1,'#2df4d1')
  ctx.shadowColor='#24ccff88';ctx.shadowBlur=11*ratio;ctx.strokeStyle=line
  for(const path of pending?[...strokes,pending]:strokes){
   if(path.length<2)continue
   ctx.beginPath();path.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke()
  }
  ctx.shadowBlur=0
  if(tool==='eraser'&&tip){ctx.lineWidth=1.5;ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(...tip,15,0,tau);ctx.stroke()}
 }
 new ResizeObserver(render).observe(canvas)
 function erase(a){
  let out=[]
  for(let p of strokes){
   let q=[]
   for(let j=1;j<p.length;j++){
    let prev=p[j-1],b=p[j],n=Math.ceil(dist(prev,b)/6)||1
    for(let k=j===1?0:1;k<=n;k++){
     let pt=prev.map((v,i)=>v+(b[i]-v)*k/n)
     if(dist(pt,a)>15)q.push(pt)
     else {if(q.length>1)out.push(q);q=[]}
    }
   }
   if(q.length>1)out.push(q)
  }
  strokes=out
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||active!=null)return
  active=e.pointerId;canvas.setPointerCapture(active);old=state()
  let a=point(e);example=''
  if(tool==='eraser'){erase(a);tip=a}
  else {if(old.example)strokes=[];pending=[a]}
  render()
 })
 canvas.addEventListener('pointermove',e=>{
  let p=point(e)
  if(tool==='eraser'){tip=p;if(e.pointerId===active)erase(p);render();return}
  if(active!==e.pointerId||!pending)return
  if(tool==='pencil'){
    for(let v of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]){
     let q=point(v);if(dist(q,pending.at(-1))>1.5)pending.push(q)
    }
  }else pending=shape(tool,pending[0],p)
  render()
 })
 function finish(e){
  if(active!==e.pointerId)return
  active=null;tip=null
  const p=pending;pending=null
  if(e.type==='pointercancel')return set(old)
  if(tool==='eraser')return commit(strokes,'',old)
  if(!p||p.length<2||!p.some(v=>dist(v,p[0])>3))return set(old)
  let q=auto&&tool==='pencil'?smooth(smooth(p)):p
  if(auto&&q.length>10&&dist(q[0],q.at(-1))<13)q[q.length-1]=q[0]
  commit([...strokes,q],'',old)
 }
 for(let ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,finish)
 canvas.addEventListener('pointerleave',()=>{tip=null;render()})
 return {
  get paths(){return strokes},
  get example(){return example},
  choose(t){tool=t;tip=null;canvas.style.cursor=t==='eraser'?'cell':'crosshair';render()},
  width(v){thick=Number(v);render()},correct(v){auto=v},
  load(p,ex=''){commit(p,ex)}, clear(){if(strokes.length)commit([])},
  undo(){if(undo.length){redo.push(state());set(undo.pop())}},
  redo(){if(redo.length){undo.push(state());set(redo.pop())}},
  transform(a=0,s=1){
   if(!strokes.length)return
   let q=strokes.map(p=>p.map(([x,y])=>[300+s*((x-300)*Math.cos(a)-(y-170)*Math.sin(a)),170+s*((x-300)*Math.sin(a)+(y-170)*Math.cos(a))]))
   if(q.flat().some(([x,y])=>x<4||y<4||x>596||y>336)){
    if(!a)return false
    q=fit(q,562,302)
   }
   commit(q,example);return true
  }
 }
}
// Trace the foreground of high-contrast line art. Photo mode uses the largest
// silhouettes by colour distance to the image border. No network calls.
export function contours(data,n,threshold=86){
 let mask=new Uint8Array(n*n),edge=[[],[],[]]
 const rgba=i=>{let a=data[i*4+3]/255;return [0,1,2].map(k=>255*(1-a)+data[4*i+k]*a)}
 for(let i=0;i<n;i++){
  for(let v of [i,(n-1)*n+i,i*n,i*n+n-1])rgba(v).forEach((x,j)=>edge[j].push(x))
 }
 let bg=edge.map(q=>q.sort((a,b)=>a-b)[n*2])
 for(let i=0;i<n*n;i++){
  let [r,g,b]=rgba(i);mask[i]=Math.hypot(r-bg[0],g-bg[1],b-bg[2])>threshold?1:0
 }
 const nodes=new Map(),add=(a,b)=>{if(!nodes.has(a))nodes.set(a,[]);nodes.get(a).push(b)}
 for(let i=0;i<n*n;i++)if(mask[i]){
  let x=i%n,y=Math.floor(i/n),z=i+y,m=n+1
  if(!mask[i-n])add(z,z+1)
  if(x===n-1||!mask[i+1])add(z+1,z+1+m)
  if(!mask[i+n])add(z+1+m,z+m)
  if(!x||!mask[i-1])add(z+m,z)
 }
 let loops=[]
 while(nodes.size){
  let start=nodes.keys().next().value,j=start,p=[],area=0
  do{
   const ns=nodes.get(j);if(!ns)break
   const x=j%(n+1),y=Math.floor(j/(n+1))
   p.push([x,y]);j=ns.pop();if(!ns.length)nodes.delete(y*(n+1)+x)
   area+=x*Math.floor(j/(n+1))-y*(j%(n+1))
  }while(j!==start)
  if(area>50&&p.length>22&&area<1.95*n*n){
   p.push(p[0]);let q=smooth(smooth(p)).filter((_,i)=>i%Math.ceil(p.length/190)===0)
   q.push(q[0]);loops.push({p:q,area})
  }
 }
 loops.sort((a,b)=>b.area-a.area)
 return fit(loops.slice(0,10).filter(x=>x.area>loops[0].area*.035).map(x=>x.p))
}
export async function importShape(file){
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12e6)throw Error('file')
 const im=await createImageBitmap(file)
 const c=document.createElement('canvas'),n=360;c.width=c.height=n
 const g=c.getContext('2d',{willReadFrequently:true})
 const w=im.width,h=im.height,f=n/Math.max(w,h)
 // Use a representative background when making non-square images square.
 g.drawImage(im,0,0,1,1,0,0,n,n)
 g.drawImage(im,(n-w*f)/2,(n-h*f)/2,w*f,h*f);im.close()
 let d=g.getImageData(0,0,n,n).data
 const lines=contours(d,n)
 if(!lines.length)throw Error('contour')
 return lines
}
