// Geometry matching for screen coordinates (x right, y down) and Web Mercator paths.
const PI = Math.PI, TAU = PI*2, RAD = PI/180, SAMPLE = 64, K = 6
const clamp = (x,a,b)=>Math.max(a,Math.min(b,x))
const finite = Number.isFinite
export const STRIDE = 64
export const indexLength = n=>(n+1)*STRIDE
const VERSION=2001, F=36
function merc(y) {
  return -Math.asinh(Math.tan(clamp(y,-85.05112878,85.05112878)*RAD))/RAD
}
function clean(paths,project=false) {
  const out=[]
  let anchor
  for(const path of paths||[]) {
    const p=[]
    for(const pt of path||[]) {
      let x=pt?.[0],y=pt?.[1]
      if(!finite(x)||!finite(y)) continue
      if(project) {
        anchor ??= x
        x-=360*Math.round((x-(p.at(-1)?.[0]??anchor))/360)
        y=merc(y)
      }
      if(x!==p.at(-1)?.[0]||y!==p.at(-1)?.[1])p.push([x,y])
    }
    if(p.length>1)out.push(p)
  }
  return out
}

// Integrate the centroid and inertia of the polyline analytically. A subdivision
// of one edge must not move the centroid, even if the input rate changes.
function shape(paths) {
  if(!paths.length)return
  let tx=0,ty=0,xx=0,xy=0,yy=0,total=0,edges=0
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  const [ox,oy]=paths[0][0],parts=[]
  for(const path of paths){
    const lengths=[0]
    for(let j=0;j<path.length;j++){
      const [u,v]=path[j]
      x0=Math.min(u,x0);x1=Math.max(u,x1);y0=Math.min(v,y0);y1=Math.max(v,y1)
      if(!j)continue
      const x=path[j-1][0]-ox,y=path[j-1][1]-oy
      const dx=u-ox-x,dy=v-oy-y,d=Math.hypot(dx,dy)
      if(!d)continue
      const mx=x+dx/2,my=y+dy/2
      tx+=d*mx; ty+=d*my
      xx+=d*(mx*mx+dx*dx/12);xy+=d*(mx*my+dx*dy/12);yy+=d*(my*my+dy*dy/12)
      lengths.push(lengths.at(-1)+d)
    }
    const size=lengths.at(-1)
    if(size>0){parts.push({path,lengths,size});total+=size;edges+=path.length-1}
  }
  if(!total)return
  tx/=total;ty/=total;xx=xx/total-tx*tx;xy=xy/total-tx*ty;yy=yy/total-ty*ty
  const scale=Math.sqrt(xx+yy)
  if(!finite(scale)||!(scale>1e-12))return
  const cx=tx+ox,cy=ty+oy,D=Math.hypot(x1-x0,y1-y0)/scale
  for(const p of parts) {
    p.path=p.path.map(([x,y])=>[(x-cx)/scale,(y-cy)/scale])
  }
  // Sort distinct strokes to make a reordering of islands immaterial.
  parts.sort((a,b)=>b.size-a.size||a.path[0][0]-b.path[0][0])
  const samples=new Float64Array(SAMPLE*2)
  let cursor=0,offset=0
  for(const part of parts){
    let j=1
    while(cursor<SAMPLE) {
      const pos=(cursor+.5)*total/SAMPLE-offset
      if(pos>part.size)break
      while(j+1<part.lengths.length&&part.lengths[j]<pos)j++
      const p=part.path[j-1],q=part.path[j]
      const f=(pos-part.lengths[j-1])/(part.lengths[j]-part.lengths[j-1])
      samples[cursor*2]=p[0]+(q[0]-p[0])*f
      samples[cursor*2+1]=p[1]+(q[1]-p[1])*f
      cursor++
    }
    offset+=part.size
  }
  const a=parts[0].path[0],b=parts[0].path.at(-1)
  const gap=Math.hypot(a[0]-b[0],a[1]-b[1])/D
  return {parts,total,edges,cx,cy,scale,D,samples,gap,
    covX:(xx-yy)/(xx+yy),covY:2*xy/(xx+yy)}
}

// Distribution quantiles + magnitudes of two radial channels of polar harmonics.
// Slots 36..59 retain complex phases, which allow efficient angular registration.
function describe(s) {
  const v=new Float64Array(STRIDE)
  const radial=new Float64Array(SAMPLE),pair=new Float64Array(SAMPLE*(SAMPLE-1)/2)
  let n=0
  for(let i=0;i<SAMPLE;i++){
    const x=s.samples[i*2],y=s.samples[i*2+1]
    const r=Math.sqrt(x*x+y*y)
    radial[i]=r
    for(let j=0;j<i;j++) {
      const dx=x-s.samples[j*2],dy=y-s.samples[j*2+1]
      pair[n++]=dx*dx+dy*dy
    }
    if(r<1e-7)continue
    const ux=x/r,uy=y/r,outer=clamp((r-.45)/1.1,0,1),near=Math.min(1,r*3)
    let a=ux,b=uy
    for(let k=0;k<K;k++){
      const f=F+2*k,t=a*ux-b*uy
      v[f]+=a*near*(1-outer)/SAMPLE;v[f+1]+=b*near*(1-outer)/SAMPLE
      v[f+12]+=a*outer/SAMPLE;v[f+13]+=b*outer/SAMPLE
      b=a*uy+b*ux;a=t
    }
  }
  radial.sort();pair.sort()
  for(let i=0;i<12;i++){
    const q=(i+.5)/12
    v[i]=radial[Math.floor(q*SAMPLE)]
    v[12+i]=Math.sqrt(pair[Math.floor(q*pair.length)])
    v[24+i]=Math.hypot(v[F+2*i],v[F+2*i+1])
  }
  v[60]=s.covX;v[61]=s.covY;v[62]=Math.log(s.total/s.scale);v[63]=1
  return v
}

function rng(seed) {
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
}
function distort(s,rand){
  const a=rand()*TAU,b=rand()*TAU,z=rand()*TAU,p=.02+rand()*.08
  const sx=1+p*(rand()-.5),sy=1+p*(rand()-.5)
  return shape(s.parts.map(part=>part.path.map(([x,y])=>[
    sx*x+p*Math.sin(y*2.7+a)+.4*p*Math.cos(x*3+z),
    sy*y+p*Math.cos(x*2.4+b)+.3*p*Math.sin(y*2+z)
  ])))
}

function train(index,rows) {
  // Fisher-style diagonal metric: variance between nearby unrelated shapes
  // versus variance to a distorted copy. Pool, bound and shrink noisy weights.
  const same=new Float64Array(F),other=new Float64Array(F)
  const rand=rng(927418),n=rows.length
  let count=0
  if(n>=32)for(let i=0;i<n;i+=Math.ceil(n/384)){
    if(i%5===4)continue // held-out retrieval queries
    const o=STRIDE*(1+i)
    if(!index[o+63])continue
    const a=shape(clean(rows[i].paths,true)),d=distort(a,rand)
    if(!d)continue
    const plus=describe(d)
    let best=Infinity,neg=-1
    for(let pass=0;pass<48;pass++){
      const j=Math.floor(rand()*n),t=(1+j)*STRIDE
      if(i===j||j%5===4||!index[t+63])continue
      let sum=0
      for(let k=0;k<F;k++)sum+=(index[o+k]-index[t+k])**2
      if(sum<best&&sum>1e-8){best=sum;neg=t}
    }
    if(neg<0)continue
    for(let k=0;k<F;k++){
      same[k]+=(index[o+k]-plus[k])**2
      other[k]+=(index[o+k]-index[neg+k])**2
    }
    count++
  }
  let sum=0
  for(let k=0;k<F;k++){
    const ratio=count>15?(other[k]+.0004*count)/(same[k]+.0004*count):1
    index[k]=Math.sqrt(ratio);sum+=index[k]
  }
  for(let k=0;k<F;k++)index[k]=clamp(.25+.75*index[k]*F/sum,.4,2.5)
  index[36]=count;index[37]=n;index[38]=VERSION
}

export function makeIndex(rows) {
  const index=new Float32Array(indexLength(rows.length))
  for(let i=0;i<rows.length;i++){
    const s=shape(clean(rows[i].paths,true))
    if(s)index.set(describe(s),(1+i)*STRIDE)
  }
  train(index,rows)
  return index
}

function shortlist(v,index,ids,rotate,mirror,limit){
  const result=[]
  for(const i of ids) {
    const o=STRIDE*(1+i)
    if(!Number.isInteger(i)||i<0||!index[o+63])continue
    let d=0
    for(let k=0;k<F;k++){
      const delta=v[k]-index[o+k]
      d+=delta*delta*index[k]*(k>=24?2:1)
    }
    if(!rotate){
      let d0=0,d1=0
      for(let k=0;k<12;k++){
        const f=F+k*2,x=index[o+f],y=index[o+f+1],sg=k%2?1:-1
        d0+=(v[f]-x)**2+(v[f+1]-y)**2
        d1+=(sg*v[f]-x)**2+(-sg*v[f+1]-y)**2
      }
      d+=mirror?Math.min(d0,d1):d0
    }
    result.push({i,o,d})
  }
  result.sort((a,b)=>a.d-b.d||a.i-b.i)
  return result.slice(0,Math.max(limit*8,224))
}
const BINS=36
const cosTable=Float64Array.from({length:K*BINS},(_,i)=>Math.cos((i%K+1)*Math.floor(i/K)*TAU/BINS))
const sinTable=Float64Array.from({length:K*BINS},(_,i)=>Math.sin((i%K+1)*Math.floor(i/K)*TAU/BINS))

function angles(v,index,o,m){
  const a=new Float64Array(K),b=new Float64Array(K),phase=new Float64Array(BINS)
  for(let i=0;i<2*K;i++){
    const k=i%K,f=F+2*i,sg=m&&!(k%2)?-1:1
    const x=v[f]*sg,y=v[f+1]*(m?-sg:sg)
    a[k]+=x*index[o+f]+y*index[o+f+1]
    b[k]+=x*index[o+f+1]-y*index[o+f]
  }
  for(let i=0;i<BINS;i++){
    for(let k=0;k<K;k++)phase[i]+=a[k]*cosTable[i*K+k]+b[k]*sinTable[i*K+k]
  }
  const peaks=[]
  for(let i=0;i<BINS;i++){
    const h=phase[i],l=phase[(i+BINS-1)%BINS],r=phase[(i+1)%BINS]
    if(h>=l&&h>=r)peaks.push([h,(i+.5*(l-r)/(l-2*h+r||1))*TAU/BINS])
  }
  peaks.sort((a,b)=>b[0]-a[0])
  const theta=.5*(Math.atan2(index[o+61],index[o+60])-Math.atan2(m?-v[61]:v[61],v[60]))
  return [theta,theta+PI,...peaks.slice(0,4).map(p=>p[1]),0]
}

// Coarse unordered symmetric cloud comparison, independent of drawing direction.
function coarse(src,dst,theta,m,buf){
  const a=Math.cos(theta),b=Math.sin(theta),mx=m?-1:1
  buf.fill(Infinity)
  let sum=0
  for(let j=0;j<SAMPLE*2;j+=2) {
    const x=a*src[j]*mx-b*src[j+1],y=b*src[j]*mx+a*src[j+1]
    let best=Infinity
    for(let k=0;k<SAMPLE*2;k+=2){
      const dx=x-dst[k],dy=y-dst[k+1],v=dx*dx+dy*dy
      if(v<best)best=v
      if(v<buf[k/2])buf[k/2]=v
    }
    sum+=Math.sqrt(best)
  }
  for(let j=0;j<buf.length;j++)sum+=Math.sqrt(buf[j])
  return sum/(SAMPLE*2)
}

function segments(s){
  if(s.lines)return s.lines
  const out=[]
  function edge(p,q){
    const x=q[0]-p[0],y=q[1]-p[1],n=x*x+y*y
    if(n>0)out.push(p[0],p[1],x,y,1/n)
  }
  // Preserve the original corners on normal outlines. Only densest outlines
  // are decimated, with endpoints retained and no connector between islands.
  let count=0
  for(const {path,size,lengths} of s.parts){
    if(count++>=64)break
    const budget=Math.max(2,Math.ceil(size/s.total*220))
    if(path.length<=budget+1||s.edges<260) {
      for(let i=1;i<path.length;i++)edge(path[i-1],path[i])
    } else {
      let p=path[0],k=1
      for(let i=1;i<=budget;i++){
        const pos=size*i/budget
        while(k+1<lengths.length&&lengths[k]<pos)k++
        const t=(pos-lengths[k-1])/(lengths[k]-lengths[k-1])
        const q=[path[k-1][0]*(1-t)+path[k][0]*t,path[k-1][1]*(1-t)+path[k][1]*t]
        edge(p,q);p=q
      }
    }
  }
  return s.lines=new Float64Array(out)
}

function closest(lines,x,y,res) {
  let best=Infinity
  for(let i=0;i<lines.length;i+=5) {
    const dx=x-lines[i],dy=y-lines[i+1],u=lines[i+2],v=lines[i+3]
    const p=dx*u+dy*v,t=p<=0?0:Math.min(1,p*lines[i+4])
    const a=dx-u*t,b=dy-v*t,d=a*a+b*b
    if(d<best){best=d;res[0]=x-a;res[1]=y-b}
  }
  return best
}

function refine(q,c,state,rotate){
  const qSeg=segments(q),cSeg=segments(c)
  const mx=state.mirror?-1:1,out=new Float64Array(2)
  let a=Math.cos(state.theta),b=Math.sin(state.theta),tx=0,ty=0
  const err=new Float64Array(SAMPLE*2)
  for(let pass=0;pass<=5;pass++){
    const mag=a*a+b*b
    let w=0,sx=0,sy=0,dx=0,dy=0,ss=0,dot=0,cross=0,mean=0
    for(let i=0;i<SAMPLE*2;i++){
      let x,y,u,v,d
      if(i<SAMPLE){
        x=q.samples[2*i]*mx;y=q.samples[2*i+1]
        d=closest(cSeg,a*x-b*y+tx,b*x+a*y+ty,out)
        u=out[0];v=out[1]
      }else{
        const k=(i-SAMPLE)*2
        u=c.samples[k];v=c.samples[k+1]
        const fx=u-tx,fy=v-ty
        d=mag*closest(qSeg,mx*(a*fx+b*fy)/mag,(a*fy-b*fx)/mag,out)
        x=out[0]*mx;y=out[1]
      }
      const z=Math.sqrt(d),weight=1/(.15+z)
      err[i]=z;mean+=z
      w+=weight;sx+=weight*x;sy+=weight*y;dx+=weight*u;dy+=weight*v
      ss+=weight*(x*x+y*y);dot+=weight*(x*u+y*v);cross+=weight*(x*v-y*u)
    }
    if(pass===5||mean<1e-5){
      err.sort()
      const factor=100/c.D
      return {a,b,tx,ty,mirror:state.mirror,
        chamfer:mean/err.length*factor,h95:err[Math.floor(.95*err.length)]*factor,
        hausdorff:err.at(-1)*factor}
    }
    const den=ss-(sx*sx+sy*sy)/w
    if(den<1e-10)continue
    const ca=(dot-(sx*dx+sy*dy)/w)/den
    const cb=rotate?(cross-(sx*dy-sy*dx)/w)/den:0
    const size=Math.hypot(ca,cb)
    if(size<.01||!rotate&&ca<0)continue
    const scale=clamp(size,.72,1.35)/size
    a=ca*scale;b=cb*scale
    tx=(dx-a*sx+b*sy)/w;ty=(dy-b*sx-a*sy)/w
  }
}

// Discrete Fréchet on resampled single strokes. Reverse direction is free,
// and closed contours can start at any vertex. Never connect distinct parts.
function ordered(q,c,t){
  if(q.parts.length!==1||c.parts.length!==1)return null
  const loop=q.gap<.12&&c.gap<.12
  const dist=new Float64Array(SAMPLE*SAMPLE)
  const mx=t.mirror?-1:1
  let start=0
  for(let i=0;i<SAMPLE;i++){
    const x=q.samples[2*i]*mx,y=q.samples[2*i+1]
    const u=t.a*x-t.b*y+t.tx,v=t.a*y+t.b*x+t.ty
    for(let j=0;j<SAMPLE;j++){
      const dx=u-c.samples[2*j],dy=v-c.samples[2*j+1]
      dist[i*SAMPLE+j]=dx*dx+dy*dy
      if(loop&&i===0&&dist[j]<dist[start])start=j
    }
  }
  const dp=new Float64Array(SAMPLE)
  let best=Infinity
  for(const direction of [1,-1]){
    const from=loop?start:direction>0?0:SAMPLE-1
    dp.fill(Infinity)
    for(let i=0;i<SAMPLE;i++){
      let prev=i===0?0:Infinity,left=Infinity
      for(let j=0;j<SAMPLE;j++){
        const above=dp[j]
        const d=dist[i*SAMPLE+(from+direction*j+SAMPLE)%SAMPLE]
        left=dp[j]=Math.max(d,Math.min(above,left,prev))
        prev=above
      }
    }
    best=Math.min(best,dp.at(-1))
  }
  return Math.sqrt(best)*100/c.D
}

function alignedPaths(paths,q,c,t) {
  return paths.map(path=>path.map(([px,py])=>{
    const x=(px-q.cx)/q.scale*(t.mirror?-1:1),y=(py-q.cy)/q.scale
    const lon=c.cx+c.scale*(t.a*x-t.b*y+t.tx)
    const lat=Math.atan(Math.sinh(-RAD*(c.cy+c.scale*(t.b*x+t.a*y+t.ty))))/RAD
    return [lon,lat]
  }))
}

const one=x=>Math.round(x*10)/10
const two=x=>Math.round(x*100)/100
export function search(strokes,rows,index,options={}){
  if(index instanceof ArrayBuffer)index=new Float32Array(index)
  if(!index||index.length!==indexLength(rows.length)||index[37]!==rows.length||index[38]!==VERSION)
    throw new RangeError("Şekil dizini ile veri kümesi uyuşmuyor.")
  const {rotate=true,mirror=false}=options
  const limit=clamp(Math.floor(options.limit??20),0,20)
  const paths=clean(strokes),q=shape(paths)
  if(!q||!limit)return []
  const query=describe(q)
  const ids=options.ids==null?rows.keys():new Set(options.ids)
  const pool=shortlist(query,index,ids,rotate,mirror,limit)
  const buf=new Float64Array(SAMPLE)
  for(const row of pool){
    const c=row.c=shape(clean(rows[row.i].paths,true))
    const poses=[]
    for(const m of mirror?[false,true]:[false]){
      const axes=rotate?angles(query,index,row.o,m):[0]
      for(const theta of axes){
        const e=coarse(q.samples,c.samples,theta,m,buf)
        poses.push({theta,mirror:m,e})
      }
    }
    poses.sort((a,b)=>a.e-b.e)
    row.pose=poses[0]
    row.approx=row.pose.e+.04*Math.sqrt(row.d)
    row.retry=poses.find(p=>p.e<row.pose.e+.017&&
      (p.mirror!==row.pose.mirror||Math.cos(p.theta-row.pose.theta)<.85))
  }
  pool.sort((a,b)=>a.approx-b.approx)
  const out=[]
  for(const r of pool.slice(0,Math.max(48,limit*3))){
    const c=r.c
    let t=refine(q,c,r.pose,rotate)
    if(r.retry&&t.chamfer>.04) {
      const other=refine(q,c,r.retry,rotate)
      if(other.chamfer<t.chamfer)t=other
    }
    const order=ordered(q,c,t)
    // A noisy perimeter is a weak signal. Suppress cyclic-start sampling
    // jitter and avoid over-penalizing a single detached island.
    const traversal=order==null?0:Math.max(0,order-1.1-t.chamfer)
    const loss=.84*t.chamfer+.13*t.h95+.03*Math.min(t.hausdorff,2*t.h95+1)
      +.045*Math.min(18,traversal)+Math.min(.6,Math.abs(query[62]-index[r.o+62]))*.45
    const score=100*Math.exp(-loss/13.5)
    out.push({i:r.i,score:one(score),error:two(t.chamfer),chamfer:two(t.chamfer),
      hausdorff:two(t.hausdorff),h95:two(t.h95),order:order==null?null:two(order),
      mirror:t.mirror,angle:rotate?one(Math.atan2(t.b,t.a)/RAD):0,
      aligned:alignedPaths(paths,q,c,t),loss})
  }
  out.sort((a,b)=>a.loss-b.loss||a.i-b.i)
  return out.slice(0,limit)
}

