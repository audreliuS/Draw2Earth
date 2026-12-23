import {readFile,writeFile} from 'node:fs/promises'
import {makeIndex,STRIDE} from '../dist/engine.mjs'

const dir=new URL('../dist/',import.meta.url)
const rows=[]
for(const f of ['world.json','turkey.json','extra.json']){
  const data=JSON.parse(await readFile(new URL(f,dir),'utf8'))
  if(!Array.isArray(data))throw Error(f+' must be a JSON array')
  rows.push(...data)
  console.log(f,data.length)
}
if(!rows.length)throw Error("empty dataset")
const started=performance.now()
const index=makeIndex(rows)
if(!index.every(Number.isFinite))throw Error("invalid index numbers")
const invalid=rows.filter((r,i)=>!index[(i+1)*STRIDE+63])
if(invalid.length)throw Error("Empty or degenerate geometry in "+invalid.slice(0,5).map(r=>r.id))
const data=Buffer.allocUnsafe(index.byteLength)
index.forEach((x,i)=>data.writeFloatLE(x,i*4))
await writeFile(new URL('index.bin',dir),data)
console.log({rows:rows.length,trainingTriples:index[36],bytes:data.length,ms:Math.round(performance.now()-started)})

