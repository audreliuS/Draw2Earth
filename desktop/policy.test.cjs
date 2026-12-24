'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {
  HOME, LICENSES, assetFor, isHome, isExternal, allowedRequest,
  contentSecurityPolicy, permissionMode, desktopScript
} = require('./policy.cjs')
const dist = path.join(__dirname, '..', 'dist')
const read = name => fs.readFileSync(path.join(dist, name), 'utf8')
const local = name => 'd2e://app/' + name

test('the local scheme serves module workers, data, fonts, image files and licenses', () => {
  assert.ok(isHome(HOME + '#place=123'))
  assert.equal(assetFor(HOME).name, 'index.html')
  for (const file of fs.readdirSync(dist)) assert.equal(assetFor(local(file))?.name, file, file)
  for (const name of LICENSES) {
    assert.match(assetFor(local(name)).mime, /^text\/plain/)
    assert.ok(read(name).length > 200)
  }
  assert.equal(assetFor(local('icons.svg#pencil')).name, 'icons.svg')
  assert.match(assetFor(local('worker.mjs')).mime, /javascript/)
  assert.equal(assetFor(local('turkey.json')).mime, 'application/json')
  assert.equal(assetFor(local('index.bin')).mime, 'application/octet-stream')
})

test('reject unknown files, path traversal, alternate hosts and OS paths', () => {
  for (const bad of [
    'file:///index.html', 'd2e://app:123/index.html', 'd2e://app@evil/index.html',
    'd2e://other/index.html', 'd2e://app.evil/index.html',
    ...['../desktop/main.cjs', '../index.html', '%2e%2e/index.html', 'C:/index.html',
      '%2findex.html', '..\\index.html', 'index.html%00', 'index.html:stream', 'package.json',
      'app.mjs?x=0', 'worker.mjs/../index.html'].map(local)
  ]) {
    assert.equal(assetFor(bad), undefined, bad)
    assert.equal(isHome(bad), false)
    assert.equal(isExternal(bad), false)
  }
})

test('all source credits, survey links and generated Google Maps actions are supported', async () => {
  const { maps } = await import('../dist/geo.mjs')
  const row = { center: [15, 44], paths: [[[15, 44], [16, 45], [17, 46]]], span: 4 }
  for (const mode of [null, 'walking', 'bicycling', 'driving']) {
    const links = maps(row, mode)
    for (const url of [links.directions, links.sat, links.search]) assert.ok(isExternal(url), url)
  }
  for (const name of ['world.json', 'turkey.json', 'extra.json']) {
    for (const { url } of JSON.parse(read(name))) assert.ok(isExternal(url), url)
  }
  for (const [, url] of read('app.mjs').matchAll(/link\('(https:[^']+)'/g)) assert.ok(isExternal(url), url)
})

test('the native browser never receives untrusted schemes, hosts or paths', () => {
  for (const url of [
    'http://www.openstreetmap.org/way/5', 'javascript:alert(0)', 'file:///C:/test',
    'https://www.google.com.evil/maps/search/?api=1&query=42', 'https://www.google.com@evil/maps/',
    'https://www.google.com/url?url=https://example.org', 'https://www.openstreetmap.org/way/1\n',
    'https://www.openstreetmap.org/way/1#x', 'https://github.com/unrelated/repo',
    'https://www.naturalearthdata.com:234/', 'mailto:test@example.org', HOME
  ]) assert.equal(isExternal(url), false, url)
})

test('renderer permits only local assets and designated tiles and routes, with all remote traffic off in smoke mode', () => {
  const tile = 'https://tile.openstreetmap.org/3/4/5.png'
  const route = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/11.000001,21.2;12.0,-21.1?overview=full&geometries=geojson&steps=false'
  for (const [url, resourceType] of [[tile, 'image'], [route, 'xhr']]) {
    const request = { url, resourceType, method: 'GET' }
    assert.ok(allowedRequest(request, false))
    assert.ok(!allowedRequest(request, true))
    assert.ok(!allowedRequest({ ...request, method: 'POST' }, false))
    assert.ok(!allowedRequest({ ...request, resourceType: 'script' }, false))
    assert.ok(!allowedRequest({ ...request, url: url.replace('openstreetmap', 'untrusted') }, false))
  }
  assert.ok(allowedRequest({ url: local('world.json'), method: 'GET', resourceType: 'xhr' }, true))
  assert.doesNotMatch(contentSecurityPolicy(true), /https:|unsafe-eval/)
  assert.match(contentSecurityPolicy(false), /script-src 'self'; worker-src 'self';/)
})

test('location needs consent and unsupported permissions default to deny', () => {
  assert.equal(permissionMode('geolocation'), 'ask')
  assert.equal(permissionMode('geolocation-approximate'), 'ask')
  for (const name of ['usb', 'media', 'openExternal', 'clipboard-read', 'unknown']) {
    assert.equal(permissionMode(name), 'deny')
  }
  assert.equal(permissionMode('clipboard-sanitized-write'), 'allow')
})

test('sharing substitutes only the public pin in memory and detects inconsistent source', () => {
  const source = read('app.mjs')
  const desktop = desktopScript(source)
  assert.match(desktop, /const url=urls\.search\b/)
  assert.doesNotMatch(desktop, /location\.origin\+location\.pathname/)
  assert.equal(read('app.mjs'), source)
  assert.throws(() => desktopScript(desktop), /share expression/)
  assert.throws(() => desktopScript(source + source), /share expression/)
})
