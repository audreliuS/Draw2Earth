# Draw2Earth

**[Draw2Earth · Web / iPhone / Android](https://audrelius.github.io/Draw2Earth/)** · **[Windows x64 · İndir / Download](https://github.com/audreliuS/Draw2Earth/releases/latest)** · [Web kurulumu](#web-sürümü) · [Windows build](#windows-build)

Open the **Draw2Earth-Setup-…-x64.exe** asset on the Releases page. The installer adds a desktop shortcut and includes Electron, the app and the geographic index. No Python or local server is required on Windows. The package is unsigned. Verify its SHA-256 against the release before installation.

**Sketch a shape. Find places on Earth with a similar outline.**

A Turkish and English web and Windows app for matching sketches against 15,330 indexed features, with geometry overlays, an interactive globe and Google Maps directions. The search runs locally in a web worker. No API key is needed to run the included sample. This is a curated index with detailed coverage in Türkiye.

**iPhone and iPad** — Open [Draw2Earth](https://audrelius.github.io/Draw2Earth/) in Safari, choose Share → Add to Home Screen, enable Open as Web App if shown and tap Add. Launch the icon once while online. A green dot on the download button confirms offline search is ready. Map tiles and directions require a connection.

**Web quick start** — Run `python -m http.server 8000 --bind 127.0.0.1 --directory dist` from the repository root and open [localhost](http://127.0.0.1:8000/). Run `node --test tests/*.test.mjs database/load.test.mjs` with Node.js 22 or newer.

[MIT · Code](LICENSE) · [Data and asset notices](NOTICE.md) · [Geometry engine](engine.md) · [Optional PostGIS setup](database/README.md)

## Türkçe

Bir şekil çizip coğrafi olarak benzeyen çizgileri bulmak için tarayıcı uygulaması. Türkçe ve İngilizce arayüz içerir. Uygulama kodu, çevrimdışı üretilen arama dizini ve coğrafi veri kesiti bu paketin içindedir. Çalıştırmak için gizli anahtara, bulut hesabına veya ücretli harita altyapısına ihtiyaç yoktur.

## Telefona kurulum

1. [Draw2Earth’i açın](https://audrelius.github.io/Draw2Earth/). iPhone veya iPad’de Safari’nin **Paylaş → Ana Ekrana Ekle** seçeneğini kullanın. Görünüyorsa **Web Uygulaması Olarak Aç** seçeneğini açıp **Ekle** düğmesine dokunun. Android’de Chrome menüsündeki **Uygulamayı yükle** veya **Ana ekrana ekle** seçeneğini kullanın.
2. İlk kez ana ekrandaki simgeyle internete bağlıyken açın. Üstteki indirme simgesinde yeşil nokta belirdiğinde çizim, küre ve 15.330 kayıt içinde arama çevrimdışı çalışır. Yaklaşık 24 MB depolama gerekir. Ayrıntılı harita ve yol tarifleri için internet gerekir.
3. Tarayıcı verilerini temizlerseniz veya telefon yer açmak için verileri silerse tekrar internete bağlıyken açın. Yeni sürüm hazır olduğunda uygulamayı ve açık Draw2Earth sekmelerini kapatıp tekrar açın.

## Windows 10 ve 11 · 64 bit

1. [Sürümler](https://github.com/audreliuS/Draw2Earth/releases/latest) sayfasındaki **Assets** bölümünden adı `Draw2Earth-Setup-` ile başlayan ve `-x64.exe` ile biten dosyayı indirin.
2. Kurulum dosyası dijital olarak imzalanmamıştır. SmartScreen uyarısı çıkabilir. İndirdiğiniz klasörde PowerShell ile `Get-FileHash .\Draw2Earth-Setup-*-x64.exe -Algorithm SHA256` çalıştırıp sonucu aynı sürümün `SHA256SUMS.txt` dosyasıyla karşılaştırın. Özet dosya bütünlüğünü kontrol eder. Yayıncı kimliğini doğrulamak için kaynağı ayrıca kontrol edin.
3. EXE'yi çift tıklayın. Kurulumdan sonra uygulama kendi penceresinde açılır. Sonraki açılışlarda masaüstündeki veya Başlat menüsündeki Draw2Earth kısayolunu kullanın. Kaldırmak için Windows Ayarları içindeki Uygulamalar bölümüne gidin.

Çizim, görselden şekil çıkarma, yerleşik küre ve 15.330 kayıtta arama çevrimdışı çalışır. Ayrıntılı harita karoları, Google Maps, rota servisi ve güncelleme kontrolü internet kullanır. Konum özelliği Windows izinlerine ve konum hizmetine bağlıdır. Paylaş düğmesi masaüstünde seçilen yerin Google Maps bağlantısını kullanır. Favoriler ve dil tercihi aynı bilgisayarda uygulamaya özgü profilde tutulur.

Açılışta uygulama GitHub Releases üzerinden kararlı sürümleri kontrol eder. Bu sırada GitHub IP adresinizi görebilir. Çizim ve konum bu isteğe eklenmez. Yeni sürümü indirmek ve kurmak için ayrı onaylar alınır. Yeniden başlatma açık çizimi siler. Elle denetlemek için **Ctrl + Shift + U** kullanın. Güncelleme bilgileri ve dosya özeti aynı GitHub deposundan gelir. İnternet yoksa otomatik kontrol sessizce sona erer.

## Windows build

From a clean checkout on Windows x64 with Node.js 24 and npm, run the following commands in PowerShell.

```powershell
npm ci --ignore-scripts
npx --no-install install-electron
npm test
npm run smoke
npm run dist:win
npm run verify:win
```

Use `npm start` for development. The Electron entry point is `desktop/main.cjs`. Its sandboxed renderer loads the bundled app via `d2e://app`. Desktop builds use the same `dist/` files as the web version. No HTTP listener is started. `npm run smoke` runs an offline search in a temporary session. The verifier checks the x64 binary, packaged files, legal notices, update source configuration and SHA-512. It writes `release/SHA256SUMS.txt`. Runtime notices are in `desktop/THIRD-PARTY.txt` and the Electron and Chromium license files distributed with the app.

For a new stable version, update the version and lockfile together with `npm version patch --no-git-tag-version` and review any changes to third-party notices. Push the reviewed changes to main. Run **Publish Windows release** manually under GitHub Actions on main. The workflow builds on a Windows runner, installs the current-user package, follows the desktop shortcut target and runs the offline smoke test. A separate job publishes the tested EXE, blockmap, `latest.yml` and checksums with a new version tag. Forks must change the GitHub owner and repository in `package.json` before distributing builds, or their clients will query the original update feed.

## PWA ve GitHub Pages

`main` dalında web dosyaları değiştiğinde [GitHub Actions](https://github.com/audreliuS/Draw2Earth/actions/workflows/pages.yml) uygulama testlerini çalıştırır, PWA paketini üretir ve Chromium ile WebKit mobil testleri başarılı olursa GitHub Pages’e yayımlar. GitHub Pages ayarında kaynak olarak GitHub Actions seçilir. Windows paketleri ayrı yayımlanır.

Yerelde Node.js 22 veya üstü ve Python 3 kullanın. Çıktı klasörü boş olmalıdır. Yeni bir klasör seçmek için örneğin `node pwa/build.mjs site-v2` çalıştırın.

```bash
node pwa/build.mjs
python -m http.server 8000 --bind 127.0.0.1 --directory _site
```

[Yerel PWA](http://127.0.0.1:8000/) çevrimdışı önbelleği etkinleştirir. Kendi sunucunuzda HTTPS üzerinden yalnızca `_site` içeriğini sunun. Dosya içeriklerini değiştiren otomatik optimizasyonlar önbellek bütünlük kontrolünü engeller. Mobil testi yerelde çalıştırmak için boş bir geliştirme ortamında `npm install --no-save --ignore-scripts --package-lock=false playwright@1.58.2`, `npx playwright install chromium webkit` ve `node pwa/browser-test.cjs` komutlarını kullanın.

## Web sürümü

ZIP dosyasını açın ve bu dosyanın bulunduğu klasörde Python 3 ile çalıştırın.

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Tarayıcıda [yerel uygulamayı](http://127.0.0.1:8000/) açın. ES modülleri ve web worker kullanıldığı için HTML dosyasını çift tıklamak yetmez. Başka bir sunucuda yayınlamak için yalnızca `dist` klasörünü bir HTTPS statik barındırıcısına yükleyin. `.mjs` dosyaları JavaScript içerik türüyle sunulmalıdır. HTTPS konum, pano ve paylaşım API'leri için gereklidir. İlk yüklemede tarayıcıya yaklaşık 24 MiB sıkıştırılmamış veri gelir. Brotli veya gzip kullanılması önerilir. Geometri, model ve dizin aynı sürümden yayımlanmalıdır.

## Kullanım

1. Başlangıç kalbi örnektir. İlk çizginiz örneği değiştirir. Birden çok çizgi, kalem, düz çizgi, eğri, elips, dikdörtgen, üçgen ve silgi kullanılabilir. Eğri için yüksekliği ve genişliği sürükleyerek belirleyin. Görsel düğmesi 12 MB'a kadar PNG, JPEG veya WebP alır. Yüksek kontrastlı, düz zeminli bir siluet seçin. İç detaylar ve fotoğraf gürültüsü dış hattı bozabilir.
2. Arama alanında tüm dünya, Türkiye, ülke ve şehir, yakın çevre ya da o an ekranda görülen harita bölgesi seçilir. Yakındaki kayıtlar için konum izni istenir. Bölge süzmesi şeklin temsili koordinatını kullanır. Uzaklık kuş uçuşudur.
3. Filtrelerde ulaşım, oluşum türü, kategori, minimum ve maksimum çizgi uzunluğu veya çevresi, dönüş ve yansıma ayarlanır. Otomatik seçenek tüm kategorilerde sıralama yapar. Birebir modu en az 98, yüksek benzerlik filtresi en az 90 puan ister. Sürpriz modu, en iyi 20 içinden güçlü ve birbirine yakın bir alternatif seçer. Yakın çevre araması benzerlik dilimlerinde mesafeyi önceliklendirir.
4. Bir sonuca dokunun. Çizim sarı, gerçek kontur turkuazdır. Üst üste, yan yana veya renkli fark görünümünde inceleyin. Puan, hizalama ve kullanılan hata ölçülerini açar. Fark haritası en yakın gerçek çizgiye yerel uzaklığı gösterir. Birim, adayın sınır kutusu köşegeninin yüzdesidir. Boyut yaklaşık uzunluktur. Ölçek, 600 × 340 mantıksal çizim alanında bir birime karşılık gelen yaklaşık mesafedir.
5. Google Maps bağlantısında temsili konumu, uydu simgesinde daha ayrıntılı uydu görünümünü, yol tarifinde navigasyon isteğini açın. Karayla bağlantısı olmayan bir adaya veya göl ortasına yürüyüş ya da araç rotası bulunamayabilir. İşaretler erişim izni veya ziyaret önerisi içermez.
6. Küredeki etiketler gerçek bir harita geometrisini örnek çizim olarak yükler. Aynı geometrinin kendisini bulması bir kullanıcı doğruluk testi sayılmaz. Yıldız ve kalp örnekleri matematiksel olarak çizilir. Bu örneklerin hedef konuma göre özel arama kuralı yoktur.

## Kapsam

| Veri | Kayıt | Kapsam ve sınırlama |
|---|---:|---|
| Natural Earth | 9.864 | Küresel ülke ve idari bölge sınırları, adalar, yollar, nehirler, göller, araziler ve kıyı kesimleri. Bazı sınırlar oldukça genelleştirilmiştir. |
| OpenStreetMap | 5.453 | Türkiye'deki 81 ilden 5.450 örnek, Hırvatistan'da Galešnjak ve Hollanda'da Bourtange için toplam üç ek kayıt. |
| Uydu konturları | 13 | Blue Marble üzerinde makine öğrenmesiyle çıkan ve eşik denetimini geçen büyük göller. |
| Toplam | 15.330 | Her kayıt bir arama adayıdır. Farklı kaynaklar aynı yere ait olabilir. |

Tüm dünya seçeneği hazırlanmış dizinin tamamını tarar. Her sokak, bina, ada veya uydu pikseli dizinde değildir. OSM'nin ayrıntılı katmanı örneklenmiştir. Geçici olarak kapalı yollar veya haritaya henüz yansımamış değişiklikler olabilir. Şehir bilgisi yoksa yalnızca ülke gösterilir. Geniş alanların etiketi temsili bir konuma dayanır. Orijinal yer adları arayüz diliyle birlikte her zaman değişmez.

## Mimari ve araç seçimi

- `dist/app.mjs` arayüz ve filtreleri, `draw.mjs` Pointer Events, Canvas 2D ve siluet izlemeyi yönetir. Kullanıcı çizimi bir model eğitimi için toplanmaz. Resimlerden dış hat çıkarımı piksel eşikleme ve sınır izlemedir.
- `atlas.mjs` küre için ters ortografik izdüşüm, düz harita için Web Mercator kullanır. Harita karoları isteğe bağlı çevrimiçi katmandır. Karolar yoksa Natural Earth baz haritası ve kayıtlı konturlar çalışır. Yerleşik uydu görünümü yaklaşık 10 km/piksel ölçeğinde bir dünya mozaiğidir. Yapı ölçeğinde ayrıntı için Google Maps uydu bağlantısı kullanılır.
- `geo.mjs` WGS84 mesafesi, temsili nokta ve yol tarifi bağlantılarını üretir. Uzunluğa sadeleştirilmiş hattın parçaları girer. Şehir ve ülke alanlarında yalnızca dış halkalar kullanılır.
- `worker.mjs` çizim aramasını ana iş parçacığından ayırır. `engine.mjs` örneklerden öğrenilen şekil ağırlıkları ile önceden üretilmiş 64 bileşenli dizini kullanır. En yakın adaylar yeniden hizalanır ve daha pahalı geometri ölçümleriyle sıralanır. [Eşleştirme yöntemi, eşikler ve ölçümler](engine.md).
- Bu boyutta trafiği ve çizim paylaşımını azaltmak için özel Canvas ve ES modülleri seçildi. Next.js, arayüz derleyicisi, MapLibre, sürekli çalışan FastAPI ve Redis katmanları bu sürümün çalışma zamanında gerekli değildir. Çevrimdışı üretimde Python, NumPy, Shapely, SciPy ve scikit-learn kullanılır. [İsteğe bağlı PostGIS ve pgvector şeması, yükleyicisi ve sınamalar](database/README.md) büyüyen veri kümelerinde sunucu tabanlı aday bulmaya geçiş içindir. Canlı site bu veritabanına bağlı değildir.
- Tüm dizini tarayıcıya indirmek çok büyük bir dünya veri tabanında uygulanabilir değildir. Üretim büyütmesi için bölgesel bölümleme, erişim kontrollü sunucu sorguları, adayların vektör dizininden seçilmesi, ardından aynı geometrik sıralama ve daha yüksek çözünürlüklü lisanslı uydu kaynakları gerekir. Bu pakette küresel ölçekte üretim yük testi yapılmadı.

## Uydu sınıflandırıcısı

`tools/satellite.py` Blue Marble RGB mozaiği üzerinde Natural Earth göllerini referans alır. 56 yeterince büyük etiketli bölge dört ayrı gruba bölünür. 36 ağaçlı rastgele orman sınıflandırıcısı her grubu dışarıda tutup diğer gruplardan öğrenir. En az 90 piksel içeren ve referansla kesişim/birleşim oranı en az 0,63 olan su bileşenleri sadeleştirilir. 55 bölgede aday bulundu. Boş olmayan sonuçlarda medyan alan örtüşmesi 0,4286 oldu. 13 sonuç dizine girdi. Bu deney, bilinen büyük göllerde su ayrıştırmayı ölçer. Yeni dünya nesneleri keşfeden veya uydu üzerinden tüm yapay şekilleri sınıflandıran genel bir model değildir. `dist/satellite-metrics.json` ölçüm kaydını içerir.

## Yeniden üretme ve doğrulama

Hazır dizini doğrudan kullanabilirsiniz. Kod testleri Node.js 22 ve üzeriyle çalışır. Web sürümü çalışırken npm bağımlılığı gerekmez.

```bash
node --test tests/*.test.mjs database/load.test.mjs
node tests/match.bench.mjs 60
node database/load.mjs --check
```

Ham kaynaklardan üretim sırası için [kurulum ve veri aktarımı](database/README.md), [dünya verisi](world.md) ve [Türkiye verisi](turkey.md) belgelerine bakın. `requirements.txt` Python 3.12 ile kullanılan sürümleri içerir. Veri indirirken birkaç GB boş disk gerekir. Ham PBF ve ZIP arşivleri teslim paketine dahil değildir. Geofabrik'in güncel dosyası zamanla değiştiğinden aynı çıktı için sürüm özetlerini saklayın. Üç JSON katmanından biri değiştiğinde `node tools/index.mjs` çalıştırın. Kayıtlar değişirse doğrulama sayılarını, dil metinlerini ve eşik değerlendirmesini de güncelleyin.

Tarayıcıda yeni bir yerel test için `tests/mobile-test.html` dosyasını geçici olarak `dist` altına kopyalayıp yerel sunucuda açın. 320, 390 ve 450 piksel genişliklerinde üç örneği karşılaştırır. Testten sonra dosyayı yayımlanan klasörden çıkarın. Fiziksel cihazda konum, çoklu dokunma ve mobil paylaşım izinlerini ayrıca sınayın.

## Ağ, kullanıcı verisi ve lisanslar

- Çizimler, yüklenen görseller ve konum uygulama sunucusuna gönderilmez. Kalıcı yerel depolama dil seçimi ve favori kimlikleri içindir. Paylaşım adresinde yalnızca konum kaydının kimliği bulunur. Özel bir yayının paylaşım bağlantısı erişim hakkı vermez.
- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) verisinden türetilen `dist/turkey.json` [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) altında sunulur. Bu atfı ve veri erişimini koruyun. Harita gezinmesi [OSM'nin standart karo politikasına](https://operations.osmfoundation.org/policies/tiles/) göre yalnızca görünür bölgeyi ister. Karolar IP ve görüntülenen bölgeyi servis sağlayıcıya gösterebilir. Önden indirme veya çevrimdışı karo kopyalama yoktur.
- Ulaşım modunda önce OSM etiketlerinden olası yol kesimleri bulunur. Kullanıcı onayıyla seçilmiş kesimin başlangıç, ara ve bitiş noktaları [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html) sunucusuna gönderilir. Servis isteği kaydedebilir. Dönen güzergâh yeniden puanlanır. Bu işlem tüm olası yol birleşimlerinin optimumunu aramaz. Hizmet kullanılamazsa ilk aday görünür kalır. İstemci en az 1,5 saniye aralık kullanır. Yoğun veya çok kullanıcılı yayın öncesinde kendinize ait ya da trafiğe uygun bir yönlendirme ve harita altyapısına geçin.
- [Google Maps URL'leri](https://developers.google.com/maps/documentation/urls/get-started) seçilen koordinatları, ulaşım modunu ve varsa üç ara noktayı taşır. Erişim kuralları değişebilir ve Google güzergâhı yeniden hesaplayabilir. Google görüntüsü toplanmaz veya saklanmaz.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) verileri kamu malıdır. Kürede kullanılan görseller [three-globe örneklerinden](https://github.com/vasturiano/three-globe/tree/master/example/img) alındı. [Görsellerin lisansı](dist/three-globe-LICENSE.txt) dağıtımla birlikte korunur.
- [Manrope](dist/manrope.txt) ve [Lucide](dist/lucide.txt) için lisans dosyaları paket içindedir.


## Lisans

Özgün proje kodu [MIT](LICENSE) kapsamında yayımlanır. Harita verileri, dizin, görseller, simgeler ve yazı tipi için [kaynak ve lisans tablosuna](NOTICE.md) bakın.
