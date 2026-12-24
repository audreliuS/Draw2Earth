'use strict'
// Run after generating _site. Playwright and its browsers are test-only dependencies.
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const { once } = require('node:events')
const path = require('node:path')
const { chromium, webkit, devices } = require('playwright')

const site = path.resolve(__dirname, '../_site')
const base = '/Draw2Earth/'
const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript',
  '.css':'text/css', '.json':'application/json', '.webmanifest':'application/manifest+json',
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.ico':'image/x-icon',
  '.ttf':'font/ttf', '.txt':'text/plain', '.bin':'application/octet-stream'
}

async function serve() {
  const server = createServer(async (req, res) => {
    try {
      const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      const file = path.resolve(site, name.slice(base.length) || 'index.html')
      if (!name.startsWith(base) || !file.startsWith(site + path.sep)) throw Error('Outside site')
      const data = await readFile(file)
      // Ensure the HTTP cache cannot give us a false pass on the offline checks.
      res.writeHead(200, { 'Content-Type':types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' })
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { url:'http://127.0.0.1:' + server.address().port + base,
    stop() { server.close(); server.closeAllConnections() } }
}

async function loaded(page) {
  await page.waitForFunction(() => {
    const count = document.querySelector('#counts')?.textContent.trim().split(/\s/)[0]
    return count?.replace(/\D/g, '') === '15330'
  }, null, { timeout:45000 })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout:30000 })
}

async function checkWidth(page) {
  const [width, content] = await page.evaluate(async () => {
    await document.fonts.ready
    return [document.documentElement.clientWidth, document.documentElement.scrollWidth]
  })
  assert.ok(width <= 430 && content <= width + 1, 'Mobile viewport ' + width + 'px, content ' + content + 'px')
}

async function checkInstall(page, url) {
  await page.locator('#pwa-install[data-state="ready"]').waitFor({ state:'attached', timeout:60000 })
  const meta = await page.evaluate(async () => {
    const manifest = document.querySelector('link[rel~="manifest"]')?.href
    const apple = document.querySelector('link[rel~="apple-touch-icon"]')?.href
    if (!manifest || !apple) throw Error('Missing manifest or Apple touch icon')
    const res = await fetch(manifest)
    if (!res.ok) throw Error('Manifest HTTP ' + res.status)
    const data = await res.json()
    async function icon(src) {
      const image = new Image()
      image.src = src
      await image.decode()
      return [image.naturalWidth, image.naturalHeight]
    }
    const worker = (await navigator.serviceWorker.getRegistration())?.active
    return {
      manifest, display:data.display, start:new URL(data.start_url, manifest).href,
      apple:await icon(apple), icons:await Promise.all(data.icons.map(i => icon(new URL(i.src, manifest).href))),
      script:worker?.scriptURL, state:worker?.state
    }
  })
  assert.ok(meta.manifest.startsWith(url))
  assert.equal(meta.display, 'standalone')
  const start = new URL(meta.start)
  assert.equal(start.origin, new URL(url).origin)
  assert.ok([base,base+'index.html'].includes(start.pathname))
  assert.equal(meta.state, 'activated')
  assert.equal(new URL(meta.script).pathname, base+'sw.js')
  assert.ok(meta.apple[0] === meta.apple[1] && meta.apple[0] >= 180)
  for (const size of [192,512]) assert.ok(meta.icons.some(([x,y])=>x===size && y===size), 'Missing '+size+'px icon')
}

async function sketch(page) {
  await page.locator('#clear').tap()
  const canvas = page.locator('#drawing')
  // A real touch down/up keeps pointer capture valid in both engines. Playwright
  // has no cross-browser touch-drag API, so supply the intermediate movement.
  await canvas.evaluate(el => {
    el.addEventListener('pointerdown', e => {
      if (!e.isTrusted || e.pointerType !== 'touch') return
      const rect = el.getBoundingClientRect()
      for (const [x,y] of [[.56,.35],[.64,.23],[.76,.32],[.8,.56],[.65,.77]]) {
        el.dispatchEvent(new PointerEvent('pointermove', {
          pointerId:e.pointerId, pointerType:'touch', isPrimary:true, buttons:1,
          clientX:rect.left + rect.width*x, clientY:rect.top + rect.height*y,
          bubbles:true, cancelable:true
        }))
      }
    }, {once:true})
  })
  const ink = () => canvas.evaluate(el => el.getContext('2d').getImageData(0,0,el.width,el.height)
    .data.some((v,i) => i % 4 === 3 && v > 0))
  assert.equal(await ink(), false)
  await canvas.tap()
  assert.equal(await ink(), true, 'No touch stroke')
  assert.ok(await page.locator('#clear').isEnabled())
  await page.locator('#undo').tap()
  assert.equal(await ink(), false, 'Undo did not clear the stroke')
  await page.locator('#redo').tap()
  assert.equal(await ink(), true, 'Redo did not restore the stroke')
}

async function matches(page) {
  await page.locator('#ex-heart').tap()
  await page.locator('#find').tap()
  const result = page.locator('#results .item').filter({hasText:'Galešnjak'}).first()
  await result.waitFor({ state:'attached', timeout:45000 })
  const names = await page.locator('#results .item strong').allTextContents()
  assert.ok(names.slice(0,5).includes('Galešnjak'), 'Heart result outside top five')
  if ((await page.locator('#detail h2').textContent()) !== 'Galešnjak') await result.tap()
  assert.equal(await page.locator('#detail h2').textContent(), 'Galešnjak')
  const urls = await page.locator('#detail a').evaluateAll(nodes => nodes.map(a=>a.href))
  function pin(route,key) {
    const link = urls.map(s=>new URL(s)).find(u=>u.origin==='https://www.google.com' && u.pathname==='/maps/'+route+'/')
    assert.equal(link?.searchParams.get('api'), '1', 'Google Maps ' + route)
    return link.searchParams.get(key)
  }
  const place = pin('search','query')
  assert.equal(pin('dir','destination'),place)
  const [lat,lon] = place.split(',').map(Number)
  assert.ok(Math.abs(lat-43.978)<.01 && Math.abs(lon-15.385)<.01, 'Unexpected Galešnjak pin ' + place)
  await checkWidth(page)
  await page.locator('#save').tap()
  await page.locator('#save.on').waitFor()
  return place
}

async function test(name, engine) {
  const host = await serve()
  let browser, page
  const errors = []
  try {
    browser = await engine.launch({headless:true, executablePath:name==='Chromium' ? process.env.CHROME_PATH : process.env.WEBKIT_PATH})
    const context = await browser.newContext({...devices['iPhone 13'], locale:'tr-TR',
      hasTouch:true, isMobile:true, reducedMotion:'reduce', serviceWorkers:'allow'})
    const origin = new URL(host.url).origin
    await context.route(url => /^https?:$/.test(url.protocol) && url.origin !== origin, route => route.abort())
    page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.setDefaultNavigationTimeout(45000)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', msg => { if (msg.type()==='error' && !msg.location().url.includes('tile.openstreetmap.org')) console.warn(name, msg.text()) })
    await page.goto(host.url, {waitUntil:'domcontentloaded'})
    await checkInstall(page, host.url)
    await loaded(page)
    await checkWidth(page)
    // Simulate partial eviction of a file not fetched by the app at launch.
    assert.ok(await page.evaluate(async () => {
      const key = (await caches.keys()).find(name=>name.startsWith('Draw2Earth:/Draw2Earth/:'))
      return (await caches.open(key)).delete('./maskable-512.png')
    }))
    await page.reload({waitUntil:'domcontentloaded'})
    await loaded(page)
    await page.locator('#pwa-install[data-state="ready"]').waitFor({state:'attached'})
    assert.ok(await page.evaluate(async ()=>!!(await caches.match('./maskable-512.png'))))
    console.log(name, 'Missing offline icon restored')
    if (process.env.PWA_SHOTS) await page.screenshot({path:process.env.PWA_SHOTS+'-start.png',scale:'css'})
    await page.locator('#pwa-install').tap()
    await page.locator('#install-guide[open]').waitFor()
    assert.ok((await page.locator('#install-guide').innerText()).includes('Ana ekrana ekle'))
    if (process.env.PWA_SHOTS) await page.screenshot({path:process.env.PWA_SHOTS+'-install.png',scale:'css'})
    await page.locator('#install-guide .dismiss').tap()
    await page.locator('#language').tap()
    await page.locator('#pwa-install[aria-label="Add to Home Screen"]').waitFor()
    await page.locator('#language').tap()
    await sketch(page)
    console.log(name, '15,330 records, manifest, icons, service worker and touch drawing passed')
    // Kill the actual origin to ensure both engines can load from Cache Storage.
    host.stop()
    // Playwright WebKit blocks even service workers in forced offline mode.
    // The stopped HTTP server and blocked external origins suffice in that engine.
    if (name === 'Chromium') await context.setOffline(true)
    await page.reload({waitUntil:'domcontentloaded'})
    await loaded(page)
    const pin = await matches(page)
    if (process.env.PWA_SHOTS) await page.screenshot({path:process.env.PWA_SHOTS+'-result.png',scale:'css'})
    await page.reload({waitUntil:'domcontentloaded'})
    await loaded(page)
    await page.locator('#favorites').tap()
    await page.locator('#inside .item').filter({ hasText:'Galešnjak' }).first().waitFor()
    assert.deepEqual(errors, [], 'Uncaught app errors: ' + errors.join(', '))
    console.log(name, 'Offline reload, Galešnjak, Maps URLs, directions and persistent favorite passed', pin)
  } catch (error) {
    console.error(name, 'Mobile test failed', errors, await page?.locator('body').innerText({timeout:2000}).catch(()=>'' ))
    throw error
  } finally {
    host.stop()
    if (browser) await browser.close()
  }
}

async function main() {
  if (process.env.BROWSERS !== 'webkit') await test('Chromium', chromium)
  if (process.env.BROWSERS !== 'chromium') await test('WebKit', webkit)
}
main().catch(error=>{ console.error(error); process.exitCode=1 })
