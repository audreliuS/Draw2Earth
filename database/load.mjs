#!/usr/bin/env node
// With no arguments this runs a complete local validation and never connects.
// --sql emits a transaction for psql via standard output.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { STRIDE, makeIndex, indexLength } from '../dist/engine.mjs'
import { featureVector, VERSION } from './features.mjs'

const DIST = new URL('../dist/', import.meta.url)
const SOURCES = ['world.json', 'turkey.json', 'extra.json']
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const validText = x => typeof x === 'string' && !x.includes('\0')

export function validateRow(row) {
  const fail = msg => { throw Error(`Invalid ${msg} on row ${row?.id ?? '?'}`) }
  for (const key of ['id','name','city','country','cat','source','url']) {
    if (!validText(row?.[key]) || (!['city','country'].includes(key) && !row[key].trim())) fail(key)
  }
  if (row.country && !/^[A-Z]{2}$/.test(row.country)) fail('country')
  if (typeof row.natural !== 'boolean' || !row.url.startsWith('https://')) fail('attributes')
  if (!Array.isArray(row.paths) || !row.paths.length) fail('paths')
  for (const path of row.paths) {
    if (!Array.isArray(path) || path.length<2) fail('path')
    for (const p of path) {
      if (!Array.isArray(p) || p.length!==2 || !p.every(Number.isFinite) ||
          Math.abs(p[0])>180 || Math.abs(p[1])>90) fail('WGS84 coordinate')
    }
    if (path.every(([x,y]) => x===path[0][0] && y===path[0][1])) fail('zero-length path')
  }
}

export function validateIndex(bytes, rows) {
  if (STRIDE!==64 || bytes.length !== indexLength(rows.length)*4) throw Error('Index size mismatch')
  const index = new Float32Array(bytes.length/4)
  for(let i=0; i<index.length; i++) index[i] = bytes.readFloatLE(4*i)
  if (!index.every(Number.isFinite)) throw Error('Non-finite index data')
  if (index[37]!==rows.length || index[38]!==VERSION) throw Error('Index count or version mismatch')
  if (index.subarray(0,36).some(x=>x<=0)) throw Error('Invalid learned weight')
  for(let i=0; i<rows.length; i++) {
    if (index[(i+1)*STRIDE+63]!==1) throw Error('Degenerate descriptor at '+i)
  }
  // Row count alone cannot detect a swapped file or geometry ordering.
  const reference = makeIndex(rows)
  const mismatch = index.findIndex((x,i)=>x!==reference[i])
  if (mismatch!==-1) throw Error('Stale index at float '+mismatch+'. Rebuild with node tools/index.mjs')
  return index
}

export async function snapshot() {
  const files=[], rows=[], ids=new Set()
  for (const file of SOURCES) {
    const bytes=await readFile(new URL(file,DIST))
    const list=JSON.parse(bytes.toString('utf8'))
    if(!Array.isArray(list) || !list.length) throw Error('Empty data: '+file)
    files.push({file,sha256:digest(bytes),start:rows.length,count:list.length})
    for(const row of list) {
      validateRow(row)
      if(ids.has(row.id)) throw Error('Duplicate ID: '+row.id)
      ids.add(row.id)
      rows.push(row)
    }
  }
  const binary=await readFile(new URL('index.bin',DIST))
  const index=validateIndex(binary,rows)
  files.push({file:'index.bin',sha256:digest(binary),bytes:binary.length})
  const revision=digest(JSON.stringify(files))
  return {rows,files,index,revision,header:Array.from(index.subarray(0,STRIDE))}
}

const quoteCSV = value => '"'+String(value).replaceAll('"','""')+'"'
export function csvLine(row, ordinal, block, header) {
  const {paths,...attrs}=row
  const geometry={type:'MultiLineString',coordinates:paths}
  const columns=[ordinal,attrs,geometry,Array.from(block),
    featureVector(block,header),featureVector(block,header,{rotate:false})]
  // JSON escapes CR/LF. Even embedded psql commands are data on one CSV line.
  return columns.map(x=>quoteCSV(JSON.stringify(x))).join(',')+'\n'
}

export function* transaction({revision,files,index,header,rows}) {
  if(!/^[a-f0-9]{64}$/.test(revision)) throw Error('Invalid revision')
  const partition='draw2earth.f_'+revision.slice(0,32)
  yield `\\set ON_ERROR_STOP on
BEGIN;
SET LOCAL client_encoding = 'UTF8';
SET LOCAL search_path = pg_catalog, public;
SELECT pg_advisory_xact_lock(559026,2001);
CREATE TEMP TABLE import_meta (
    revision text, files jsonb, feature_count integer, header real[]
) ON COMMIT DROP;
COPY pg_temp.import_meta FROM STDIN WITH (FORMAT csv);
`
  yield [revision,JSON.stringify(files),rows.length,'{'+header.join(',')+'}'].map(quoteCSV).join(',')+'\n'
  yield `\\.
INSERT INTO draw2earth.catalog (revision,files,feature_count,header)
SELECT * FROM pg_temp.import_meta ON CONFLICT (revision) DO NOTHING;
CREATE TABLE IF NOT EXISTS ${partition}
    PARTITION OF draw2earth.feature FOR VALUES IN ('${revision}');
CREATE TEMP TABLE import_rows (
    ordinal integer PRIMARY KEY, attrs jsonb, geo jsonb,
    descriptor vector(64), embedding vector(36), oriented vector(60)
) ON COMMIT DROP;
COPY pg_temp.import_rows FROM STDIN WITH (FORMAT csv);
`
  for (const [i,row] of rows.entries()) {
    const start=(i+1)*STRIDE
    yield csvLine(row,i,index.subarray(start,start+STRIDE),header)
  }
  yield `\\.
INSERT INTO draw2earth.feature
    (revision,ordinal,attrs,geom,descriptor,embedding,oriented)
SELECT '${revision}',ordinal,attrs,ST_SetSRID(ST_GeomFromGeoJSON(geo),4326),
       descriptor,embedding,oriented
FROM pg_temp.import_rows
ON CONFLICT (revision,ordinal) DO NOTHING;
DO $verify$
BEGIN
    IF (SELECT count(*) FROM pg_temp.import_rows) <> ${rows.length}
       OR (SELECT count(*) FROM draw2earth.feature WHERE revision='${revision}') <> ${rows.length}
       OR NOT EXISTS (
          SELECT FROM draw2earth.catalog c JOIN pg_temp.import_meta m USING(revision)
          WHERE c.feature_count=m.feature_count AND c.header=m.header AND c.files=m.files
       ) THEN RAISE EXCEPTION 'Snapshot totals or header differ';
    END IF;
END;
$verify$;
ANALYZE ${partition};
COMMIT;
`
}

async function main() {
  if (process.argv.length>3 || !['--check','--sql'].includes(process.argv[2]??'--check'))
    throw Error('Usage: node database/load.mjs [--check|--sql]')
  const snap=await snapshot()
  const emit=process.argv[2]==='--sql'
  let size=0
  for(const chunk of transaction(snap)) {
    size+=Buffer.byteLength(chunk)
    if(emit && !process.stdout.write(chunk)) await once(process.stdout,'drain')
  }
  const report={revision:snap.revision,rows:snap.rows.length,training:snap.header[36],
                version:snap.header[38],sqlBytes:size,files:snap.files}
  const print=emit?console.error:console.log
  print(JSON.stringify(report,null,2))
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(err=>{console.error(err.message);process.exitCode=1})
}

