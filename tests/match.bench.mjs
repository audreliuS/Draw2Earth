// node tests/match.bench.mjs [number-of-queries-per-level] [--synthetic]
import {makeIndex,search,indexLength} from '../dist/engine.mjs'
import {readFile} from 'node:fs/promises'
import {strict as assert} from 'node:assert'
const synthetic=process.argv.includes('--synthetic')
const count=Number(process.argv[2])||40
let seed=824722
const rnd=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
const range=n=>Array.from({length:n},(_,i)=>i)
const quant=(arr,p)=>arr.slice().sort((a,b)=>a-b)[Math.floor(p*(arr.length-1))]
function fake(i){
  const closed=rnd()<.5,n=13+Math.floor(rnd()*30)
  let path=[]
  for(let j=0;j<n;j++) {
    const angle=j/n*2*Math.PI,c=.8+rnd()*.35
    path.push([31+(closed?Math.sin(angle)*c:j/n),34+(closed?Math.cos(angle)*c:.3*Math.sin(angle*i%4)+.05*rnd())])
  }
  if(closed)path.push(path[0])
  return {id:i,paths:[path]}
}
function pixels(paths) {
  let ref=paths[0][0][0]
  const p=paths.map(path=>path.map(([x,y])=>[x-360*Math.round((x-ref)/360),
    -Math.asinh(Math.tan(Math.min(85.05112878,Math.max(-85.05112878,y))*Math.PI/180))*180/Math.PI]))
  const all=p.flat(),xs=all.map(a=>a[0]),ys=all.map(a=>a[1])
  const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys)
  const f=300/(Math.hypot(r-l,b-t)||1)
  return p.map(path=>path.map(([x,y])=>[(x-(l+r)/2)*f,(y-(t+b)/2)*f]))
}
function hand(paths,amount) {
  // Independent stressor from training: arbitrary rotation, direction reversal,
  // vertex noise, gentle bias, 15% interior omission. Coordinates in 300px box.
  const angle=rnd()*2*Math.PI,a=Math.cos(angle),b=Math.sin(angle),m=rnd()<.5?-1:1
  return pixels(paths).map(p=>{
    const fold=amount*(rnd()-.5)/90
    let q=p.filter((pt,i)=>!amount||!i||i===p.length-1||rnd()>.15).map(([x,y])=>{
      x=m*x+amount*(2*rnd()-1)+fold*y
      y=y+amount*(2*rnd()-1)
      return [300+a*x-b*y,200+b*x+a*y]
    })
    if(rnd()<.5)q.reverse()
    return q
  }).reverse()
}
const dir=new URL('../dist/',import.meta.url)
const rows=synthetic?range(15000).map(fake):[]
if(!synthetic)for(const f of ['world.json','turkey.json','extra.json'])
  rows.push(...JSON.parse(await readFile(new URL(f,dir),'utf8')))
const start=performance.now()
const file=synthetic?null:await readFile(new URL('index.bin',dir))
const index=synthetic?makeIndex(rows):new Float32Array(file.buffer,file.byteOffset,file.byteLength/4)
assert.equal(index.length,indexLength(rows.length))
console.log({synthetic,n:rows.length,bytes:index.byteLength,training:index[36],indexMS:Math.round(performance.now()-start)})
if(process.argv.includes('--uniform'))index.fill(1,0,36)
const queries=range(count).map(()=>5*Math.floor(rnd()*Math.floor(rows.length/5))+4)
const bands=[98,95,90,80,70,0].map(min=>({min}))
for(const level of [0,4,12]){
  const outcomes=[]
  for(const i of queries){
    const input=hand(rows[i].paths,level),start=performance.now()
    const res=search(input,rows,index,{rotate:true,mirror:true})
    const elapsed=performance.now()-start
    const pos=res.findIndex(r=>r.i===i),top=res[0]
    assert.ok(top&&Number.isFinite(top.score))
    assert.equal(res.length,Math.min(20,rows.length))
    const report={elapsed,pos,score:top.score,source:res[pos]?.score??0,
      error:top.error,other:res.find(r=>r.i!==i)?.score}
    if(level){
      const band=bands.find(x=>top.score>=x.min)
      band.all=(band.all||0)+1;band.found=(band.found||0)+Number(pos===0)
    }
    outcomes.push(report)
  }
  const frac=pred=>Math.round(outcomes.filter(pred).length/count*1000)/10
  const median=key=>quant(outcomes.map(r=>r[key]),.5)
  console.log({level,count,top1:frac(r=>r.pos===0),top5:frac(r=>r.pos>=0&&r.pos<5),
    top20:frac(r=>r.pos>=0),topMedian:median('score'),wrongMedian:median('other'),
    sourceMedian:median('source'),errorMedian:median('error'),
    medianMs:Math.round(median('elapsed')),p95Ms:Math.round(quant(outcomes.map(r=>r.elapsed),.95))})
}
console.log({bands})

