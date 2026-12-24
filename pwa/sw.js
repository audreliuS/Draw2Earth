'use strict'
const VERSION = '__D2E_VERSION__'
const FILES = __D2E_HASHES__
const BASE = new URL(self.registration.scope)
const PREFIX = 'Draw2Earth:'+BASE.pathname+':'
const STORE = PREFIX+VERSION
const asset = path => new URL(path,BASE).href
const routes = new Map(Object.keys(FILES).map(name=>[asset(name),name]))
routes.set(BASE.href,'index.html')

async function getFile(name, bypass=false) {
  const url = asset(name)
  const response = await fetch(url,{cache:bypass?'reload':'default',redirect:'error',credentials:'same-origin'})
  if (!response.ok) throw Error('Fetch failed for '+name)
  const bytes = await response.clone().arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256',bytes)
  const hex = Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
  // A Pages rollout may temporarily serve the previous version of an asset.
  if (hex !== FILES[name]) {
    if (!bypass) return getFile(name,true)
    throw Error('Version mismatch for '+name)
  }
  return response
}

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const store = await caches.open(STORE)
  const queue = Object.keys(FILES)
  async function fill() {
    while (queue.length) {
      const name = queue.shift()
      await store.put(asset(name), await getFile(name))
    }
  }
  // Keep memory bounded during large JSON downloads, especially on mobile.
  await Promise.all([fill(),fill(),fill()])
  // The browser keeps a previous installation active until its windows close.
})()))

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for (const key of await caches.keys()) {
    if (key.startsWith(PREFIX) && key!==STORE) await caches.delete(key)
  }
  await self.clients.claim()
})()))

self.addEventListener('fetch',event=>{
  const req = event.request
  if (req.method!=='GET' || req.headers.has('Range')) return
  const url = new URL(req.url)
  if (url.origin!==BASE.origin) return
  if (req.mode==='navigate') url.search=''
  url.hash=''
  const name = routes.get(url.href)
  // Never cache map tiles, routing requests, user data or sibling GitHub Pages projects.
  if (!name) return
  event.respondWith((async()=>{
    const store = await caches.open(STORE)
    const hit = await store.match(asset(name))
    if (hit) return hit
    const response = await getFile(name)
    await store.put(asset(name),response.clone()).catch(()=>{})
    return response
  })())
})

self.addEventListener('message', event=>{
  if (event.data!=='D2E_CACHE_STATUS' || !event.ports[0]) return
  event.waitUntil((async()=>{
    const store = await caches.open(STORE)
    const keys = new Set((await store.keys()).map(r=>r.url))
    const missing = Object.keys(FILES).filter(name=>!keys.has(asset(name)))
    try {
      // Repair evicted entries even when the registered script is unchanged.
      for (const name of missing) {
        if (self.navigator.onLine === false) throw Error('Offline')
        await store.put(asset(name), await getFile(name))
      }
      event.ports[0].postMessage({version:VERSION,ready:true})
    } catch {
      event.ports[0].postMessage({version:VERSION,ready:false})
    }
  })())
})
