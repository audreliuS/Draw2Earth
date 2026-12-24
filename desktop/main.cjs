'use strict'

const { app, BrowserWindow, dialog, Menu, protocol, session, shell } = require('electron')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const {
  HOME, LICENSES, assetFor, isHome, isExternal, allowedRequest,
  contentSecurityPolicy, permissionMode, desktopScript
} = require('./policy.cjs')

const smoke = process.argv.includes('--smoke-test')
const dist = path.join(__dirname, '..', 'dist')
let mainWindow
let timeout
let exiting = false

protocol.registerSchemesAsPrivileged([{
  scheme: 'd2e', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
}])

function fail(error) {
  if (exiting) return
  exiting = true
  clearTimeout(timeout)
  console.error(smoke ? 'D2E_SMOKE_FAILED' : 'Draw2Earth startup failed', error)
  if (!smoke) dialog.showErrorBox('Draw2Earth', 'Uygulama açılamadı. Kurulumu kontrol edip yeniden deneyin.\n\n' + error.message)
  app.exit(1)
}

async function registerContent(ses) {
  const script = desktopScript(await readFile(path.join(dist, 'app.mjs'), 'utf8'))
  const csp = contentSecurityPolicy(smoke)
  ses.protocol.handle('d2e', async request => {
    const asset = assetFor(request.url)
    if (!asset || request.method !== 'GET') return new Response(null, { status: 404 })
    try {
      const body = asset.name === 'app.mjs' ? script : await readFile(path.join(dist, asset.name))
      return new Response(body, { headers: {
        'Content-Type': asset.mime,
        'Content-Security-Policy': csp,
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'no-store'
      } })
    } catch (error) {
      console.error('Cannot load ' + asset.name, error.message)
      return new Response(null, { status: 500 })
    }
  })
  ses.setUserAgent(ses.getUserAgent() + ' Draw2Earth/' + app.getVersion())
  ses.webRequest.onBeforeRequest((request, cb) => cb({ cancel: !allowedRequest(request, smoke) }))
  ses.on('will-download', (event, item, sender) => {
    // The coverage dialog offers the local ODbL dataset for export.
    if (smoke || !trusted(sender) || item.getURL() !== 'd2e://app/turkey.json') event.preventDefault()
  })
}

function trusted(sender) {
  return mainWindow && !mainWindow.isDestroyed() && sender === mainWindow.webContents &&
    !sender.isDestroyed() && isHome(sender.getURL())
}

function permissions(ses) {
  const belongsToApp = url => isHome(url) || url === 'd2e://app' || url === 'd2e://app/'
  let approved = false
  let asking
  ses.setPermissionCheckHandler((sender, permission, origin, details) => {
    if (smoke || !trusted(sender) || !details.isMainFrame || !belongsToApp(origin)) return false
    const mode = permissionMode(permission)
    return mode === 'allow' || (mode === 'ask' && approved)
  })
  ses.setPermissionRequestHandler((sender, permission, reply, details) => {
    if (smoke || !trusted(sender) || !details.isMainFrame || !belongsToApp(details.requestingUrl)) return reply(false)
    const mode = permissionMode(permission)
    if (mode !== 'ask') return reply(mode === 'allow')
    if (approved) return reply(true)
    // Coalesce approximate and precise location requests. Consent lasts one launch.
    asking ??= dialog.showMessageBox(mainWindow, {
      type: 'question', title: 'Draw2Earth',
      message: 'Draw2Earth bu oturumda konumunuzu kullanabilsin mi?',
      detail: 'Konum, yakınınızdaki eşleşmeleri ve mesafeyi hesaplamak için kullanılır.\nAllow location for nearby matches and distances during this session?',
      buttons: ['İzin verme / Deny', 'İzin ver / Allow'], defaultId: 0, cancelId: 0
    }).then(({ response }) => response === 1, () => false).finally(() => { asking = undefined })
    asking.then(ok => {
      approved = Boolean(ok && trusted(sender))
      reply(approved)
    })
  })
}

function preferences(ses) {
  return {
    session: ses, sandbox: true, contextIsolation: true,
    nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
    webSecurity: true, webviewTag: false, allowRunningInsecureContent: false,
    navigateOnDragDrop: false, spellcheck: false, devTools: !app.isPackaged,
    backgroundThrottling: !smoke
  }
}

function licenseWindow(parent, url) {
  const child = new BrowserWindow({
    parent, width: 750, height: 610, show: false, title: 'Draw2Earth',
    webPreferences: { ...preferences(parent.webContents.session), javascript: false }
  })
  child.removeMenu()
  child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  child.webContents.on('will-frame-navigate', event => event.preventDefault())
  child.webContents.on('will-redirect', event => event.preventDefault())
  child.loadURL(url).then(() => {
    if (!child.isDestroyed()) child.show()
  }).catch(() => {
    if (!child.isDestroyed()) child.destroy()
  })
}

function lockNavigation(win) {
  const wc = win.webContents
  function openLink(url) {
    if (smoke || !trusted(wc)) return
    if (isExternal(url)) {
      shell.openExternal(url).catch(() => dialog.showErrorBox('Draw2Earth', 'Bağlantı tarayıcıda açılamadı.'))
    } else if (LICENSES.includes(assetFor(url)?.name)) {
      licenseWindow(win, url)
    }
  }
  wc.setWindowOpenHandler(({ url, postBody }) => {
    if (!postBody) openLink(url)
    return { action: 'deny' }
  })
  wc.on('will-frame-navigate', event => {
    if (event.isMainFrame && isHome(event.url)) return
    event.preventDefault()
    if (event.isMainFrame) openLink(event.url)
  })
  wc.on('will-redirect', event => event.preventDefault())
  wc.on('will-attach-webview', event => event.preventDefault())
  wc.on('render-process-gone', (_, details) => fail(Error('Renderer: ' + details.reason)))
}

// Runs in the same sandbox and DOM as the installed app, with no Node or test bridge.
async function smokeInPage() {
  const $ = selector => document.querySelector(selector)
  const wait = async (predicate, label) => {
    const deadline = performance.now() + 24000
    while (!predicate()) {
      if (performance.now() >= deadline) throw Error(label + ' · ' + $('#counts')?.textContent)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  if (!isSecureContext || typeof require !== 'undefined' || typeof process !== 'undefined') {
    throw Error('Invalid renderer isolation')
  }
  const licenses = ['lucide.txt', 'manrope.txt', 'three-globe-LICENSE.txt']
  for (const name of licenses) {
    const response = await fetch(name)
    const text = await response.text()
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('text/plain') ||
        text.length < 200 || !/copyright/i.test(text)) {
      throw Error('Missing or invalid local license: ' + name)
    }
  }
  await wait(() => /^\d[\d.,\s]*\s/.test($('#counts')?.textContent ?? ''), 'Index not ready')
  const count = Number($('#counts').textContent.split(' ')[0].replace(/\D/g, ''))
  if (count < 15000) throw Error('Incomplete index: ' + count)
  $('#ex-heart').click()
  $('#find').click()
  await wait(() => $('#results .item'), 'No matches')
  const results = [...document.querySelectorAll('#results .item')]
  const rank = results.findIndex(el => el.querySelector('strong').textContent === 'Galešnjak') + 1
  if (rank < 1 || rank > 5) throw Error('Unexpected heart match rank: ' + rank)
  results[rank - 1].click()
  const maps = $('#detail a.primary')?.href
  if ($('#detail h2')?.textContent !== 'Galešnjak' || !maps?.startsWith('https://www.google.com/maps/search/')) {
    throw Error('Missing map detail')
  }
  return { count, match: 'Galešnjak', rank, licenses: licenses.length }
}

function activate() {
  if (!mainWindow || mainWindow.isDestroyed() || smoke) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

async function start() {
  if (process.platform === 'win32') app.setAppUserModelId('com.audrelius.draw2earth')
  Menu.setApplicationMenu(null)
  const ses = session.fromPartition(smoke ? 'd2e-smoke' : 'persist:d2e')
  if (smoke) ses.enableNetworkEmulation({ offline: true })
  await registerContent(ses)
  permissions(ses)
  const win = mainWindow = new BrowserWindow({
    width: 1400, height: 930, minWidth: 680, minHeight: 530, show: false,
    backgroundColor: '#050b18', title: 'Draw2Earth', icon: path.join(__dirname, 'icon.png'),
    webPreferences: preferences(ses)
  })
  lockNavigation(win)
  win.on('closed', () => { mainWindow = undefined })
  if (smoke) win.webContents.on('console-message', event => {
    if (event.level === 'error') console.error('[renderer]', event.message)
  })
  await win.loadURL(HOME)
  if (smoke) {
    const result = await win.webContents.executeJavaScript('(' + smokeInPage.toString() + ')()')
    console.log('D2E_SMOKE_OK', JSON.stringify(result))
    exiting = true
    clearTimeout(timeout)
    app.exit(0)
    return
  }
  activate()
  if (app.isPackaged) {
    try {
      await require('./updates.cjs').startUpdates(win)
    } catch (error) {
      console.error('Update service unavailable:', error.message)
    }
  }
}

if (!smoke && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  if (smoke) timeout = setTimeout(() => fail(Error('Smoke test timed out')), 60000)
  app.on('second-instance', activate)
  app.on('before-quit', () => { exiting = true })
  app.on('window-all-closed', () => {
    if (smoke && !exiting) fail(Error('Window closed during smoke test'))
    else app.quit()
  })
  app.whenReady().then(start).catch(fail)
}
