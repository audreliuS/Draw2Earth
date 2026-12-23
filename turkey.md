# Draw2Earth coğrafi verileri

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Bu dizindeki `dist/turkey.json`, OpenStreetMap'ten türetilmiş ve [Open Database License 1.0 (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/) altında sunulan bir veri tabanıdır. Harita ve sonuç ekranında kaynak bağlantısını görünür tutun. Bu dosyayı indirilebilir biçimde yayımlayın ve yeniden dağıtımda lisans bilgisini taşıyın. [OSMF kaynak gösterme kılavuzu](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines).

## Kapsam

22 Aralık 2026 21.21.12 UTC anlık görüntüsünden 5.450 Türkiye kaydı seçildi. 81 ildeki örneklerin 1.198'i İstanbul, 219'u İzmir, 211'i Ankara, 186'sı Antalya, 145'i Bursa sınırlarındadır. Bir nesnenin birden fazla ilden geçtiği durumlarda `city` alanı çizginin orta noktasının veya alanın iç noktasının bulunduğu ili gösterir. `city` kategorisi il ve ilçe idari sınırlarını içerir. İlçe adları ilçe olarak, il adları il olarak etiketlidir. Özellikle çok parçalı il ve ilçe sınırlarında en geniş bileşenin dış çizgisi kullanıldı.

Üç yurt dışı örneği vardır. Hırvatistan'daki [Galešnjak adasının kıyısı](https://www.openstreetmap.org/way/8838220), Hollanda'daki [Vesting Bourtange tabyasının dış yüzü](https://www.openstreetmap.org/way/320882492) ve [kale alanının çevresi](https://www.openstreetmap.org/way/222272320). Tabyada, çift çizgili setin yalnızca girişin iki ucu arasındaki gerçek dış kenarı alındı. Açıklık kapatılmadı. Adanın konumu için [Pašman Turizm Ofisi](https://www.pasman.hr/en/pasman/galesnjak) de incelendi. Hırvatistan ve Hollanda örneklerinin `city` değeri yakın yerleşim ya da belediye adıdır.

| Kategori | Kayıt |
| --- | ---: |
| Yol | 900 |
| Patika, yaya ve bisiklet yolu | 460 |
| Otoyol | 350 |
| Kavşak veya bağlantı rampası | 560 |
| Akarsu ve kanal | 470 |
| Göl, gölet ve baraj | 380 |
| Park, bahçe ve diğer korunan alanlar | 620 |
| Yapı | 742 |
| İl ve ilçe sınırı | 270 |
| Orman, plaj ve diğer arazi örtüsü | 240 |
| Kıyı kesimi | 245 |
| Ada ve adacık | 216 |
| **Toplam** | **5.453** |

Veritabanında 5.447 farklı basitleştirilmiş koordinat dizisi vardır. Altı çift OSM nesnesi aynı dış sınırı paylaşır. Örneğin Bozcaada ile Bozcaada ilçesi aynı geometriyle iki farklı aramada bulunabilir.

## Üretim

Python 3.11 veya üzeri gerekir. Aşağıdaki komutlar proje kökünde çalışır. Ham PBF dosyaları, SQLite ara sonuçları ve sanal ortam projenin dışındaki `../earth-cache/turkey` dizininde kalır. Türkiye geneli için en az 2 GB boş alan bırakın.

```bash
python3 -m venv ../earth-cache/turkey/env
source ../earth-cache/turkey/env/bin/activate
python -m pip install osmium==4.4.0 shapely==2.2.0 requests==2.34.2
python -B tools/turkey_extract.py turkey croatia groningen
python -B tools/turkey_build.py
python -B tools/turkey_verify.py
node tools/index.mjs
```

Son komut tüm arama dizinini yeniler. Bunun için `dist/world.json`, `dist/extra.json` ve `dist/engine.mjs` de hazır olmalıdır. İstanbul deneyinde indirme komutundaki `turkey` yerine `istanbul` kullanılır ve son iki Python komutuna `--istanbul` eklenir. Bu seçenek ülke dosyasının yerine dar kapsamdaki çıktıyı yazar. Yeniden ülke kapsamına dönmek için seçeneksiz derleme, doğrulama ve dizin üretimini çalıştırın.

## Dosyalar ve sürümler

[Geofabrik](https://download.geofabrik.de/) indirme adresleri yeni sürümlerle güncellenir. Betik mevcut PBF dosyasını tekrar kullanır. Aynı çıktıyı üretmek için aşağıdaki kaynak özetleriyle eşleşen ham dosyaları aynı adlarla saklayın. Yeni sürüme geçerken eski önbelleği ayrı bir dizinde koruyun. Zaman damgaları, kaynak URL'leri ve doğrulama özetleri SQLite `source` tablosunda da yer alır.

| Dosya | SHA-256 |
| --- | --- |
| [turkey.osm.pbf](https://download.geofabrik.de/europe/turkey-latest.osm.pbf) | `6afa0deca84964e08dc20a24257aecfb44dc937bd4504a3f10d686e729321dac` |
| [croatia.osm.pbf](https://download.geofabrik.de/europe/croatia-latest.osm.pbf) | `62bad2fa9e082a88c37dd86ae442c9c53b0ea47e1b6b243f77372d41ca2bfde0` |
| [groningen.osm.pbf](https://download.geofabrik.de/europe/netherlands/groningen-latest.osm.pbf) | `c6497db0a87036f572330216def607e1374c1135a1a6adb1f94b440724eaf575` |
| [istanbul.osm.pbf](https://download.bbbike.org/osm/bbbike/Istanbul/Istanbul.osm.pbf) (yalnızca isteğe bağlı BBBike denemesi, 19 Aralık 2026) | `66b2de47ee0e983d9d7d1a2736cba628728265d1ed4b593c5a206e8529f77b5c` |
| `dist/turkey.json` (7.574.880 bayt) | `55d8d6a0d47d3c06df9160ea945e12c8e8bfa4e359166e58551e9439123c2810` |

## Geometri ve erişim

- Her dizi boylam ve enlem sırasıyla WGS84 koordinatlarından oluşur. Çizim hızı için en çok 80 nokta tutulur. Geometri, Douglas-Peucker yöntemiyle basitleştirilir ve altı ondalık haneye yuvarlanır. İç halkalar ve çok parçalı nesnelerin küçük bileşenleri elenir.
- Uç noktaları birebir örtüşen, aynı adı ve aynı ulaşım seçeneklerini taşıyan çizgiler, OSM çizim yönü korunarak birleştirilir. Başlangıçtaki kaynak parçalardan biri `url` bağlantısında gösterilir. Birleşik hat tek bir OSM nesnesinden uzun olabilir. Rampalarda ad yoksa OSM yön ya da çıkış bilgisi, kıyılarda il ve koordinat kullanılabilir.
- Adaylar sınıfa göre en büyük boyut, dönüş sayısı, konum çeşitliliği, tanınmış adlar ve açık etiketlerle seçilir. İstanbul'a ek kontenjan ayrılmıştır. Seçki bölgedeki bütün yolları veya yapıları içermez.
- `modes` içinde sürüş için 1.840, yürüyüş için 1.213, bisiklet için 861 aday vardır. Bir çizgi birden fazla ulaşım biçimi taşıyabilir. Betik `access`, `vehicle`, `motor_vehicle`, `motorcar`, `bicycle`, `foot`, `motorroad`, `expressway` ve yol sınıfını inceler. Açık izin veya yasak yoksa sınıf varsayımları uygulanır. Otoyol ve ana ekspres yollarına yürüyüş veya bisiklet varsayılmaz. Özel erişimli, müşteriyle sınırlı, inşaat halindeki ve kapalı alanlardaki yollar elenir.
- Bu örnekler şekil eşleştirmesi içindir. Koşullu izin, geçiş süresi, fiziksel engel, tek yön, dönüş kısıtı ve anlık kapanma doğrulanmaz. Basitleştirilmiş çizgi navigasyon için kullanılmamalıdır. `natural` sınıf ve kaynak etiketlerinden türetilir. Baraj, kanal ve gölet etiketleri doğal su sınıfından çıkarılır.
- Doğrulama adımında kategori, kaynak türü ve kimliği, erişim seçenekleri, koordinat sınırları, nokta sayısı, toplam boyut ve il kapsamı sınanır. Bağlantılar doğrudan OSM nesne kimliğine dayalıdır. Kaynak daha sonra düzenlenebilir veya silinebilir.

