'use strict'

// Only accept the stable x64 installer created by this repository's release build.
// electron-updater verifies the artifact against this SHA-512 after downloading.
function installer(info) {
  if (!/^\d+\.\d+\.\d+$/.test(info?.version) || info.files?.length !== 1) return null
  const file = info.files[0]
  if (file.url !== 'Draw2Earth-Setup-' + info.version + '-x64.exe' ||
      !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512) || !(file.size > 0)) return null
  return file
}

function checker(updater, ask, alive, progress) {
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  updater.disableWebInstaller = true
  updater.allowDowngrade = false
  updater.allowPrerelease = false
  updater.on('error', () => {}) // rejected promises handled below, stay quiet offline
  updater.on('download-progress', p => {
    if (alive()) progress(Math.min(1, Math.max(0, p.percent / 100)))
  })
  let busy = false
  return async function check(manual = false) {
    if (busy || !alive()) return
    busy = true
    let accepted = false
    try {
      const res = await updater.checkForUpdates()
      if (!alive()) return
      if (!res) throw Error('Update channel unavailable')
      if (!res.isUpdateAvailable) {
        if (manual) await ask('current')
        return
      }
      const version = res.updateInfo.version
      const file = installer(res.updateInfo)
      if (!file) throw Error('Unexpected update metadata')
      if (!await ask('download', version, Math.ceil(file.size / 1048576)) || !alive()) return
      accepted = true
      progress(2)
      await updater.downloadUpdate()
      if (!alive()) return
      progress(-1)
      if (await ask('install', version) && alive()) updater.quitAndInstall(false, true)
    } catch {
      if (alive() && (manual || accepted)) await ask('failed')
    } finally {
      if (alive()) progress(-1)
      busy = false
    }
  }
}

function startUpdates(win) {
  if (process.platform !== 'win32') return
  const { app, dialog } = require('electron')
  const { autoUpdater } = require('electron-updater')
  const alive = () => !win.isDestroyed()
  async function ask(step, version, mb) {
    if (!alive()) return false
    const lang = await win.webContents.executeJavaScript('document.documentElement.lang').catch(() => app.getLocale())
    if (!alive()) return false
    const tr = (a,b) => lang.startsWith('tr') ? a : b
    const choices = {
      download: [
        tr('Yeni sürüm hazır','Update available') + ' · ' + version,
        tr('GitHub’dan indirilsin mi?', 'Download from GitHub?') + ' (' + mb + ' MiB)',
        tr('İndir', 'Download')
      ],
      install: [
        tr('Güncelleme indirildi','Update downloaded') + ' · ' + version,
        tr('Kurulum uygulamayı kapatacak. Açık çizim kaybolur.','Installation closes the app. The current drawing will be lost.'),
        tr('Kur ve yeniden başlat', 'Install and restart')
      ],
      current: [tr('En güncel sürümü kullanıyorsun.', 'You are up to date.')],
      failed: [tr('Güncelleme tamamlanamadı.', 'Update could not be completed.'),
        tr('Bağlantını kontrol edip Ctrl+Shift+U ile tekrar dene.', 'Check your connection and press Ctrl+Shift+U to retry.')]
    }
    const [message, detail, choice] = choices[step]
    const { response } = await dialog.showMessageBox(win, {
      title: 'Draw2Earth ' + app.getVersion(), message, detail: detail || '',
      type: step === 'failed' ? 'warning' : 'info',
      buttons: choice ? [choice, tr('Daha sonra', 'Later')] : [tr('Tamam','OK')],
      defaultId: choice ? 1 : 0, cancelId: choice ? 1 : 0, noLink: true
    })
    return response === 0
  }
  const check = checker(autoUpdater, ask, alive, n => win.setProgressBar(n))
  const timer = setTimeout(() => void check(), 5000)
  win.once('closed', () => clearTimeout(timer))
  win.webContents.on('before-input-event', (event, key) => {
    if (key.type === 'keyDown' && key.control && key.shift && !key.alt && key.code === 'KeyU') {
      event.preventDefault()
      clearTimeout(timer)
      void check(true)
    }
  })
}

module.exports = { startUpdates, checker, installer }
