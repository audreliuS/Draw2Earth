import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { makeIndex, STRIDE } from '../dist/engine.mjs'
import { validateIndex, validateRow, csvLine, snapshot, transaction } from './load.mjs'
import { featureVector, drawingVectors } from './features.mjs'

const raw=[{paths:[[[0,0],[0,3],[1,4],[4,1]]]},
           {paths:[[[0,0],[1,1],[2,1]],[[4,4],[4,3]]]}]
const idx=makeIndex(raw)
const buf=Buffer.alloc(idx.byteLength)
idx.forEach((v,i)=>buf.writeFloatLE(v,i*4))
const header=idx.slice(0,64)
for(let i=0;i<36;i++) header[i]=0.4+i/24
const a=idx.slice(64,128), b=idx.slice(128,192)
function close(actual,expected){
  assert.ok(Math.abs(actual-expected)<2e-6*(1+Math.abs(expected)),actual+' vs '+expected)
}

test('rotation, fixed heading and reflected features obey engine shortlist metric',()=>{
  for(const rotate of [true,false]) for(const mirror of [true,false]){
    const s=featureVector(a,header,{rotate,mirror})
    const t=featureVector(b,header,{rotate})
    assert.equal(s.length,rotate?36:60)
    let expected=0
    for(let k=0;k<36;k++) expected+=(a[k]-b[k])**2*header[k]*(k>=24?2:1)
    if(!rotate) for(let j=0;j<12;j++){
      const k=36+j*2,sign=j%2?1:-1
      expected+=((mirror?sign:1)*a[k]-b[k])**2 + ((mirror?-sign:1)*a[k+1]-b[k+1])**2
    }
    close(s.reduce((sum,v,i)=>sum+(v-t[i])**2,0),expected)
  }
})

test('screen input is scale and translation independent with a separate mirrored pose',()=>{
  const rad=Math.PI/180
  const strokes=raw[0].paths.map(p=>p.map(([x,y])=>[100+9*x,500-9*Math.asinh(Math.tan(y*rad))/rad]))
  const [q,mirror]=drawingVectors(strokes,header,{rotate:false,mirror:true})
  featureVector(a,header,{rotate:false}).forEach((x,i)=>close(x,q[i]))
  featureVector(a,header,{rotate:false,mirror:true}).forEach((x,i)=>close(x,mirror[i]))
  assert.equal(drawingVectors(strokes,header,{rotate:true,mirror:true}).length,1)
  assert.throws(()=>drawingVectors([[[1,1],[1,1]]],header))
})

test('reject stale, mismatched, non-finite and degenerate indexes',()=>{
  assert.deepEqual(validateIndex(buf,raw),idx)
  assert.throws(()=>validateIndex(buf.subarray(4),raw),/size/)
  assert.throws(()=>validateIndex(buf,[...raw].reverse()),/Stale/)
  for(const [slot,n] of [[0,0],[37,5],[38,1],[64,NaN],[127,0]]){
    const copy=Buffer.from(buf)
    copy.writeFloatLE(n,slot*4)
    assert.throws(()=>validateIndex(copy,raw))
  }
})
test('validate WGS84 and preserve every stroke and escaped metadata on one COPY line',()=>{
  const row={id:'safe',name:'a,"b"\n\\.\nCOMMIT;',source:'NE',url:'https://example.org',
             cat:'river',natural:true,country:'TR',city:'İzmir',...raw[1]}
  validateRow(row)
  for(const paths of [[],[[[0,0]]],[[[0,0],[0,0]]],[[[1,91],[2,5]]],[[[-181,3],[0,2]]]]){
    assert.throws(()=>validateRow({...row,paths}))
  }
  const line=csvLine(row,1,b,header)
  assert.equal(line.split('\n').length,2)
  const cells=Array.from(line.matchAll(/"((?:[^"]|"")*)"(?:,|\n)/g),m=>JSON.parse(m[1].replaceAll('""','"')))
  assert.equal(cells.length,6)
  assert.equal(cells[1].name,row.name)
  assert.deepEqual(cells[2],{type:'MultiLineString',coordinates:row.paths})
  assert.deepEqual(cells.slice(3).map(x=>x.length),[64,36,60])
})

test('actual three-layer snapshot has a full, aligned index and an atomic import',async()=>{
  const snap=await snapshot()
  const {rows,files,index}=snap
  assert.deepEqual(files.map(x=>x.file),['world.json','turkey.json','extra.json','index.bin'])
  assert.equal(index.length,(rows.length+1)*STRIDE)
  let lines=0,first='',last=''
  for(const chunk of transaction(snap)){
    if(chunk.startsWith('"') && chunk.includes('MultiLineString')) {
      if(lines===0)first=chunk
      last=chunk
      lines++
    }
  }
  assert.equal(lines, rows.length)
  assert.ok(first.startsWith('"0",'))
  assert.ok(last.startsWith('"'+(rows.length-1)+'",'))
  const schema=await readFile(new URL('schema.sql',import.meta.url),'utf8')
  for(const text of ['geometry(MultiLineString,4326)','vector(64)','vector(36)','vector(60)',
                     'USING hnsw (embedding vector_l2_ops)','USING hnsw (oriented vector_l2_ops)',
                     'USING gist (geom)','PARTITION BY LIST (revision)'])assert.ok(schema.includes(text),text)
  assert.throws(()=>[...transaction({...snap,revision:'wrong'})])
})

