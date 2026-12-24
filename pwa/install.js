'use strict'
;(() => {
  const button = document.getElementById('pwa-install')
  const tr = (turkish,english) => document.documentElement.lang === 'en' ? english : turkish
  const standalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  let prompt, pendingUpdate = false, registration, checking = false
  let installed = standalone()
  const sheet = document.createElement('dialog')
  sheet.id = 'install-guide'
  sheet.setAttribute('aria-labelledby','install-title')
  sheet.innerHTML = '<div class="install-top"><img src="./apple-touch-icon.png" width="46" height="46" alt=""><div><small>Draw2Earth</small><h2 id="install-title"></h2></div><button type="button" class="dismiss">×</button></div><div class="guide-body"><p class="cache-note" role="status"></p><ol></ol><p class="guide-info"></p><p class="update-info"></p><button type="button" class="primary install-action"></button></div>'
  document.body.append(sheet)
  const el = s => sheet.querySelector(s)
  el('.dismiss').onclick = () => sheet.close()
  const label = button.querySelector('span')
  const note = document.createElement('span')
  note.id = 'offline-flag'
  note.setAttribute('role','status')
  document.querySelector('footer').append(note)

  function render() {
    const state = button.dataset.state
    const ready = state === 'ready'
    const retry = state === 'failed'
    const title = installed ? tr('Çevrimdışı kullanım','Offline access') :
      tr('Ana ekrana ekle','Add to Home Screen')
    label.textContent = title
    button.title = title
    button.setAttribute('aria-label',title)
    button.hidden = false
    note.hidden = navigator.onLine !== false
    note.textContent = tr('Çevrimdışı','Offline')
    el('h2').textContent = title
    el('.dismiss').setAttribute('aria-label',tr('Kapat','Close'))
    el('.cache-note').textContent = ready
      ? tr('Çevrimdışı arama hazır','Offline search is ready')
      : retry ? tr('Çevrimdışı kayıt tamamlanamadı. Bağlantını ve boş alanı kontrol et.','Offline setup failed. Check your connection and available storage.')
      : tr('Çevrimdışı arama hazırlanıyor. Bu sayfayı açık tut.','Preparing offline search. Keep this page open.')
    const steps = el('ol')
    steps.hidden = installed || !!prompt
    if (!steps.hidden && !steps.childElementCount) {
      const lines = ios ? [
        tr('Safari’de Paylaş düğmesine dokun. Bazı sürümlerde önce (…) menüsünü aç.','In Safari tap Share. On some versions, open the (…) menu first.'),
        tr('Listeden Ana Ekrana Ekle’yi seç.','Choose Add to Home Screen.'),
        tr('Varsa Web Uygulaması Olarak Aç’ı etkinleştir ve Ekle’ye dokun.','If shown, turn on Open as Web App and tap Add.')
      ] : [
        tr('Tarayıcı menüsünü aç.','Open your browser menu.'),
        tr('Uygulamayı yükle veya Ana ekrana ekle seçeneğini kullan. iPhone’da Safari’de Paylaş menüsünü aç.','Choose Install app or Add to Home Screen. On iPhone use Share in Safari.')
      ]
      for (const line of lines) {
        const row = document.createElement('li')
        row.textContent = line
        steps.append(row)
      }
    }
    el('.guide-info').textContent = (installed ? '' :
      tr('Kurulumdan sonra simgeden bir kez internete bağlıyken aç ve yeşil noktayı bekle. ','After installing, launch from the icon once while online and wait for the green dot. ')) +
      tr('Arama dizini ve küre yaklaşık 24 MB yer kaplar. Harita ayrıntıları ve yol tarifi için internet gerekir.','The search index and globe take about 24 MB. Detailed maps and directions require internet.')
    el('.update-info').hidden = !pendingUpdate
    el('.update-info').textContent = tr('Güncelleme hazır. Uygulamayı ve açık Draw2Earth sekmelerini kapatıp yeniden aç.','An update is ready. Close Draw2Earth and all its tabs, then relaunch.')
    const action = el('.install-action')
    action.hidden = !retry && (!prompt || installed)
    action.textContent = retry ? tr('Yeniden dene','Retry') : tr('Uygulamayı yükle','Install app')
  }
  function setState(state) {
    button.dataset.state = state
    render()
  }
  el('.install-action').onclick = async () => {
    if (button.dataset.state === 'failed') return connect()
    if (!prompt) return
    const event = prompt
    prompt = null
    sheet.close()
    try { await event.prompt(); await event.userChoice } finally { render() }
  }
  button.onclick = () => { render(); sheet.showModal() }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt=e; render() })
  addEventListener('appinstalled', () => { installed=true; prompt=null; render() })
  if (!document.fullscreenEnabled || standalone()) document.getElementById('fullscreen').hidden=true
  new MutationObserver(() => { el('ol').replaceChildren(); render() })
    .observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  addEventListener('online', () => { render(); if(button.dataset.state==='failed') connect() })
  addEventListener('offline',render)
  render()

  const verify = worker => new Promise((resolve,reject) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => reject(Error('Cache status timeout')),60000)
    channel.port1.onmessage = event => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(event.data.ready)
    }
    worker.postMessage('D2E_CACHE_STATUS',[channel.port2])
  })
  function watch(reg) {
    const track = worker => worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        pendingUpdate = true
        render()
      }
      if(worker.state==='redundant' && !reg.active) setState('failed')
    })
    track(reg.installing)
    reg.onupdatefound = () => track(reg.installing)
    pendingUpdate = !!reg.waiting
  }
  async function connect() {
    if (checking) return
    checking = true
    setState('pending')
    try {
      if (!('serviceWorker' in navigator)) throw Error('No service worker support')
      registration = await navigator.serviceWorker.getRegistration('./')
      if (!registration || registration.scope !== new URL('./',location.href).href) {
        registration = await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
      } else if (navigator.onLine) {
        registration.update().catch(()=>{})
      }
      watch(registration)
      const reg = registration.active?.state==='activated' ? registration :
        await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Install timeout')),120000))])
      const ok = await verify(reg.active)
      setState(ok?'ready':'failed')
    } catch (err) {
      console.warn('Draw2Earth offline setup',err)
      setState('failed')
    } finally {
      checking = false
    }
  }
  connect()
})()
