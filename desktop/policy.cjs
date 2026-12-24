'use strict'

const HOME = 'd2e://app/index.html'
const LICENSES = ['three-globe-LICENSE.txt', 'lucide.txt', 'manrope.txt']

// Only literal application filenames may ever reach fs.readFile, including on Windows.
const assets = new Map()
for (const [mime, names] of [
  ['text/html; charset=utf-8', ['index.html']],
  ['text/css; charset=utf-8', ['style.css']],
  ['text/javascript; charset=utf-8', ['app.mjs', 'atlas.mjs', 'draw.mjs', 'engine.mjs', 'geo.mjs', 'worker.mjs']],
  ['application/json', ['land.json', 'world.json', 'turkey.json', 'extra.json', 'satellite-metrics.json']],
  ['application/octet-stream', ['index.bin']],
  ['image/svg+xml', ['brand.svg', 'icons.svg']],
  ['image/jpeg', ['day.jpg', 'night.jpg']],
  ['font/ttf', ['manrope.ttf']],
  ['text/plain; charset=utf-8', LICENSES]
]) {
  for (const name of names) assets.set('d2e://app/' + name, { name, mime })
}

function assetFor(url) {
  return assets.get(url.split('#', 1)[0])
}

function isHome(url) {
  return typeof url === 'string' && url.split('#', 1)[0] === HOME
}

const sourceLinks = new Set([
  'https://www.openstreetmap.org/copyright',
  'https://www.openstreetmap.org/fixthemap',
  'https://routing.openstreetmap.de/about.html',
  'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/',
  'https://www.naturalearthdata.com/downloads/10m-physical-vectors/',
  'https://www.naturalearthdata.com/about/terms-of-use/',
  'https://opendatacommons.org/licenses/odbl/1-0/',
  'https://github.com/vasturiano/three-globe/tree/master/example/img',
  'https://github.com/vasturiano/three-globe/blob/master/example/img/earth-blue-marble.jpg'
])

// Keep shell.openExternal limited to the HTTPS destinations used by the UI.
function isExternal(url) {
  if (typeof url !== 'string' || url.length > 2048 || /[\s\\\x00-\x1f"<>]/.test(url)) return false
  return sourceLinks.has(url) ||
    /^https:\/\/www\.openstreetmap\.org\/(?:way|relation|node)\/[0-9]+$/.test(url) ||
    /^https:\/\/www\.google\.com\/maps\/(?:search\/|dir\/|@)\?api=1&[A-Za-z0-9=&%._,+|-]+$/.test(url)
}

// Network requests *inside* the renderer are separate from external browser links.
function allowedRequest({ url, resourceType, method }, offline) {
  if (method !== 'GET') return false
  if (assetFor(url)) return true
  if (resourceType === 'image' && url.startsWith('data:image/svg+xml,')) return true
  if (offline) return false
  if (resourceType === 'image') return /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(url)
  return resourceType === 'xhr' && /^https:\/\/routing\.openstreetmap\.de\/routed-(?:foot|car|bike)\/route\/v1\/driving\/[-\d.,;]+\?overview=full&geometries=geojson&steps=false$/.test(url)
}

function contentSecurityPolicy(offline) {
  return [
    "default-src 'none'", "script-src 'self'", "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' data:" + (offline ? '' : ' https://tile.openstreetmap.org'),
    "connect-src 'self'" + (offline ? '' : ' https://routing.openstreetmap.de'),
    "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"
  ].join('; ')
}

function permissionMode(permission) {
  switch (permission) {
    case 'clipboard-sanitized-write':
    case 'fullscreen': return 'allow'
    case 'geolocation':
    case 'geolocation-approximate': return 'ask'
    default: return 'deny'
  }
}

// A d2e:// URL is private to this installation. Share the selected public pin.
function desktopScript(source) {
  const webLink = "location.origin+location.pathname+'#place='+encodeURIComponent(r.id)"
  if (source.split(webLink).length !== 2) throw Error('Unexpected share expression in app.mjs')
  return source.replace(webLink, 'urls.search')
}

module.exports = { HOME, LICENSES, assetFor, isHome, isExternal, allowedRequest, contentSecurityPolicy, permissionMode, desktopScript }
