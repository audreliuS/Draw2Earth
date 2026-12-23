// Weighted vectors for pgvector's L2 operators. Array indices are zero-based.
import { makeIndex, STRIDE } from '../dist/engine.mjs'
export const VERSION = 2001
export const INVARIANT = 36
export const ORIENTED = 60

export function featureVector(block, header, { rotate = true, mirror = false } = {}) {
  if (STRIDE !== 64 || block.length !== STRIDE || block[63] !== 1 ||
      header.length !== STRIDE || header[38] !== VERSION) throw Error('Incompatible block')
  const values = []
  for (let k = 0; k < INVARIANT; k++) {
    if (!(header[k] > 0)) throw Error('Invalid metric weight')
    values.push(Math.fround(block[k] * Math.sqrt(header[k] * (k >= 24 ? 2 : 1))))
  }
  if (!rotate) {
    // Mirror is applied on the query side only, in a separate candidate search.
    for (let k = 0; k < 12; k++) {
      const j = INVARIANT + 2*k
      const sign = k % 2 === 0 ? -1 : 1
      values.push(mirror ? sign * block[j] : block[j],
                  mirror ? -sign * block[j+1] : block[j+1])
    }
  }
  if (!values.every(Number.isFinite)) throw Error('Non-finite descriptor')
  return values
}

// Equivalent of describing a drawing in screen pixels, without changing the
// browser engine. Undo Mercator on a bounded, uniformly rescaled drawing.
// makeIndex applies Mercator again and removes translation and overall scale.
// Temporary coordinates are never persisted as real locations.
export function drawingVectors(strokes, header, { rotate = true, mirror = false } = {}) {
  if (!Array.isArray(strokes) || !strokes.length) throw Error('No strokes')
  let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity
  for (const path of strokes) {
    if (!Array.isArray(path)) throw Error('Invalid stroke')
    for (const p of path) {
      if (!Array.isArray(p) || p.length!==2 || !p.every(Number.isFinite)) throw Error('Invalid point')
      x0=Math.min(x0,p[0]); x1=Math.max(x1,p[0])
      y0=Math.min(y0,p[1]); y1=Math.max(y1,p[1])
    }
  }
  const span=Math.max(x1-x0,y1-y0), rad=Math.PI/180
  if (!(span > 0) || !Number.isFinite(span)) throw Error('Empty drawing')
  const paths=strokes.map(path=>path.map(([x,y])=>[
    (x-x0)/span, -Math.atan(Math.sinh((y-y0)/span*rad))/rad
  ]))
  const block=makeIndex([{paths}]).subarray(STRIDE, 2*STRIDE)
  const result=[featureVector(block, header, {rotate})]
  if (!rotate && mirror) result.push(featureVector(block, header, {rotate,mirror:true}))
  return result
}

