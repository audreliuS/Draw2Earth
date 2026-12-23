import test from 'node:test'
import assert from 'node:assert/strict'
import {makeIndex,search,indexLength} from '../dist/engine.mjs'

const geo = paths=>({paths:paths.map(p=>p.map(([x,y])=>[28+x/200,
  Math.atan(Math.sinh((43-y/200)*Math.PI/180))*180/Math.PI]))})
const alien=[[3,4],[120,50],[60,120],[10,42],[90,30],[1,3]]
const arrow=[[0,0],[60,0],[60,-20],[100,16],[60,32],[60,20],[0,20],[0,0]]
const open=[[0,0],[65,20],[74,90],[130,60],[134,30],[160,0]]
const island=[[14,35],[30,26],[42,47],[14,35]]
const square=[[0,0],[80,0],[80,80],[0,80],[0,0]]
const rows=[[open],[alien],[arrow],[arrow,island],[square],[[[0,0],[90,0]]]].map(geo)
const idx=makeIndex(rows)
const transform=(paths,a,reflect=false)=>paths.map(path=>path.map(([X,y])=>{
  const x=reflect?-X:X
  return [230+1.8*(x*Math.cos(a)-y*Math.sin(a)),164+1.8*(x*Math.sin(a)+y*Math.cos(a))]
}))

test('projection, inverse transform and clockwise angle',()=>{
  const top=search(transform([open],-.8),rows,idx)[0]
  assert.equal(top.i,0)
  assert.ok(Math.abs(top.angle-.8*180/Math.PI)<.06)
  assert.equal(top.score,100)
  assert.equal(top.error,0)
  top.aligned[0].forEach((pt,j)=>assert.ok(Math.hypot(...pt.map((v,k)=>v-rows[0].paths[0][j][k]))<1e-6))
  const fixed=search(transform([open],-.8),rows,idx,{rotate:false,ids:[0]})[0]
  assert.equal(fixed.angle,0)
  assert.ok(fixed.score<76)
})

test('reflection is opt-in, independent of rotation',()=>{
  const p=transform([open],.33,true)
  const m=search(p,rows,idx,{mirror:true})[0]
  assert.equal(m.i,0);assert.equal(m.mirror,true);assert.equal(m.score,100)
  const a=search(p,rows,idx,{mirror:false,ids:[0]})[0]
  assert.equal(a.mirror,false);assert.ok(a.score<90)
  const b=search(transform([open],0,true),rows,idx,{mirror:true,rotate:false})[0]
  assert.equal(b.angle,0);assert.equal(b.mirror,true);assert.equal(b.score,100)
})

test('sampling density, reversal and closed cyclic shifts',()=>{
  const dense=[]
  for(let i=1;i<open.length;i++){
    const a=open[i-1],b=open[i],n=i%2?42:2
    for(let j=0;j<n;j++)dense.push(a.map((v,k)=>v+(b[k]-v)*j/n))
  }
  dense.push(open.at(-1))
  assert.equal(search([dense.reverse()],rows,idx)[0].score,100)
  const shifted=arrow.slice(3,-1).concat(arrow.slice(0,4)).reverse()
  const p=search(transform([shifted],-1.51),rows,idx)[0]
  assert.equal(p.i,2);assert.ok(p.score>98)
})

test('multi-stroke reordering preserves islands, no artificial bridges',()=>{
  const p=[island.toReversed(),arrow.toReversed()]
  const result=search(transform(p,2.57),rows,idx)
  assert.equal(result[0].i,3)
  assert.equal(result[0].score,100)
  assert.equal(result[0].aligned.length,2)
  assert.equal(result[0].order,null)
  assert.ok(result.find(r=>r.i===2).score<95)
})

test('filtering, ranks, empty strokes, duplicates and invalid geometry',()=>{
  const r=search([arrow],rows,idx,{ids:[3,3,1,-2,555,4],limit:2})
  assert.equal(r.length,2);assert.notEqual(r[0].i,r[1].i);assert.ok(r[0].score>=r[1].score)
  for(const p of [[],[[]],[[[5,4],[5,4]]],[[[NaN,1],[4,3]]]])assert.deepEqual(search(p,rows,idx),[])
  assert.deepEqual(search([arrow],rows,idx,{ids:[]}),[])
  assert.deepEqual(search([arrow],rows,idx,{limit:0}),[])
  assert.equal(idx.length,indexLength(rows.length))
  assert.throws(()=>search([arrow],rows,idx.slice(0,-1)),RangeError)
  const bad=[{paths:[]},{paths:[[[2,4],[2,4]]]},...rows]
  assert.equal(search([arrow],bad,makeIndex(bad))[0].i,4)
})

test('dateline crossing uses the short arc',()=>{
  const p=[[[179.9,0],[-179.9,0],[-179.9,.1]]]
  const d=[{paths:p}]
  const r=search([[[0,50],[100,50],[100,0]]],d,makeIndex(d),{rotate:false})[0]
  assert.ok(r.score>99)
  assert.ok(Math.abs(r.aligned[0][0][0]-r.aligned[0][1][0])<.22)
})

test('learned feature weights and reproducible offline indexing',()=>{
  const many=Array.from({length:96},(_,i)=>geo([open.map(([x,y],k)=>[x+(k===1?i:0),y*(i+1)/48])]))
  const a=makeIndex(many),b=makeIndex(many)
  assert.deepEqual(a,b)
  assert.equal(a[36],77)
  assert.ok(Math.max(...a.slice(0,36))-Math.min(...a.slice(0,36))>.05)
  const out=search([open],many,a,{limit:500})
  assert.equal(out.length,20)
  assert.ok(out.every((x,i)=>x.score>=0&&x.score<=100&&(!i||out[i-1].score>=x.score)))
})

