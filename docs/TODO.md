# Ertelenen Isler

## ~~1. PostgreSQL'e Gecis~~ (TAMAMLANDI)

Hibrit yaklasim: PostgreSQL + PostGIS kalici veri icin (routes, stations, route_stations, schedule_entries, learned_travel_times, meta), Redis kisa omurlu cache icin (live data, bus arrivals). `docker-compose.yml` ile PostGIS container, `DatabaseService` ve Fastify plugin eklendi.

## ~~2. Yurume API'si Entegrasyonu~~ (TAMAMLANDI)

GraphHopper Docker entegrasyonu tamamlandi. `WalkingService` sinifi gercek yurume mesafesi ve suresi hesaplar. GraphHopper erisilemediginde Haversine'a otomatik fallback yapar. LRU cache ile tekrarlayan sorgular onbelleklenir. `TravelTimeEstimator` ve `GraphBuilder` guncellendi.

## ~~3. Canli Veriden Sure Ogrenme~~ (TAMAMLANDI)

`syncLiveData()` icinde `processLiveObservations()` methodu `checkInTime`/`checkOutTime` verilerinden duraklar arasi gercek sureleri ogrenip `TravelTimeEstimator.recordObservedTime()` ile besliyor. Ogrenen sureler PostgreSQL `learned_travel_times` tablosuna kaydedilip yeniden baslatmada yukleniyor.

## ~~4. Cizelge Verisinin RAPTOR'a Entegrasyonu~~ (TAMAMLANDI)

Schedule verisi PostgreSQL'de saklanip `getScheduleHeadways()` ile hat basi ortalama sefer araligi (headway) hesaplaniyor. RAPTOR'da binis zamanina `headway / 2` kadar bekleme suresi ekleniyor. Schedule verisi olmayan hatlar icin varsayilan headway (`DEFAULT_HEADWAY_S = 900s`) kullaniliyor.

## ~~5. Vitest Testleri~~ (TAMAMLANDI)

7 test dosyasi, 66 test:
- `haversine.test.ts` - mesafe, yurume suresi, bounding box
- `route-filter.test.ts` - hat siniflandirma ve filtreleme
- `time.test.ts` - zaman ayrıştırma ve formatlama
- `types.test.ts` - addToBag Pareto filtreleme
- `travel-time-estimator.test.ts` - tahmin, ogrenme, export/import
- `raptor.test.ts` - direkt rota, aktarmali rota, bekleme suresi
- `graph-builder.test.ts` - graf olusturma, transfer kenarlari
