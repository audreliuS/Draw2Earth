import {examples,sketch,fit,importShape} from './draw.mjs'
import {distance,maps,defaults,projected,metadata,wrap} from './geo.mjs'
import {atlas} from './atlas.mjs'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const icon=n=>'<svg class="ico" aria-hidden="true"><use href="icons.svg#'+n+'"/></svg>'
const esc=s=>String(s??'').replace(/[&<>"']/g,v=>'&#'+v.charCodeAt(0)+';')
const tr=(t,e)=>lang==='tr'?t:e
const I=(el,fn)=>$(el).onclick=fn

let lang='tr',saved=new Set()
try{saved=new Set(JSON.parse(localStorage.getItem('d2e.saved')||'[]'));if(localStorage.getItem('d2e.lang')==='en')lang='en'}catch{}
let filters=defaults(),pos,db,seq=0,job,worker,loaded,failed=false,items=[],selected=0,last,strokes,mode='overlay',opacity=.88
let toastTimer,routeTime=0,otherResult=null
const labels={
 lake:['Göl ve gölet','Lake or reservoir'],river:['Nehir ve kanal','River or canal'],coast:['Kıyı şeridi','Coastline'],island:['Ada','Island'],
 road:['Yol ve sokak','Road or street'],path:['Yürüyüş ve bisiklet yolu','Walking or cycling path'],motorway:['Otoyol','Motorway'],junction:['Kavşak ve bağlantı','Junction or ramp'],
 country:['Ülke sınırı','Country outline'],city:['İl ve bölge sınırı','Regional boundary'],terrain:['Dağ ve arazi','Mountain or terrain'],park:['Park ve bahçe','Park or garden'],building:['Yapı ve bina','Building or structure'],sat:['Uydu konturu','Satellite contour']
}
const cat=n=>tr(...labels[n])
const nums=(n,d=0)=>n.toLocaleString(lang,{maximumFractionDigits:d})
const km=v=>v>=1?nums(v,v<10?2:1)+' km':nums(v*1000,0)+' m'
const pc=n=>lang==='tr'?'%'+nums(n,1):nums(n,1)+'%'
const country=code=>{try{return code?new Intl.DisplayNames([lang],{type:'region'}).of(code):''}catch{return code}}
const place=r=>[r.city,country(r.country)].filter(Boolean).join(' · ')||tr('Bölge bilgisi yok','Region unavailable')
const band=n=>n>=98?tr('Neredeyse birebir','Nearly identical'):n>=95?tr('Olağanüstü','Exceptional'):n>=90?tr('Çok yüksek','Very high'):n>=80?tr('Yüksek','High'):n>=70?tr('Kısmi','Partial'):tr('Zayıf','Weak')
const buttons=(id,ic,title,cls='iconBtn')=>'<button id="'+id+'" class="'+cls+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+icon(ic)+'</button>'
const link=(url,title,cls='')=>'<a target="_blank" rel="noopener" class="'+cls+'" href="'+esc(url)+'">'+title+'</a>'
function notice(s){
 const el=$('#toast');el.hidden=false;el.textContent=s;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4700)
}
function dialog(title,html){
 $('#modalhead h2').textContent=title;$('#inside').innerHTML=html
 if(!$('#modal').open)$('#modal').showModal()
 $('#modal').scrollTop=0
}
const close=()=>$('#modal').close()
I('#close',close)
I('#modal',e=>{if(e.target===$('#modal')&&e.offsetX<0||e.target===$('#modal')&&e.offsetX>e.target.offsetWidth)close()})
let tool='pencil'
const tools=[['pencil','Kalem','Pencil'],['minus','Düz çizgi','Line'],['spline','Eğri','Curve'],['circle','Elips','Ellipse'],['square','Dikdörtgen','Rectangle'],['triangle','Üçgen','Triangle'],['eraser','Silgi','Eraser']]
const presets=[['heart','heart','Kalp','Heart'],['star','star','Yıldız','Star'],['wave','waves','Dalga','Wave'],['loop','infinity','Sekiz','Loop']]
for(const el of $$('[data-en]'))el.dataset.tr=el.textContent
for(const el of $$('[data-title]'))el.dataset.tt=el.title
function translate(){
 document.documentElement.lang=lang;document.title='Draw2Earth · '+tr('Çiz ve keşfet','Draw and discover')
 for(const el of $$('[data-en]'))el.textContent=tr(el.dataset.tr,el.dataset.en)
 for(const el of $$('[data-title]'))el.setAttribute('aria-label',el.title=tr(el.dataset.tt,el.dataset.title))
 $('#language').textContent=lang.toUpperCase()
 $('#help').setAttribute('aria-label',tr('Nasıl çalışır?','How it works'))
 $('#favorites').setAttribute('aria-label',tr('Favoriler','Saved'))
 $('#drawing').setAttribute('aria-label',tr('Çizim alanı','Drawing area'))
 for(const el of $$('[data-icon]')){
  if(!el.querySelector('.ico')||el.id==='area'&&el.querySelectorAll('.ico').length===1)el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon))
 }
 $('#tools').innerHTML=tools.map(([n,t,e])=>buttons('tool-'+n,n,tr(t,e),'')).join('')
 $('#exTools').innerHTML=presets.map(([n,ic,t,e])=>buttons('ex-'+n,ic,tr(t,e),'')).join('')
 tools.forEach(([n])=>I('#tool-'+n,()=>choose(n)))
 presets.forEach(([n])=>I('#ex-'+n,()=>{drawing.load(examples[n](),n);choose('pencil')}))
 $('#tool-'+tool).classList.add('on')
 if(db)stats()
 else $('#counts').textContent=tr('Coğrafi dizin yükleniyor…','Loading shape index…')
}
translate()
function choose(n){
 tool=n;drawing.choose(n)
 for(const b of $$('#tools button')){b.classList.toggle('on',b.id==='tool-'+n);b.setAttribute('aria-pressed',String(b.id==='tool-'+n))}
}
function sketchState(s){
 $('#undo').disabled=!s.undo;$('#redo').disabled=!s.redo;$('#clear').disabled=s.empty
 $('#pad').classList.toggle('empty',s.empty);$('#exampleTag').hidden=!s.example
 for(const el of $$('#exTools button'))el.classList.toggle('on',el.id==='ex-'+s.example)
}
const drawing=sketch($('#drawing'),sketchState)
drawing.load(examples.heart(),'heart')
const map=atlas({lang:()=>lang,icon,onPick:m=>pickReal(m.id)})
I('#undo',()=>drawing.undo());I('#redo',()=>drawing.redo());I('#clear',()=>{drawing.clear();choose('pencil')})
I('#turn',()=>drawing.transform(Math.PI/12));I('#larger',()=>{if(drawing.transform(0,1.13)===false)notice(tr('Şekil alanın sınırına ulaştı.','Shape reached the edge.'))})
I('#smaller',()=>drawing.transform(0,.88))
$('#width').oninput=e=>drawing.width(e.target.value);$('#correct').onchange=e=>drawing.correct(e.target.checked)
I('#pen',()=>$('#settings').hidden=!$('#settings').hidden)
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#pen,#settings'))$('#settings').hidden=true})
I('#upload',()=>$('#file').click())
$('#file').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 try{const p=await importShape(file);drawing.load(p);choose('pencil');notice(tr('Dış hat çıkarıldı. Aramadan önce çizgiyi kontrol et.','Outline extracted. Check the drawing before searching.'))}
 catch{notice(tr('Belirgin bir siluet kullan. PNG, JPEG veya WebP, en fazla 12 MB.','Choose a clear silhouette. PNG, JPEG or WebP, up to 12 MB.'))}
 e.target.value=''
}
document.addEventListener('keydown',e=>{
 if($('#modal').open)return
 if(e.key==='Escape'&&last)return edit()
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!last){e.preventDefault();if(e.shiftKey)drawing.redo();else drawing.undo()}
})
I('#fullscreen',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notice(tr('Tam ekran bu tarayıcıda desteklenmiyor.','Full screen unavailable in this browser.'))}})
function stats(){
 $('#counts').textContent=nums(db.n)+tr(' coğrafi kayıt  ·  81 il  ·  Kapsam ve kaynaklar',' features  ·  81 Turkish provinces  ·  Coverage & sources')
}
function start(){
 worker=new Worker('worker.mjs',{type:'module'})
 loaded=new Promise((ok,fail)=>{
  worker.onerror=()=>fail(Error('worker'))
  worker.onmessage=e=>{
   const m=e.data
   if(m.type==='failed')return fail(Error(m.error))
   if(m.type==='ready'){
    db=m;map.marks=db.marks;stats();ok()
    if(location.hash.startsWith('#place='))openSaved(location.hash.slice(7))
   }else if(m.seq===seq){
    if(m.type==='error'){busy(false);notice(tr('Çizimi kontrol edip tekrar dene.','Check the sketch and try again.'));return}
    if(m.type==='get')job?.(m.entries)
    if(m.type==='results')present(m)
   }
  }
 }).catch(()=>{failed=true;$('#counts').textContent=tr('Dizin açılamadı. Yenilemek için dokun.','Index unavailable. Tap to reload.');busy(false)})
}
start()
const fetchRecords=(keys,fn)=>{job=fn;worker.postMessage({type:'get',seq:++seq,keys})}
function pickReal(id){
 fetchRecords([id],([r])=>{
  if(!r)return
  drawing.load(fit(projected(r)),r.id);choose('pencil');filters=defaults();summary()
  $('#editor').scrollIntoView({block:'center',behavior:'smooth'});notice(r.name+tr(' · Gerçek harita konturu çizime aktarıldı.',' · Real map outline added to the canvas.'))
 })
}
async function geolocate(){
 if(pos)return pos
 if(!navigator.geolocation)throw Error('geo')
 const p=await new Promise((ok,fail)=>navigator.geolocation.getCurrentPosition(ok,fail,{timeout:12000,maximumAge:120000}))
 pos=[p.coords.longitude,p.coords.latitude];map.location=pos;return pos
}
const geoFail=()=>notice(tr('Konum alınamadı. Tarayıcı iznini kontrol et veya haritada bölge seç.','Location unavailable. Check permission or select an area on the map.'))
I('#locate',()=>geolocate().then(p=>{map.locate(p);if(last)detail()}).catch(geoFail))
function summary(){
 const a={TR:'Türkiye',country:country(filters.country),all:tr('Tüm dünya','Worldwide'),near:tr('Yakınımda','Nearby'),box:tr('Harita alanı','Map area')}
 $('#areaLabel').textContent=filters.city||a[filters.scope]||a.all
 const f=filters
 let count=[f.min,f.max,f.cat,f.type,!f.rotate,f.mirror,f.high,f.mode!=='all'].filter(Boolean).length
 $('#activeFilters').textContent=count?'('+count+')':''
 $('#find span').textContent=({route:tr('Rota oluştur','Create route'),surprise:tr('Sürpriz eşleşme','Surprise me'),exact:tr('Birebir eşleşme','Exact search')})[f.mode]||tr('Dünyada Bul','Find on Earth')
}
const option=(v,l,x)=>'<option value="'+esc(v)+'" '+(v===x?'selected':'')+'>'+esc(l)+'</option>'
const select=(id,options,x)=>'<select id="'+id+'" aria-label="'+({category:tr('Kategori','Category'),mode:tr('Arama modu','Search mode'),natural:tr('Oluşum türü','Feature type'),travelMode:tr('Ulaşım','Transport'),countries:tr('Ülke','Country'),cities:tr('Şehir','City')})[id]+'">'+options.map(([v,l])=>option(v,l,x)).join('')+'</select>'
const checkbox=(id,text,checked)=>'<label><input type="checkbox" id="'+id+'" '+(checked?'checked':'')+'>'+text+'</label>'
const controls=()=>'<div class="between"><button class="action" id="reset">'+tr('Sıfırla','Reset')+'</button><button class="primary" id="apply">'+tr('Uygula','Apply')+'</button></div>'
function areaDialog(){
 let f={...filters}
 const places=Object.keys(db.counts).sort((a,b)=>country(a).localeCompare(country(b),lang))
 const rows=[['all','globe',tr('Tüm dünya','Worldwide'),tr('Dizindeki tüm bölgelere bak','Search every indexed region')],['TR','map-pin','Türkiye',tr('81 ilden seçilmiş kayıtlar','Samples from 81 provinces')],['country','map',tr('Ülke ve şehir','Country and city'),''],['near','locate-fixed',tr('Yakınımda bul','Find nearby'),tr('Konum izninle çalışır','Requires location permission')],['box','scan',tr('Haritada seç','Select on map'),tr('Görünen harita alanını kullan','Use the visible map area')]]
 function draw(){
  dialog(tr('Arama alanı','Search area'),rows.map(([k,ic,t,desc])=>'<button data-scope="'+k+'" class="pick '+(f.scope===k?'on':'')+'">'+icon(ic)+'<span>'+t+'<small>'+desc+'</small></span></button>').join('')+
  (f.scope==='country'?'<label>'+tr('Ülke','Country')+select('countries',places.map(c=>[c,country(c)+' ('+db.counts[c]+')']),f.country)+'</label>':'')+
  (['country','TR'].includes(f.scope)?'<label>'+tr('Şehir / il','City / province')+select('cities',[['',tr('Tümü','All')],...(db.cities[f.scope==='TR'?'TR':f.country]||[]).sort((a,b)=>a.localeCompare(b,lang)).map(c=>[c,c])],f.city)+'</label>':'')+
  (f.scope==='near'?'<label>'+tr('Yarıçap (km)','Radius (km)')+'<input id="radius" min="1" max="5000" type="number" value="'+f.radius+'"></label>':'')+controls())
  for(let btn of $$('[data-scope]'))btn.onclick=()=>{
   f.scope=btn.dataset.scope;f.city='';f.country=f.scope==='country'?'TR':''
   if(f.scope==='box'){
    close();if(last)edit()
    if(map.layer==='globe')map.setLayer('map')
    $('#useBounds').hidden=false;$('#view').scrollIntoView({block:'center',behavior:'smooth'});return
   }
   draw()
  }
  if($('#countries'))$('#countries').onchange=e=>{f.country=e.target.value;f.city='';draw()}
  I('#reset',()=>{Object.assign(filters,{scope:'all',country:'',city:'',bounds:null});close();summary()})
  I('#apply',()=>{
   if($('#radius')){if(!$('#radius').value||!$('#radius').reportValidity())return;f.radius=+$('#radius').value}
   f.city=$('#cities')?.value||'';filters=f;close();summary()
  })
 }
 draw()
}
I('#useView',()=>{
 if(map.layer==='globe')return map.setLayer('map')
 Object.assign(filters,{scope:'box',bounds:map.bounds(),city:'',country:''});summary()
 $('#useBounds').hidden=true;$('#editor').scrollIntoView({block:'center',behavior:'smooth'})
})
function filterDialog(){
 const f=filters
 const modes=[['all',tr('Dünyayı tara','Search index')],['exact',tr('Birebir · %98 ve üzeri','Exact · 98% or more')],['route',tr('Rota oluştur','Create a route')],['surprise',tr('Sürpriz eşleşme','Surprise match')]]
 const travel=[['walking',tr('Yürüyüş','Walking')],['bicycling',tr('Bisiklet','Cycling')],['driving',tr('Otomobil','Driving')]]
 const nature=[['',tr('Tüm oluşumlar','All features')],['natural',tr('Doğal','Natural')],['built',tr('İnsan yapımı','Built')]]
 dialog(tr('Arama filtreleri','Search filters'),
 '<h3>'+tr('Arama modu','Search mode')+'</h3>'+select('mode',modes,f.mode)+
 '<div id="travel"><label>'+tr('Ulaşım','Transport')+select('travelMode',travel,f.travel)+'</label><p>'+tr('Uygun etiketli yol parçaları aranır. Rotayı sonuçtan hesaplayabilirsin.','Search roads with compatible tags. Calculate a route from the result.')+'</p></div>'+
 '<div id="kind"><h3>'+tr('Kategori','Category')+'</h3>'+select('category',[['',tr('Otomatik · tüm kategoriler','Auto · all categories')],...Object.keys(labels).map(k=>[k,cat(k)+' ('+nums(k==='sat'?db.sat:db.cats[k]||0)+')'])],f.cat)+
 '<label>'+select('natural',nature,f.type)+'</label></div>'+
 '<h3>'+tr('Uzunluk veya çevre (km)','Length or perimeter (km)')+'</h3><div class="field">'+['min','max'].map((s,i)=>'<label>'+tr(i?'En çok':'En az',i?'Maximum':'Minimum')+'<input type="number" id="'+s+'" min="0" step="any" value="'+(f[s]||'')+'" placeholder="'+(i?'∞':'0')+'"></label>').join('')+'</div>'+
 checkbox('rotate',tr('Döndürmeye izin ver','Allow rotation'),f.rotate)+checkbox('mirror',tr('Aynalanmış şekilleri dahil et','Include reflected shapes'),f.mirror)+checkbox('high',tr('Yalnızca yüksek benzerlik · %90+','Only close matches · 90%+'),f.high)+
 '<p>'+tr('Arama yalnızca dizindeki şekilleri tarar. Her şehirde her kategoriden örnek bulunmayabilir.','Only indexed shapes are searched. Some cities have limited category coverage.')+'</p>'+controls())
 function modesUI(){$('#travel').hidden=$('#mode').value!=='route';$('#kind').hidden=!$('#travel').hidden}
 $('#mode').onchange=modesUI;modesUI()
 I('#reset',()=>{filters=defaults();close();summary()})
 I('#apply',()=>{
  for(let el of [$('#min'),$('#max')])if(!el.reportValidity())return
  if(+$('#max').value&&+$('#min').value>+$('#max').value){
   $('#max').setCustomValidity(tr('En yüksek değer, en düşükten küçük olamaz.','Maximum must be greater than minimum.'))
   $('#max').reportValidity();$('#max').setCustomValidity('');return
  }
  let route=$('#mode').value==='route'
  Object.assign(f,{mode:$('#mode').value,travel:$('#travelMode').value,cat:route?'':$('#category').value,type:route?'':$('#natural').value,min:+$('#min').value,max:+$('#max').value,high:$('#high').checked,rotate:$('#rotate').checked,mirror:$('#mirror').checked})
  close();summary()
 })
}
async function ready(){await loaded;if(failed){notice(tr('Veri yüklenemedi. Sayfayı yenile.','Data could not be loaded. Reload to retry.'));return false}return true}
I('#area',async()=>{if(await ready())areaDialog()})
I('#filter',async()=>{if(await ready())filterDialog()})
function busy(v){
 $('#find').disabled=v
 $('#progress').textContent=v?(db?tr('Şekiller karşılaştırılıyor…','Matching shapes…'):tr('Coğrafi dizin yükleniyor…','Loading shape index…')):''
}
async function run(){
 if(!drawing.paths.length)return notice(tr('Önce bir şekil çiz veya bir örnek seç.','First draw a shape or try an example.'))
 busy(true)
 if(!await ready())return
 if(filters.scope==='near'){
  try{await geolocate()}catch{busy(false);geoFail();return}
 }
 strokes=drawing.paths
 worker.postMessage({seq:++seq,type:'search',paths:strokes,filters,pos})
}
I('#find',run)
function edit(){
 last=null;otherResult=null;seq++;busy(false)
 $('#editor').hidden=false;$('#results').hidden=true;$('#detail').hidden=true;$('#compare').hidden=true
 document.body.classList.remove('matches');$('#useBounds').hidden=true;$('[data-layer="globe"]').hidden=false
 map.deselect()
 if(location.hash)history.replaceState(null,'',location.pathname+location.search)
 window.scrollTo(0,0)
}
I('#home',edit)
function thumbnail(paths){
 return '<svg class="miniature" viewBox="0 0 62 62" aria-hidden="true">'+fit(paths,480,480).map(p=>'<polyline points="'+p.map(([x,y])=>[(x/10+1).toFixed(1),(y/10+14).toFixed(1)].join(',')).join(' ')+'"/>').join('')+'</svg>'
}
function rowButton({row:r,match:m},i){
 return '<button class="item" data-result="'+i+'"><span class="thumb">'+thumbnail(projected(r))+'</span><span class="text"><strong>'+esc(r.name)+'</strong><small>'+esc([cat(r.sat?'sat':r.cat),place(r)].join(' · '))+'</small></span>'+(m?'<span class="score">'+pc(m.score)+'</span>':icon('map-pin'))+'</button>'
}
function present(data){
 busy(false)
 if(!data.items.length){
  let subtitle=data.threshold&&data.count?tr('Seçtiğin eşik karşılanmadı.','No result reached your threshold.'):tr('Dizinde bu filtrelerle kayıt bulunmuyor.','No indexed feature fits these filters.')
  dialog(tr('Eşleşme bulunamadı','No matches'),'<p>'+subtitle+' '+nums(data.count)+tr(' aday tarandı.',' candidates searched.')+'</p><div class="between"><button class="action" id="adjust">'+tr('Filtreleri düzenle','Edit filters')+'</button><button id="any" class="primary">'+tr('Tümünü tara','Search all')+'</button></div>')
  I('#any',()=>{close();filters=defaults();summary();run()});I('#adjust',filterDialog);return
 }
 items=data.items;last=data;selected=0;otherResult=null
 if(filters.mode==='surprise'&&!data.browse){
  const eligible=items.filter(x=>x.match.score>=Math.max(70,items[0].match.score-10))
  selected=Math.floor(Math.random()*Math.max(1,eligible.length))
 }
 $('#editor').hidden=true;$('#results').hidden=false;$('#detail').hidden=false
 document.body.classList.add('matches');$('#useBounds').hidden=true;$('[data-layer="globe"]').hidden=true
 renderList();show(selected);window.scrollTo(0,0)
}
function renderList(){
 const weak=!last.browse&&items.every(x=>x.match.score<70)
 const heading=last.browse?tr('Keşfet','Explore'):tr('Eşleşmeler','Matches')+' · '+items.length
 $('#results').innerHTML='<div class="resTop"><div class="preview">'+(last.browse?'':thumbnail(strokes))+'<button class="action" id="edit">'+icon('pencil')+tr('Çizimi düzenle','Edit drawing')+'</button>'+buttons('retry','sliders-horizontal',tr('Filtreleri değiştir','Change filters'))+'</div><div class="titleLine"><h2>'+heading+'</h2>'+
 (last.browse?'':'<span class="sub">'+nums(last.count)+tr(' aday',' candidates')+' · '+last.duration+' ms</span>')+'</div>'+
 (weak?'<div class="warn">'+tr('Yakın eşleşme yok. En yakın çizgiler %70’in altında.','No close match. The nearest results scored below 70%.')+'</div>':'')+
 (!last.browse&&filters.scope==='near'?'<span class="sub">'+tr('5 puanlık benzerlik dilimlerinde yakından uzağa.','Nearest first within five-point score bands.')+'</span>':'')+
 '</div><div class="resultsList">'+items.map(rowButton).join('')+'</div>'
 I('#edit',edit);I('#retry',()=>{edit();filterDialog()})
 for(const el of $$('#results [data-result]'))el.onclick=()=>{show(+el.dataset.result);if(innerWidth<=900)window.scrollTo({top:0,behavior:'smooth'})}
}
function show(i,override=null){
 selected=i;otherResult=override
 const entry=override||items[i]
 mode='overlay';opacity=.88
 for(let btn of $$('#results .item'))btn.classList.toggle('current',+btn.dataset.result===i)
 $('#compare').hidden=!entry.match
 compareBar();detail();map.select(entry.row,entry.match)
}
function compareBar(){
 $('#compare').innerHTML='<div class="seg">'+[['overlay',tr('Üst üste','Overlay')],['side',tr('Yan yana','Side by side')],['diff',tr('Farklar','Difference')]].map(([k,l])=>'<button data-compare="'+k+'" class="'+(mode===k?'on':'')+'">'+l+'</button>').join('')+'</div><label><span>'+tr('Opaklık','Opacity')+'</span><input aria-label="'+tr('Çizim opaklığı','Sketch opacity')+'" id="alpha" type="range" min="0" max="1" step=".01" value="'+opacity+'"></label>'
 for(let btn of $$('[data-compare]'))btn.onclick=()=>{mode=btn.dataset.compare;compareBar();detail();map.compare(mode,opacity)}
 $('#alpha').oninput=e=>{opacity=+e.target.value;map.compare(mode,opacity)}
}
function scaleFactor(m,r){
 const src=strokes.flat(),a=m.aligned.flat()
 let sum=0,d=0
 for(let i=1;i<a.length&&i<src.length;i++){
  sum+=distance(a[i],a[i-1]);d+=Math.hypot(src[i][0]-src[i-1][0],src[i][1]-src[i-1][1])
 }
 return d?km(sum/d):'—'
}
const marker=(c,s)=>'<span style="--col:'+c+'">'+s+'</span>'
function detail(){
 const {row:r,match:m}=otherResult||items[selected]
 const route=!last.browse&&filters.mode==='route',urls=maps(r,route?filters.travel:null)
 const saveTitle=saved.has(r.id)?tr('Favorilerden kaldır','Unsave'):tr('Favorilere ekle','Save')
 const source=r.source==='OSM'?'© OpenStreetMap contributors':r.source==='NE'?'Natural Earth':r.source
 const real=marker('#35f9d3',tr('Harita','Map'))
 let legend=mode==='diff'?real+marker('#b8ff5e','≤ 1.5%')+marker('#ffb64e','1.5–4.5%')+marker('#ff5967','> 4.5%'):marker('#ffd05b',tr('Çizim','Sketch'))+real
 const info=[cat(r.sat?'sat':r.cat),place(r),km(r.length),pos?km(distance(r.center,pos))+tr(' uzakta',' away'):''].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join('')
 $('#detail').innerHTML='<div class="titleLine"><h2>'+esc(r.name)+'</h2>'+(m?'<button id="explain" class="score">'+pc(m.score)+' '+icon('info')+'</button>':'')+'</div>'+
 '<div class="detailMeta">'+info+'<button id="copy" title="'+tr('Koordinatı kopyala','Copy coordinates')+'">'+urls.pin.replace(',',', ')+icon('copy')+'</button>'+link(r.url,esc(source))+link(urls.sat,tr('Uydu görüntüsü','Satellite view'))+(!pos?'<button id="distTo">'+icon('locate')+tr('Uzaklığı bul','Get distance')+'</button>':'')+'</div>'+
 (m?'<div class="legend">'+legend+'<button id="scoreDetail">'+band(m.score)+' · '+nums(m.angle,1)+'°'+(m.mirror?tr(' · ayna',' · mirrored'):'')+' · '+scaleFactor(m,r)+'/px</button></div>':'')+
 '<div class="row">'+link(urls.search,icon('map-pin')+tr('Google Maps’te aç','Google Maps'),'primary action')+
 link(urls.directions,icon('navigation')+tr('Yol tarifi','Directions'),'action')+
 (route?'<button id="buildRoute" class="action">'+icon('route')+(otherResult?tr('İlk çizgi','Original'):tr('Rotayı hesapla','Calculate route'))+'</button>':'')+
 buttons('save','bookmark',saveTitle,'iconBtn '+(saved.has(r.id)?'on':''))+buttons('share','share-2',tr('Paylaş','Share'))+buttons('trace','pencil',tr('Bu hatla çiz','Use outline'))+
 (innerWidth<=900?buttons('mobileEdit','undo-2',tr('Çizime dön','Back to drawing')):'')+'</div>'+
 (route?'<div class="sub">'+(otherResult?tr('OSRM rotası yeniden puanlandı.','OSRM route rescored.'):tr('Etiketlere göre aday yol.','Candidate based on access tags.'))+' '+tr('Güncel erişimi kontrol et. Google güzergâhı değiştirebilir.','Check current access. Google may change the route.')+' '+link('https://www.openstreetmap.org/fixthemap',tr('Haritayı düzelt','Fix the map'))+'</div>':'')+
 (r.sat?'<div class="sub">'+tr('Uydu konturu · referans alan örtüşmesi ','Satellite contour · reference IoU ')+pc(100*r.iou)+'</div>':'')
 if(m){I('#scoreDetail',()=>explain(m,r));I('#explain',()=>explain(m,r))}
 if(!pos)I('#distTo',()=>geolocate().then(()=>detail()).catch(geoFail))
 I('#copy',()=>copy(urls.pin))
 I('#save',()=>{saved.has(r.id)?saved.delete(r.id):saved.add(r.id)
  try{localStorage.setItem('d2e.saved',JSON.stringify([...saved]));notice(saved.has(r.id)?tr('Favorilere eklendi.','Saved.'):tr('Favorilerden çıkarıldı.','Removed.'))}
  catch{notice(tr('Favoriler bu oturumda tutulacak.','Saved for this session.'))}
  detail()
 })
 I('#share',async()=>{
  const url=location.origin+location.pathname+'#place='+encodeURIComponent(r.id)
  if(navigator.share)try{await navigator.share({title:'Draw2Earth · '+r.name,url});return}catch(e){if(e.name==='AbortError')return}
  copy(url)
 })
 I('#trace',()=>{drawing.load(fit(projected(r)),r.id);choose('pencil');edit()})
 if($('#mobileEdit'))I('#mobileEdit',edit)
 if(route)I('#buildRoute',()=>otherResult?show(selected):routeDialog(r))
}
async function copy(t){
 try{await navigator.clipboard.writeText(t);notice(tr('Kopyalandı.','Copied.'))}
 catch{dialog(tr('Kopyala','Copy'),'<input type="text" readonly value="'+esc(t)+'">');$('#inside input').select()}
}
function explain(m,r){
 dialog(pc(m.score)+' · '+band(m.score),'<p>'+tr('Puan, iki şeklin hizalandıktan sonraki geometrik benzerliğidir. Bir yerin doğru tahmin edilme olasılığını göstermez.','The score measures geometric resemblance after alignment. It does not predict the probability of a correct location.')+'</p><h3>'+tr('Çizim ve harita','Sketch and map')+'</h3><p>'+
 tr('Ortalama çift yönlü uzaklık ','Mean bidirectional distance ')+pc(m.chamfer)+' · '+tr('En büyük uzaklık ','Maximum distance ')+pc(m.hausdorff)+' · '+tr('95. yüzdelik ','95th percentile ')+pc(m.h95)+'. '+tr('Bu değerler, harita şeklinin sınır kutusunun köşegenine göre hesaplanır. Farklar görünümünde yeşil en yakın, kırmızı en uzak kesimlerdir.','Distances are relative to the shape’s bounding-box diagonal. Green marks the closest and red the farthest segments.')+'</p><p>'+
 tr('Dönüş ','Rotation ')+nums(m.angle,1)+'° · '+tr('Yansıma ','Mirror ')+(m.mirror?tr('var','yes'):tr('yok','no'))+' · '+scaleFactor(m,r)+tr(' (çizim birimi başına).',' per drawing unit.')+'</p>'+
 '<p>'+tr('Uzaklıklar büyüdükçe puan azalır. 98+ neredeyse birebir, 95+ olağanüstü, 90+ çok yüksek, 80+ yüksek, 70+ kısmi benzerliktir. Haritadaki çizgiler sadeleştirildiği için konum ve uzunluk yaklaşık değerlerdir.','Scores decay with geometric distance. 98+ almost identical, 95+ exceptional, 90+ very high, 80+ high, 70+ partial. Simplified geometries yield approximate positions and lengths.')+'</p>')
}
function routeDialog(row){
 const name={walking:tr('Yürüyüş','Walking'),driving:tr('Otomobil','Driving'),bicycling:tr('Bisiklet','Cycling')}[filters.travel]
 dialog(name+' · '+tr('Rota oluştur','Create route'),'<p>'+tr('Seçilen yolun başlangıcı, sonu ve ara noktaları rota hesabı için FOSSGIS sunucusuna gönderilecek. Sunucu istekleri kaydeder. Çizimin ve mevcut konumun gönderilmez.','The selected road’s start, end and intermediate coordinates will be sent to FOSSGIS for routing. The service logs requests. Your sketch and current position stay local.')+'</p><p>'+link('https://routing.openstreetmap.de/about.html','OSRM · FOSSGIS')+' · '+link('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors')+'</p><button class="primary" id="calculate">'+tr('Rotayı hesapla ve karşılaştır','Calculate and compare')+'</button>')
 I('#calculate',async()=>{
  if(Date.now()-routeTime<1500)return
  routeTime=Date.now()
  const turn=seq,idx=selected
  const el=$('#calculate');el.disabled=true;el.textContent=tr('Rota hesaplanıyor…','Calculating route…')
  const profile={walking:'foot',driving:'car',bicycling:'bike'}[filters.travel]
  try{
   const p=row.paths[0],n=Math.min(8,p.length-1)
   const points=Array.from({length:n+1},(_,i)=>p[Math.round(i*(p.length-1)/n)].map(x=>x.toFixed(6)).join(',')).join(';')
   const u='https://routing.openstreetmap.de/routed-'+profile+'/route/v1/driving/'+points+'?overview=full&geometries=geojson&steps=false'
   const res=await fetch(u,{signal:AbortSignal.timeout(12500)})
   if(!res.ok)throw Error('network')
   const body=await res.json(),raw=body.routes?.[0],coords=raw?.geometry?.coordinates
   if(body.code!=='Ok'||!Array.isArray(coords)||coords.length<2||!coords.every(c=>c.length===2&&c.every(Number.isFinite)))throw Error('route')
   const step=Math.max(1,Math.ceil(coords.length/900))
   const r={...row,paths:[coords.filter((v,i)=>i%step===0||i===coords.length-1)],source:'OSRM · © OpenStreetMap contributors',url:'https://routing.openstreetmap.de/about.html'}
   Object.assign(r,metadata(r));r.length=raw.distance/1000
   const {search,makeIndex}=await import('./engine.mjs')
   const m=search(strokes,[r],makeIndex([r]),filters)[0]
   if(!m)throw Error('empty')
   if(turn===seq&&idx===selected&&$('#modal').open&&el.isConnected){close();show(idx,{row:r,match:m})}
  }catch{
   if(el.isConnected){close();notice(tr('Rota doğrulanamadı. Aday çizgi gösteriliyor. Google Maps’te yol tarifini kontrol et.','Routing unavailable. The candidate remains visible. Review directions on Google Maps.'))}
  }
 })
}
function openSaved(id){
 fetchRecords([id],entries=>{
  if(!entries.length)return notice(tr('Kayıt bu dizinde yok.','This feature is unavailable.'))
  present({browse:true,items:entries.map(row=>({row}))})
 })
}
I('#favorites',async()=>{
 if(!await ready())return
 fetchRecords([...saved],entries=>{
  dialog(tr('Favoriler','Saved places'),entries.length?entries.map((row,i)=>rowButton({row},i)).join(''):'<p>'+tr('Henüz kayıt yok. Bir sonuçta yer imi simgesine dokunarak buraya ekle.','Nothing here yet. Select the bookmark on a result to save it here.')+'</p>')
  for(const el of $$('#inside .item'))el.onclick=()=>{close();openSaved(entries[+el.dataset.result].id)}
 })
})
I('#help',()=>dialog(tr('Nasıl çalışır?','How it works'),
 '<h3>'+tr('Bir şekil çiz','Draw a shape')+'</h3><p>'+tr('İlk çizgin örneğin yerini alır. Birden fazla çizgi ekleyebilirsin. Eğri aracında başlangıçtan bitişe sürükle. Bir görsel yüklersen en belirgin dış hatlar cihazında çıkarılır.','Your first stroke replaces the example. Add more strokes, drag a curve or import a high contrast silhouette. Image outlines are extracted on your device.')+'</p>'+
 '<h3>'+tr('Dünyada Bul','Find on Earth')+'</h3><p>'+tr('Öğrenilmiş şekil özellikleriyle adaylar daraltılır. Dönüş ve konum ayarlandıktan sonra çizgiler arasındaki uzaklıklar ölçülür. Otomatik modda bütün kategoriler yarışır. Haritadaki konum etiketlerinden gerçek bir konturu da deneyebilirsin.','Learned geometric features narrow the candidates. The engine aligns and compares outlines by distance. Auto mode searches all categories. Try an actual outline from a label on the globe.')+'</p>'+
 '<h3>'+tr('Sonucu incele','Inspect the result')+'</h3><p>'+tr('Sarı çizgi sana, turkuaz çizgi haritaya ait. Puana dokunarak ayrıntıları gör. Uydu katmanı geniş alanlar için düşük çözünürlüklü bir mozaiktir. Bir göl ya da adanın merkezine karadan ulaşılamayabilir. Yol tarifini ve izinleri yerinde kontrol et.','Your line is yellow and the map outline is turquoise. Tap the score to see details. Satellite mode uses a coarse mosaic. Lake or island centres may be inaccessible by land. Check directions and access locally.')+'</p>'+
 '<h3>'+tr('Gizlilik','Privacy')+'</h3><p>'+tr('Çizimler ve görseller cihazda işlenir. Favorilere yalnızca yer kimliği kaydedilir. Paylaşım bağlantısı çizimi içermez ve site erişimi gerektirir. Harita karoları görünür bölge için OpenStreetMap’ten yüklenir. Rota hesabı isteğe bağlıdır.','Sketches and images stay on device. Bookmarks save only a place ID. Sharing sends a link to the feature without your sketch and requires site access. The map requests visible tiles from OpenStreetMap. Routing is optional.')+'</p><button class="action" id="sources">'+tr('Kapsam ve kaynaklar','Coverage and sources')+'</button>'))
$('#inside').addEventListener('click',e=>{if(e.target.closest('#sources'))coverage()})
async function coverage(){
 if(failed)return location.reload()
 if(!await ready())return
 const osm=link('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors')
 dialog(tr('Dizin ve kaynaklar','Index and sources'),
 '<h3>'+nums(db.n)+tr(' coğrafi kayıt',' geographic features')+'</h3>'+
 '<p>'+tr('Dünya araması kayıtlı örnekleri kapsar. Türkiye’de 81 ilin her birinden örnek vardır. Şehir alanı il veya en yakın yerleşimi gösterebilir. Her yol, bina ve göl dizinde bulunmaz. Aynı sınır birden fazla kategoride bulunabilir.','World search covers the indexed sample, including examples from 81 Turkish provinces. The city may indicate a province or nearest settlement. Not every feature is indexed. Some outlines occur in different categories.')+'</p>'+
 '<p>'+link('https://www.naturalearthdata.com/about/terms-of-use/','Natural Earth')+' · '+nums(db.world)+tr(' genelleştirilmiş çizgi ve alan.',' generalized lines and regions.')+'</p>'+
 '<p>'+osm+' · '+nums(db.osm)+tr(' kayıt. Türkiye, Galešnjak ve Bourtange.',' features from Türkiye, Galešnjak and Bourtange.')+' '+link('https://opendatacommons.org/licenses/odbl/1-0/','ODbL 1.0')+' · <a href="turkey.json" download>'+tr('Veriyi indir','Download data')+'</a></p>'+
 '<p>'+link('https://github.com/vasturiano/three-globe/tree/master/example/img','three-globe')+' · '+link('three-globe-LICENSE.txt','MIT')+' · '+tr('Renk sınıflandırıcısıyla 56 büyük göl bölgesi incelendi.','A colour classifier examined 56 large lake regions.')+' '+nums(db.sat)+tr(' göl konturu en az %63 alan örtüşmesi ve 90 piksel koşulunu geçti. Canlı uydu taraması yapılmaz.',' outlines reached 63% intersection over union and 90 pixels. No live satellite scan.')+'</p>'+
 '<h3>'+tr('Doğrulama','Validation')+'</h3><p>'+tr('Gerçek 60 şekille sentetik testte kaynak şekil, bozulma olmadan 60 kez, ±4 piksel gürültüde 56 kez, ±12 piksel gürültüde 42 kez ilk sıradaydı. Bu bir kullanıcı çalışması değildir.','In synthetic tests of 60 real shapes the source ranked first 60 times without noise, 56 times at ±4 px and 42 times at ±12 px. This is a simulation, not a user study.')+'</p>'+
 '<p>'+link('lucide.txt','Lucide')+' · '+link('manrope.txt','Manrope')+' · '+link('https://routing.openstreetmap.de/about.html','FOSSGIS / OSRM')+'</p>')
}
I('#coverage',coverage)
I('#language',()=>{
 lang=tr('en','tr')
 try{localStorage.setItem('d2e.lang',lang)}catch{}
 translate();summary();map.refresh()
 if(last){renderList();compareBar();detail();for(const b of $$('#results .item'))b.classList.toggle('current',+b.dataset.result===selected)}
})
window.addEventListener('hashchange',()=>{if(db&&location.hash.startsWith('#place='))openSaved(location.hash.slice(7))})

