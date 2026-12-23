// Optional PostgreSQL WASM integration, local memory only. See README.md.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { snapshot, transaction } from './load.mjs'
import { makeIndex, STRIDE } from '../dist/engine.mjs'
import { featureVector } from './features.mjs'
const local = createRequire(new URL('./.tmp/runner.cjs', import.meta.url))
const {PGlite}=local('@electric-sql/pglite')
const {postgis}=local('@electric-sql/pglite-postgis')
const {vector}=local('@electric-sql/pglite-pgvector')

// PGlite uses a virtual input file in place of psql's standard input.
// All SQL DDL/DML and CSV data are those emitted by the real loader.
async function ingest(db, snap) {
  let copy, lines=[]
  for (const piece of transaction(snap)) {
    if (piece.startsWith('"')) {
      lines.push(piece)
      if(lines.length<400)continue
    }
    if(lines.length) {
      await db.query(copy,[],{blob:new Blob(lines)})
      lines=[]
    }
    if(piece.startsWith('"'))continue
    const sql=piece.replace(/^\\set ON_ERROR_STOP on\n/,'').replace(/^\\\.\n/,'')
    const pos=sql.indexOf('COPY pg_temp.')
    if(pos!==-1) {
      copy=sql.slice(pos).replace('FROM STDIN',"FROM '/dev/blob'")
      await db.exec(sql.slice(0,pos))
    } else {
      await db.exec(sql)
    }
  }
}

async function run() {
  let data=await snapshot()
  if (!process.argv.includes('--all')) {
    // Sample all three layers for fast iteration without affecting real data.
    const rows=data.files.slice(0,3).flatMap(f=>data.rows.slice(f.start,f.start+3))
    const index=makeIndex(rows)
    data={rows,index,revision:'0'.repeat(64),header:Array.from(index.slice(0,64)),files:[]}
  }
  const {rows,index,revision,header}=data
  const db=await PGlite.create({extensions:{postgis,vector}})
  try {
    const schema=await readFile(new URL('schema.sql',import.meta.url),'utf8')
    await db.exec(schema)
    console.log((await db.query('SELECT extname,extversion FROM pg_extension')).rows)
    await ingest(db,data)
    if (!process.argv.includes('--all')) await ingest(db,data)
    const totals=await db.query(`SELECT count(*)::int AS n, bool_and(
      ST_SRID(geom)=4326 AND ST_IsValid(geom) AND GeometryType(geom)='MULTILINESTRING'
      AND vector_dims(embedding)=36 AND vector_dims(oriented)=60 AND vector_dims(descriptor)=64
    ) ok FROM draw2earth.feature WHERE revision=$1`, [revision])
    assert.deepEqual(totals.rows[0],{n:rows.length,ok:true})
    for(const i of [0,Math.floor(rows.length/2),rows.length-1]){
      const row=rows[i]
      const {paths,...metadata}=row
      const record=(await db.query(`SELECT attrs,ST_AsGeoJSON(geom,15)::jsonb AS geometry
        FROM draw2earth.feature WHERE revision=$1 AND ordinal=$2`,[revision,i])).rows[0]
      assert.deepEqual(record.attrs,metadata)
      assert.deepEqual(record.geometry.coordinates,paths)
      const block=index.slice((i+1)*STRIDE,(i+2)*STRIDE)
      for (const column of ['embedding','oriented']) {
        const vec=featureVector(block,header,{rotate:column==='embedding'})
        const found=await db.query(`SELECT ordinal,${column} <-> $2::vector AS d
          FROM draw2earth.feature WHERE revision=$1 ORDER BY ${column} <-> $2::vector LIMIT 8`,
          [revision,JSON.stringify(vec)])
        assert.ok(found.rows.some(x=>x.ordinal===i && x.d===0))
      }
    }
    console.log('In-memory PostGIS/pgvector checks passed for',rows.length,'rows')
  } finally {
    await db.close()
  }
}
run().catch(e=>{console.error(e.message,e.detail||'',e.where||'',e.position||'');process.exitCode=1})

