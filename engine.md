# Draw2Earth geometri motoru

## Üretim ve denetim

Projenin kökünde Node 22 veya üzeri ile çalıştırın. Her üç JSON dizisindeki konum veya geometri değişikliklerinden sonra dizini yeniden oluşturun.

```sh
node tools/index.mjs
node --test tests/match*.test.mjs
node tests/match.bench.mjs 60
node tests/match.bench.mjs 60 --uniform
node tests/match.bench.mjs 12 --synthetic
```

İlk komut sırasıyla `dist/world.json`, `dist/turkey.json`, `dist/extra.json` okur. Satırların sırası sabittir. Çıktı `dist/index.bin` düşük anlamlı bayt önce gelecek biçimde (little-endian) IEEE 754 Float32 değerlerinden oluşur. 64 sayılık ilk blokta 0–35 öğrenilmiş ağırlıklar, 36 eğitim üçlüsü sayısı, 37 kayıt sayısı ve 38 dizin sürümüdür. Sonra her satır için 64 sayı gelir. Dosya boyutu tam olarak `256 * (rows.length + 1)` bayttır. Kayıt sayısı veya sürüm uyuşmazsa arama durur. Aynı sayıda kaydı etkileyen bir güncelleme için tam dizin testi veriyi yeniden oluşturup karşılaştırır.

```js
import {search, makeIndex} from './dist/engine.mjs'
const index = new Float32Array(buffer) // Çevrimdışı alternatif olarak makeIndex(rows)
const result = search(strokes, rows, index, {
  ids: [0, 1, 25], rotate: true, mirror: false, limit: 20
})
```

- `strokes` bir veya daha fazla piksel çizgisi içerir. X sağa, Y aşağı artar. Satır geometrisi `paths` içindeki noktalar WGS84 boylam, enlem sırasındadır.
- `ids` geçerli satır numaralarıdır. Alan verilmezse tüm satırlar taranır, boş liste sonuç vermez. En çok 20 eşleşme döner.
- `aligned` çizimin adayla çakıştırılmış boylam ve enlem noktalarıdır. Tarih değişim çizgisi çevresinde komşu boylamların sürekli kalması için değerler ±180 dışına çıkabilir. Yatay yansıtma önce uygulanır. `angle` ekran üzerinde saat yönünde derece cinsindendir.
- Geçersiz veya sıfır uzunlukta çizimler için sonuç boştur. Sonucun `i` alanı filtrelenmemiş dizideki konumu verir.

## Yöntem

1. Web Mercator koordinatlarında her parçanın uzunluğunu, çizgi ağırlık merkezini ve ikinci momentini hesaplarız. Çizgiyi merkezleyip tek bir ölçekle böleriz. En boy oranı korunur.
2. Toplam uzunluk üzerinde eşit aralıkla 64 örnek alırız. Adalar veya ayrı kalem darbeleri arasına hayalî kenar çizilmez. 12 yarıçap ve 12 ikili uzaklık kantiline, iç ve dış bölgelerde ilk altı açısal harmoniğin genlikleri eklenir. Bu 36 değer dönme ve aynalamadan bağımsızdır. Karmaşık katsayılar yön tayini için ayrıca tutulur.
3. Dizinleme sırasında 384'e kadar şekil için yumuşak bozulmuş bir kopya ve rastgele 48 aday içindeki yakın bir farklı şekil seçilir. Kopya ve farklı şekle olan karesel özellik farkları üzerinden düzenlileştirilmiş, Fisher benzeri köşegen uzaklık ağırlıkları öğrenilir. Ağırlıklar 0,4–2,5 aralığına sınırlanır. Bu küçük model yalnızca aday elemesinde etkilidir. Kalibrasyon sorgularına ayrılan her beşinci satır eğitim örneklerine alınmaz. Tohum sabittir.
4. Filtrelerden sonra en yakın 224 aday seçilir. Kovaryans temel ekseni ve harmonik korelasyonun yerel dorukları dönme açılarına başlangıç sağlar. İzin varsa ayna görüntüsü ayrıca taranır. Çift yönlü örnek uzaklıklarıyla en iyi 48–60 aday ayrılır.
5. Beş yinelemeye kadar iki yönlü en yakın çizgi parçası eşleşmeleriyle öteleme, tekdüze ölçek ve izinli dönüş açısı iyileştirilir. Ölçek başlangıca göre 0,72–1,35 aralığındadır. Seyrek köşeler korunur. Çok yoğun çizgilerin parça karşılaştırması her darbenin uzunluk payına göre yaklaşık 220 kenara indirilir. En uzun 64 darbe kullanılır.
6. Son puan geometriden gelir. Konum adı, dil, ülke veya kategoriyle öne çıkarma yapılmaz. Kalp ve yıldız denemelerinde yer adlarının ve tüm ek bilgilerin silinmesiyle sıralamanın değişmediği test edilir.

## Çıktıyı okuma

Tüm uzaklıklar adayın Mercator sınırlayıcı kutusunun köşegeni üzerinden yüzde olarak ölçülür. Örneğin 300 piksel köşegende %2 ortalama uzaklık, yaklaşık 6 piksel sapmadır.

| Alan | Tanım |
|---|---|
| `error`, `chamfer` | İki yönde örnekten karşı çizgiye en kısa uzaklıkların ortalaması C |
| `h95` | Bu dağılımın yaklaşık 95. yüzdelik değeri H |
| `hausdorff` | Örneklenmiş en büyük uzaklık M |
| `order` | Tek parçalı çizgiler için iki okuma yönünden daha iyi ayrık Fréchet uzaklığı F. Kapalı çizgide başlangıç yakın bir noktaya kayar. Çok parçada bu değer boştur. |
| `loss` | Küçük değer daha iyi olan ağırlıklı geometrik fark |
| `score` | Bir ondalığa yuvarlanmış 0–100 benzerlik puanı |

Sıra cezası O, tek parçada `min(18,max(0,F−1.1−C))`, çok parçada sıfırdır. L iki şeklin normalize uzunluklarının logaritmaları arasındaki mutlak farktır.

```text
loss = 0.84 C + 0.13 H + 0.03 min(M, 2 H + 1) + 0.045 O + 0.45 min(0.6, L)
score = 100 exp(−loss / 13.5)
```

| Benzerlik puanı | Yaklaşık üst fark sınırı |
|---|---|
| 98 ve üstü | %0,27 |
| 95 ve üstü | %0,69 |
| 90 ve üstü | %1,42 |
| 80 ve üstü | %3,01 |
| 70 ve üstü | %4,82 |

Ölçek, 300 piksel köşegendeki yaklaşık dokuz piksellik ağırlıklı farkı 80 puan civarına yerleştirir. Puanın anlamı şekil benzerliğidir. Eşleşmenin aynı coğrafi yer olma olasılığını göstermez. Özellikle düz yollar, dikdörtgenler ve birbirine çok yakın puanlar birden fazla makul adaya işaret eder. Dizin araması yaklaşık sonuç verir. Eksik harita geometrisi, epey farklı çizimler, çizim gürültüsü veya sıralı çizginin bir bölümünün atlanması doğru adayı ilk 20 dışına itebilir. Web Mercator'da yüksek enlemlerde ve kıtalar ölçeğinde izdüşüm farkı artar.

## Ölçüm notu

15.330 satırlı veri kesitinde (9.864 dünya, 5.453 Türkiye, 13 uydu) dizin 3.924.736 bayt tuttu. 384 eğitim üçlüsü kullanıldı. Sabit tohumla eğitim dışında kalan 60 satır sorgu olarak seçildi. Her iz 300 piksel köşegene sığdırıldı, rastgele döndürüldü, bazen yansıtıldı ve bazı çizgiler ters çevrildi. Gürültülü testlerde iç köşelerin her biri %15 olasılıkla atlandı. Kalan noktalar belirtilen miktarda iki eksende rastgele kaydırıldı ve küçük bir yatay eğim uygulandı. Tüm aramalarda dönme ve yansıtma açıktı.

| Sapma | Kaynak ilk sırada | İlk 5 | İlk 20 | En iyi puan medyanı |
|---|---:|---:|---:|---:|
| Ek bozulma yok | 60/60 | 60/60 | 60/60 | 100 |
| ±4 piksel | 56/60 | 57/60 | 58/60 | 94,2 |
| ±12 piksel | 42/60 | 47/60 | 48/60 | 87,5 |

Öğrenilmiş ağırlıkları bire eşitleyen `--uniform` karşılaştırmasında en güçlü bozulmada ilk 20'de 46/60 ve ilk 5'te 46/60 elde edildi. İlk sırada fark görülmedi. Küçük örneklem genel bir üstünlük iddiasına yetmez. Test gerçek harita izlerinden türetilmiş sentetik sorgulara dayanır. El çizimi kullanıcı araştırması yapılmadı.

Node 24 üzerinde bu ölçümde arama medyanı 89–90 ms, 95. yüzdelik süre 117–123 ms aralığındaydı. Bu sürelere veri indirme, çizim ve ekran işleme dahil değildir. Tarayıcıya ve cihaza göre değişir. Bu kesitte tüm filtreler kapalı, döndürme açık ve yansıtma kapalıyken kalpte Galešnjak 82,4 puanla ilk sıraya geldi. İkinci aday 82,1 puandaydı. Yıldızda Vesting Bourtange 91,8 puanla ilk sıraya geldi. Veri değiştiğinde ölçümleri yeniden almak gerekir.

