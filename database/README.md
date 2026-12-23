# Draw2Earth için isteğe bağlı PostgreSQL aktarımı

Yayımlanan site tarayıcıda çalışır. Bu dizin PostGIS ve pgvector ile sunucu tarafında aday aramak isteyen geliştiriciler içindir. Yükleyici ağ bağlantısı açmaz ve parola istemez. Varsayılan çalıştırmada yalnızca dosyaları ve aktarım akışını denetler.

## 1. Veriyi hazırlama

Proje kökünde Node.js 22 veya üstüyle çalıştırın. Hazır dört dosya mevcutsa ilk iki denetim yeterli olur.

```sh
node database/load.mjs --check
node --test database/load.test.mjs
```

[Doğal ve idari şekiller](../world.md), [OpenStreetMap katmanı](../turkey.md) ve [arama motoru](../engine.md) ayrı olarak belgelenmiştir. Yeniden üretirken önce kaynak katmanları, sonra `dist/extra.json` için uydu çıkarımını, en son arama dizinini hazırlayın. Ham veriler ve Python paketleri için ilgili katman belgelerini izleyin.

```sh
python3.12 -m venv ../earth-cache/build-env
. ../earth-cache/build-env/bin/activate
python -m pip install numpy==2.3.5 scipy==1.17.0 scikit-learn==1.8.0 pillow==13.0.0 shapely==2.2.0 pyshp==3.2.0 osmium==4.4.0 requests==2.34.2
python -B tools/assets.py
python -B tools/world.py
python -B tests/world.py
python -B tools/turkey_extract.py turkey croatia groningen
python -B tools/turkey_build.py
python -B tools/turkey_verify.py
python -B tools/satellite.py
node tools/index.mjs
node database/load.mjs --check
```

Ham OSM dosyaları ve görsel kaynaklar zaman içinde değişebilir. Aynı sürümü taşımak için denetlenmiş dört hazır dosyayı birlikte koruyun. OSM verisini dağıtırken [kaynak ve lisans açıklamasını](../turkey.md) da taşıyın.

Yükleyici sırasıyla `world.json`, `turkey.json`, `extra.json` dosyalarını ve bu sırayla üretilen `index.bin` dosyasını okur. `land.json` harita altlığı olduğundan eşleşme tablosuna girmez. Kaynak JSON ve dizin özetleri, dosya sırası ve kayıt sayısı sürümü belirler. `--check` çıktısındaki `revision` değerini saklayın. Kayıt sayısı sabit kalsa bile eski dizinler her sayı yeniden hesaplanarak yakalanır.

## 2. Yerel veritabanına aktarma

Önerilen hedef PostgreSQL 16 veya üzeri, PostGIS 3.4 veya üzeri ve pgvector 0.8 veya üzeridir. Eklenti dosyalarının sunucuda kurulu olması gerekir. Aşağıdaki örnek boş bir yerel geliştirme veritabanı içindir. `createdb` komutunu yalnızca ilk kurulumda çalıştırın. Eklentiler için gerekiyorsa veritabanı yöneticiniz `public` şemasında ön kurulum yapabilir. Sonraki işlemleri `draw2earth` şemasına yazma ve bölüm oluşturma izni olan yükleyici rolüyle yapın. Uygulama yalnızca okuma izniyle çalışabilir.

```bash
set -euo pipefail
createdb draw2earth
psql -X -v ON_ERROR_STOP=1 -d draw2earth -f database/schema.sql
node database/load.mjs --sql | psql -X -v ON_ERROR_STOP=1 -d draw2earth
```

Akış önce tam denetimden geçer. Ardından standart çıktı üzerinden tek işlemde iki CSV bölümü gönderilir. Özet standart hata kanalına yazılır. `--sql` çıktısını elle değiştirmeyin. Aynı sürümü tekrar aktarmak satır eklemez. Yeni veri ayrı bir tablo bölümüne ve kendi HNSW dizinlerine yazılır. Böylece farklı metrik ağırlıkları karışmaz. Yükleme işlemi eski sürümleri silmez. Sunucuya geçişte doğrulanmış sürüm kimliğini uygulama yapılandırmasına sabitleyin. Geri dönüş için önceki kimliği seçin.

```sql
SELECT c.revision, c.index_version, c.training_count, c.feature_count,
       count(f.ordinal) AS imported, bool_and(ST_SRID(f.geom)=4326) AS wgs84
FROM draw2earth.catalog c
LEFT JOIN draw2earth.feature f USING (revision)
GROUP BY c.revision;
```

## 3. Geometri ve aday sorgusu

`attrs` kaynak bağlantıları, tür, ulaşım modları ve uydu ölçümleri dahil tüm çizgi dışı alanları saklar. `geom` WGS84 boylam ve enlem sırasını, ayrı kalem darbelerini, kapalı dış çizgileri ve özgün yönü koruyan bir MultiLineString'dir. `ordinal` her sürümde sıfırdan başlar ve tarayıcıdaki dizi indeksidir. Harita alanıyla sınırlama için `ST_Intersects(geom, ST_MakeEnvelope(...,4326))` ve GiST dizini kullanılabilir. Tarih değiştirme çizgisinden geçen sorgu pencerelerini ikiye bölün.

Her 64 sayılık kaydın 0–35 alanı dönüşten bağımsızdır. Her değeri öğrenilmiş ağırlığının karekökü ile çarparız. 24–35 aralığındaki katsayılar için karekökten önce ağırlığı ikiyle çarparız. Bu nedenle pgvector L2 uzaklığının karesi motorun ilk eleme metriğine karşılık gelir. Float32 yuvarlaması nedeniyle çok yakın puanlarda sıralama değişebilir. Yön sabitken 36–59 arası 24 faz katsayısı da kullanılır. 60–63 alanları ilk eleme vektörüne girmez. Özgün 64 sayı `descriptor` alanında saklanır. Başlıktaki tüm alanlara `catalog.header` üzerinden ulaşılır.

`database/features.mjs` içindeki `drawingVectors(strokes, header, {rotate, mirror})` ekran koordinatlarından sorgu vektörleri oluşturur. `header` aynı sürümün öğrenilmiş ağırlıklarını içermelidir. `rotate:true` için 36 bileşenli `embedding`, `rotate:false` için 60 bileşenli `oriented` kullanın. Yön sabit ve aynalama açıksa iki vektörle ayrı sorgular çalıştırıp her sıra numarasının en küçük uzaklığını alın.

Parametreli örnekte `$1` sürüm kimliğini, `$2` ise `JSON.stringify(vector)` ile üretilen metni temsil eder. Konum ve tür filtrelerini adaylar seçilmeden önce uygulayın.

```sql
BEGIN;
SET LOCAL hnsw.ef_search = 512;
SET LOCAL hnsw.iterative_scan = strict_order;
SELECT ordinal, id, embedding <-> $2::vector(36) AS distance
FROM draw2earth.feature
WHERE revision = $1
ORDER BY embedding <-> $2::vector(36)
LIMIT 448;
COMMIT;
```

Sürüme bağlı olarak ilk 224 adaya ulaşmak için daha geniş bir ön liste alınabilir. HNSW yaklaşık sonuç üretir. Kesinlik ölçümü için aynı sorguyu bir işlem içinde `SET LOCAL enable_indexscan = off` ile karşılaştırın. Son sıralama için adayların `ordinal` listesini aynı sürümdeki `search(strokes, rows, index, {ids, rotate, mirror, limit})` işlevine gönderin. Vektör uzaklığı tek başına son geometrik benzerlik puanını vermez. Bu dizin bir HTTP hizmeti veya erişim kontrolü sağlamaz.

## 4. İsteğe bağlı bellek içi SQL sınaması

Bağımlılıklar yalnızca yoksayılan `database/.tmp` altına kurulur. Dokuz satırlık test her kaynaktan örnekleri iki kez yükler. `--all` tüm sürümü bir kez yükler. Bu testte psql giriş yönlendirmesi yerine PGlite sanal dosyası kullanılır. Şema, CSV satırları ve kayıt denetleme sorguları aynı kalır. PostgreSQL sunucusu kurulumu ve gerçek bir ağ bağlantısı ayrıca sınanmalıdır.

```sh
npm install --prefix database/.tmp --no-save --package-lock=false --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.4 @electric-sql/pglite-postgis@0.3.4 @electric-sql/pglite-pgvector@0.2.0
node database/smoke.mjs
node database/smoke.mjs --all
```

Yerel doğrulamada 15.330 şeklin tümü bellek içi PostgreSQL ortamına yüklendi. PostGIS 3.7.0 ve pgvector 1.0.0 altında tüm satırlarda geometri geçerliliği, SRID ve vektör boyutları doğrulandı. Üç satırda koordinat ve niteliklerin gidiş dönüş kontrolüyle her iki uzaklık sorgusu sınandı.

Teknik kaynaklar [PostgreSQL COPY](https://www.postgresql.org/docs/current/sql-copy.html), [tablo bölümleme](https://www.postgresql.org/docs/current/ddl-partitioning.html), [PostGIS GeoJSON içe aktarma](https://postgis.net/docs/ST_GeomFromGeoJSON.html), [pgvector](https://github.com/pgvector/pgvector) ve [PGlite eklentileri](https://pglite.dev/extensions/).

