import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {makeIndex,indexLength,search} from '../dist/engine.mjs'
import {examples} from '../dist/draw.mjs'

const dir=new URL('../dist/',import.meta.url)
const rows=[]
for (const f of ['world.json','turkey.json','extra.json'])
  rows.push(...JSON.parse(await readFile(new URL(f,dir),'utf8')))
const bytes=await readFile(new URL('index.bin',dir))
const index=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
test('binary index corresponds to the current world, turkey and extra data in order',()=>{
  assert.equal(index.length,indexLength(rows.length))
  assert.equal(index[37],rows.length)
  assert.ok(index[36]>0)
  const rebuilt=makeIndex(rows)
  let drift=0
  for(let i=0;i<index.length;i++)drift=Math.max(drift,Math.abs(index[i]-rebuilt[i]))
  assert.ok(drift<1e-5,'Stale feature data. Run node tools/index.mjs')
})

for (const [shape,expected] of [['heart',/Galešnjak/],['star',/Bourtange/]]) {
  test(shape+' example resembles the surveyed outline without relying on its name',()=>{
    const strokes=examples[shape]()
    const result=search(strokes,rows,index,{rotate:true,mirror:false})
    assert.equal(result.length,20)
    assert.ok(result.every((r,i)=>!r.mirror&&r.aligned.length===strokes.length&&
      (i===0||result[i-1].score>=r.score)&&r.aligned.flat(2).every(Number.isFinite)))
    const rank=result.findIndex(r=>expected.test(rows[r.i].name))
    assert.ok(rank>=0&&rank<5)
    assert.ok(result[rank].score>75)
    console.log(shape,rows[result[rank].i].name,rank+1,result[rank].score)
    const stripped=rows.map(({paths})=>({paths}))
    assert.deepEqual(result,search(strokes,stripped,index))
  })
}
test('category and country subset are applied before shape ranking',()=>{
  const ids=rows.flatMap((row,i)=>row.country==='TR'?[i]:[])
  const result=search(examples.wave(),rows,index,{ids:new Uint32Array(ids),limit:10})
  assert.equal(result.length,10)
  assert.ok(result.every(r=>rows[r.i].country==='TR'))
})

