# Draw2Earth dünya verisi

Bu katman, elle çizilen şekilleri gerçek harita verilerinden çıkarılmış çizgilerle karşılaştırmak için tasarlandı. Koordinatlar WGS84 sisteminde boylam, enlem sırasındadır.

## Kaynaklar ve lisans

Natural Earth, tüm sürümlerin [kamu malı](https://www.naturalearthdata.com/about/terms-of-use/) olduğunu belirtir. Veri kaynağı için önerilen ifade “Made with Natural Earth”.

- [1:10.000.000 fizikî harita katmanları](https://www.naturalearthdata.com/downloads/10m-physical-vectors/) gölleri, nehirleri, kıyıları ve coğrafi bölgeleri sağlar.
- [1:10.000.000 beşerî harita katmanları](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/) ülke ve alt yönetim sınırlarıyla yol geometrilerini sağlar.
- [1:50.000.000 ülke poligonları](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/) arka plandaki dünya haritasının kaynağıdır.

Kaynak arşivlerin adları ve SHA-256 özetleri `tools/world.sha256` içinde bulunur. Üretim betiği dosyaları doğrudan Natural Earth'ün S3 deposundan alır. Ham veriler, Python paketleri ve ZIP dosyaları site çıktısına kopyalanmaz.

## Yeniden üretme

Proje kökünde Python 3.12 ile doğrulandı. Bu çalıştırmada Shapely, GEOS 3.14.1 sürümünü kullanıyordu. İlk çalıştırma için internet bağlantısı gerekir.

```sh
python -m pip install --target ../earth-cache/world/deps numpy==2.3.5 shapely==2.2.0 pyshp==3.2.0
python -B tools/world.py
(cd ../earth-cache/world && sha256sum -c -) < tools/world.sha256
python -B tests/world.py
```

Aynı arşivler önbellekteyse `python -B tools/world.py --offline` yeterlidir. Sadece altlık için `--land-only` seçilebilir. Kaynak özetleri değiştiğinde sonuçları güncel Natural Earth sürümüyle yeniden kontrol edin. Tüm katmanlar hazır olduğunda `node tools/index.mjs` ile arama dizinini de yeniden oluşturun.

## Çıktılar

- `dist/world.json` 9.864 benzersiz kayıt içerir. Bunların 237'si ülke, 4.536'sı idari birim, 204'ü kıyı, 741'i göl veya baraj gölü, 454'ü ada veya takımada, 579'u coğrafi bölge, 1.065'i akarsu veya kanal ve 2.048'i yoldur.
- 144 Türkiye kaydında 81 il sınırı ve 29 il veya ülke kıyısı yer alır. Sınır aşan akarsuların Türkiye içindeki yeterince uzun kesimleri ayrıca bulunabilir.
- `dist/land.json` 242 ülke veya bölge içeren bir GeoJSON FeatureCollection dosyasıdır. Komşu sınırlar birlikte sadeleştirilir. Küçük adaların bir bölümü çizim hızını korumak için atlanır.
- `tests/world.py` sayı ve boyut sınırlarını, benzersizliği, koordinatları, geçerli kapalı halkaları, temel coğrafi örnekleri ve Türkiye kapsamını denetler.

## Yöntem ve sınırlar

- `cat=city` birinci düzey idari alanın dış çizgisini gösterir. Türkiye'de `city` il adıdır. İl sınırları kentlerin yapılaşmış yüzeyinden daha geniş olabilir.
- `cat=terrain` ve `cat=island` için fizikî etiket poligonları kullanılır. Dağ sıraları ve takımadalar genelleştirilmiş bölge sınırlarıyla temsil edilir. Bu veriler tek bir tepenin yükseklik profili veya kesin kıyı ölçümü için uygun değildir.
- `cat=coast` yalnızca Natural Earth kıyı ağı ile ilgili idari alanın ortak kenarlarından üretilir. Yolların kaynaktaki adı veya numarası korunur. Aynı ülkede aynı etiketli birden fazla ayrık yol varsa en uzun bağlantılı parça seçilir. Yol kapsamı ülkeler arasında değişir.
- `country` sahadaki sınırları temsil eden Natural Earth ülke katmanındaki ISO kodudur. Birden fazla ülkeye yayılan doğal bölgelerde poligonun içindeki bir temsil noktası, yollarda ve nehirlerde ise bir orta nokta kullanılır. Ülke belirlenemediğinde alan boş kalır. Bu tek kod, bir şeklin geçtiği tüm ülkeleri listelemez.
- Yer adlarında varsa Türkçe karşılık kullanılır. Aynı idari alanda birden çok farklı yer için aynı çeviri verildiyse yerel ad kullanılır. Kaynaktaki genel sınır çizimleri ve kimi yer adları güncel resmî kayıtlardan farklı olabilir.
- Arama şekilleri en çok altı ayrı çizgiye ve 85 noktaya indirgenir. Küçük ayrık parçalar ve uzak adalar dışarıda kalabilir. Kısa şekillere yapay noktalar eklenmez. Kapalı halkalar sadeleştirmeden sonra doğrulanır. Koordinatlar dört ondalık haneye yuvarlanır. Çizimler genel şekil karşılaştırması içindir.

Bu sürümün çıktı özetleri

```
c1105e86f065052156bdc1add954e177bdb665bce054e41675e1bbbb26f8a898  dist/world.json
e83c8894a1cc7b91fd1ff3e0f3623d9dc06c62d21bc0faab680b7528f5d3d907  dist/land.json
```

