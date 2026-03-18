# Denizli Ulasim API

**Base URL**: `http://localhost:3100`
**Swagger UI**: `http://localhost:3100/docs`

---

## Mimari

Hibrit veri katmani:

- **PostgreSQL + PostGIS**: Kalici veriler (duraklar, hatlar, hat duraklari, cizelge, ogrenilen seyahat sureleri, meta)
- **Redis**: Kisa omurlu cache (canli otobus konumlari, durak varis bilgileri -- TTL 30-60s)
- **GraphHopper**: Gercek yurume mesafesi/suresi hesaplama (opsiyonel, yoksa Haversine fallback)

---

## Hata Formati

Tum endpointler hata durumunda ayni formati dondurur:

```json
{
  "error": "VALIDATION_ERROR",
  "message": "Aciklayici hata mesaji",
  "statusCode": 400
}
```

| Kod | HTTP | Aciklama |
|-----|------|----------|
| `VALIDATION_ERROR` | 400 | Gecersiz parametre |
| `ROUTE_NOT_FOUND` | 404 | Rota bulunamadi |
| `DATA_NOT_READY` | 503 | Sistem henuz hazir degil, biraz sonra tekrar deneyin |
| `DENIZLI_API_ERROR` | 502 | Belediye API'sine erisilemiyor |
| `INTERNAL_ERROR` | 500 | Beklenmeyen hata |

---

## POST /api/route

Iki nokta arasinda toplu tasima rotasi hesaplar. McRAPTOR algoritmasi ile Pareto-optimal alternatifler dondurur.

Rotalama suresi cizelge verilerinden hesaplanan bekleme suresini (headway/2) icerir. Yurume mesafeleri GraphHopper mevcutsa gercek yurume rotasindan, degilse Haversine yaklasik mesafesinden (1.3x detour carpani ile) hesaplanir. Seyahat sureleri canli veriden ogrenen tahminler mevcutsa onlari kullanir.

### Request

```json
{
  "origin": { "lat": 37.784, "lng": 29.084 },
  "destination": { "lat": 37.743, "lng": 29.108 },
  "departureTime": "2026-03-18T15:00:00",
  "maxTransfers": 2,
  "maxWalkingDistance": 500
}
```

| Alan | Tip | Zorunlu | Varsayilan | Aciklama |
|------|-----|---------|------------|----------|
| `origin` | `LatLng` | evet | - | Baslangic koordinati |
| `destination` | `LatLng` | evet | - | Hedef koordinati |
| `departureTime` | `string` | hayir | simdiki zaman | ISO 8601 formati |
| `maxTransfers` | `integer` | hayir | 2 | 0-4 arasi |
| `maxWalkingDistance` | `integer` | hayir | 500 | 100-2000 metre arasi |

### Response

```json
{
  "journeys": [ Journey ],
  "origin": { "lat": 37.784, "lng": 29.084 },
  "destination": { "lat": 37.743, "lng": 29.108 }
}
```

### Journey

```json
{
  "totalDurationSeconds": 1154,
  "totalWalkingSeconds": 87,
  "totalWalkingMeters": 108,
  "transferCount": 2,
  "departureTime": "17:01",
  "arrivalTime": "17:20",
  "legs": [ Leg ],
  "transferAlternatives": [ TransferAlternative ]
}
```

| Alan | Tip | Aciklama |
|------|-----|----------|
| `totalDurationSeconds` | `integer` | Toplam yolculuk suresi (yurume + bekleme + otobus, saniye) |
| `totalWalkingSeconds` | `integer` | Toplam yurume suresi (saniye) |
| `totalWalkingMeters` | `integer` | Toplam yurume mesafesi (metre) |
| `transferCount` | `integer` | Aktarma sayisi (0 = direkt) |
| `departureTime` | `string` | Kalkis saati (HH:MM) |
| `arrivalTime` | `string` | Varis saati (HH:MM) |

> `totalDurationSeconds` cizelge verisi mevcutsa hat basi ortalama bekleme suresini (headway/2) icerir. Cizelge verisi yoksa varsayilan 15 dk bekleme (DEFAULT_HEADWAY_S/2) kullanilir.

### Leg

Her bacak ya yurume ya da otobus binisidir.

**Yurume bacagi:**

```json
{
  "type": "walk",
  "from": { "stationName": "Origin", "lat": 37.784, "lng": 29.084 },
  "to": { "stationId": 31, "stationName": "BAYRAMYERİ MEYDANI", "lat": 37.783969, "lng": 29.084127 },
  "durationSeconds": 10,
  "distanceMeters": 12,
  "departureTime": "17:01",
  "arrivalTime": "17:01"
}
```

**Otobus bacagi:**

```json
{
  "type": "bus",
  "from": { "stationId": 31, "stationName": "BAYRAMYERİ MEYDANI", "lat": 37.783969, "lng": 29.084127 },
  "to": { "stationId": 15, "stationName": "VALİLİK", "lat": 37.782507, "lng": 29.084847 },
  "durationSeconds": 65,
  "lineCode": "310",
  "lineName": "310-BAYRAMYERİ-BAHÇELİEVLER-GÖVEÇLİK",
  "stopCount": 1,
  "departureTime": "17:01",
  "arrivalTime": "17:02",
  "liveInfo": { ... }
}
```

| Alan | Tip | Walk | Bus | Aciklama |
|------|-----|------|-----|----------|
| `type` | `"walk" \| "bus"` | evet | evet | Bacak tipi |
| `from.stationId` | `integer?` | hayir | evet | Binis durak ID (`null` = Origin) |
| `from.stationName` | `string` | evet | evet | Binis noktasi adi |
| `from.lat`, `from.lng` | `number` | evet | evet | Koordinat |
| `to.stationId` | `integer?` | hayir | evet | Inis durak ID (`null` = Destination) |
| `to.stationName` | `string` | evet | evet | Inis noktasi adi |
| `to.lat`, `to.lng` | `number` | evet | evet | Koordinat |
| `durationSeconds` | `integer` | evet | evet | Sure (saniye) |
| `distanceMeters` | `integer?` | evet | hayir | Yurume mesafesi (GraphHopper veya Haversine) |
| `lineCode` | `string?` | hayir | evet | Hat kodu (ornegin "310") |
| `lineName` | `string?` | hayir | evet | Hat adi |
| `stopCount` | `integer?` | hayir | evet | Kac durak |
| `departureTime` | `string` | evet | evet | HH:MM |
| `arrivalTime` | `string` | evet | evet | HH:MM |
| `liveInfo` | `LiveInfo?` | hayir | evet | Canli otobus bilgisi (null olabilir) |

> Yurume mesafesi GraphHopper mevcutsa gercek yurume rotasindan hesaplanir. Yoksa Haversine mesafesi x1.3 detour carpani kullanilir.

### LiveInfo

Bir otobus bacaginin binis duragindaki canli otobus bilgisi. Her zaman mevcut olmayabilir.

```json
{
  "nextBus": {
    "plate": "20 BL 944/M-944",
    "estimatedArrivalSeconds": 322,
    "remainingStops": 3,
    "isScheduled": false
  },
  "alternativeBuses": [
    {
      "plate": "EnYakinKalkis",
      "estimatedArrivalSeconds": 1200,
      "remainingStops": 10,
      "isScheduled": true
    }
  ]
}
```

| Alan | Tip | Aciklama |
|------|-----|----------|
| `nextBus` | `object \| null` | Duraga en yakin otobus |
| `nextBus.plate` | `string` | Plaka ("EnYakinKalkis" = henuz kalkmamiş) |
| `nextBus.estimatedArrivalSeconds` | `integer` | Tahmini varis suresi (saniye) |
| `nextBus.remainingStops` | `integer` | Kalan durak sayisi |
| `nextBus.isScheduled` | `boolean` | `true` = planlanan sefer, `false` = yoldaki otobus |
| `alternativeBuses` | `array` | Sonraki otobusler (ayni format, bos olabilir) |

### TransferAlternative

Aktarma noktasinda, journey'deki hattın yerine binebilecek alternatif hatlar. Ayni duraga giden hatlar gruplanmis olarak sunulur.

```json
{
  "afterLegIndex": 0,
  "transferStopName": "VALİLİK",
  "originalLine": "810",
  "alternatives": [
    {
      "lineCodes": ["120", "130D", "140D", "190", "220"],
      "alightAt": "MERKEZ ORTAOKULU",
      "alightStationId": 3,
      "distanceToTargetMeters": 0
    },
    {
      "lineCodes": ["450D"],
      "alightAt": "ÜNİVERSİTE HASTANESİ",
      "alightStationId": 96,
      "distanceToTargetMeters": 54
    }
  ]
}
```

| Alan | Tip | Aciklama |
|------|-----|----------|
| `afterLegIndex` | `integer` | Bu alternatifler `legs` dizisindeki hangi bus leg'den sonra gecerli |
| `transferStopName` | `string` | Aktarma duragi adi |
| `originalLine` | `string` | Journey'deki sonraki hattın kodu (buna alternatifler sunuluyor) |
| `alternatives[].lineCodes` | `string[]` | Ayni duraga giden hatlar (gruplanmis) |
| `alternatives[].alightAt` | `string` | Inis duragi adi |
| `alternatives[].alightStationId` | `integer` | Inis duragi ID |
| `alternatives[].distanceToTargetMeters` | `integer` | Inis duragindan hedefe mesafe (0 = tam eslesme) |

> Tam eslesen alternatif (0m) varsa, uzak olanlar (>100m) budanir.
> Ayni base numarali hatlar (ornegin 120/120D) dedup edilir.

---

## GET /api/stations/nearby

Verilen koordinata yakin duraklari dondurur.

### Query Parametreleri

| Parametre | Tip | Zorunlu | Varsayilan | Aciklama |
|-----------|-----|---------|------------|----------|
| `lat` | `number` | evet | - | Enlem (-90 ile 90) |
| `lng` | `number` | evet | - | Boylam (-180 ile 180) |
| `radius` | `integer` | hayir | 500 | Metre (50-2000) |

### Ornek

`GET /api/stations/nearby?lat=37.784&lng=29.084&radius=300`

### Response

```json
{
  "stations": [
    {
      "stationId": 31,
      "stationName": "BAYRAMYERİ MEYDANI",
      "lat": 37.783969,
      "lng": 29.084127,
      "distanceMeters": 4,
      "routes": ["110", "110D", "111", "310", "310D", "380", "520"]
    }
  ]
}
```

Sonuclar mesafeye gore siralanir (en yakin ilk).

---

## GET /api/stations/all

Tum duraklari alfabetik sirada dondurur. Durak secici/arama bilesenlerinde kullanilir.

### Response

```json
{
  "stations": [
    {
      "stationId": 653,
      "stationName": "ALP SİTESİ",
      "lat": 37.794164,
      "lng": 29.045876,
      "routes": ["440", "440D"]
    }
  ],
  "total": 1429
}
```

> Bu endpoint ~1400 durak dondurur. Frontend'de cache'lenip filtrelenmesi onerilir.

---

## GET /api/live/:lineCode

Bir hattaki otobuslerin anlik konumlarini dondurur.

### Path Parametreleri

| Parametre | Tip | Aciklama |
|-----------|-----|----------|
| `lineCode` | `string` | Hat kodu (ornegin "320", "T1") |

### Ornek

`GET /api/live/320`

### Response

```json
{
  "buses": [
    {
      "plate": "20 BL 241/O-241",
      "lat": 37.77889,
      "lng": 29.06141,
      "speed": 28,
      "direction": 252,
      "lastUpdate": "2026-03-18T15:37:50",
      "routeCode": "320",
      "currentStopId": 417,
      "ignition": true
    }
  ],
  "lineCode": "320"
}
```

| Alan | Tip | Aciklama |
|------|-----|----------|
| `plate` | `string` | Arac plakasi |
| `lat`, `lng` | `number` | Anlik konum |
| `speed` | `number` | km/h (0 = duruyor) |
| `direction` | `number` | Derece, 0-360 (kuzey=0, saat yonunde) |
| `lastUpdate` | `string` | Son konum guncelleme zamani (ISO 8601) |
| `routeCode` | `string` | Hat kodu |
| `currentStopId` | `integer` | Son ugradigi durak ID (0 = bilinmiyor) |
| `ignition` | `boolean` | Motor acik/kapali |

---

## GET /api/health

Sistem saglik kontrolu. UI'da "sistem hazir mi" kontrolu icin kullanilir.

### Response

```json
{
  "status": "healthy",
  "ready": true,
  "graph": {
    "stops": 1429,
    "routes": 93,
    "transferEdges": 13234
  },
  "spatialIndex": {
    "size": 1429
  },
  "estimator": {
    "learnedEdges": 142
  },
  "headways": {
    "routesWithData": 45
  },
  "meta": {
    "lastStaticSync": "2026-03-18T13:57:52.582Z",
    "routeCount": "93",
    "stopCount": "1429",
    "transferEdges": "13234",
    "excludedRoutes": "48",
    "lastLiveSync": "2026-03-18T13:59:23.709Z",
    "lastScheduleSync": "2026-03-18T13:57:54.657Z",
    "scheduleEntries": "312",
    "headwayRoutes": "45"
  }
}
```

| Alan | Tip | Aciklama |
|------|-----|----------|
| `status` | `"healthy" \| "initializing"` | Sistem durumu |
| `ready` | `boolean` | `false` iken diger endpointler 503 dondurur |
| `graph.stops` | `integer` | Graftaki durak sayisi |
| `graph.routes` | `integer` | Graftaki hat sayisi (gece/takviye hatlari haric) |
| `graph.transferEdges` | `integer` | Transfer baglantisi sayisi |
| `estimator.learnedEdges` | `integer` | Canli veriden ogrenen duraklar arasi sure sayisi |
| `headways.routesWithData` | `integer` | Cizelge verisi bulunan hat sayisi |
| `meta.lastStaticSync` | `string` | Son statik veri guncelleme zamani |
| `meta.lastLiveSync` | `string` | Son canli veri guncelleme zamani |
| `meta.lastScheduleSync` | `string` | Son cizelge veri toplama zamani |
| `meta.excludedRoutes` | `string` | Exclude edilen hat sayisi |
| `meta.scheduleEntries` | `string` | Biriken cizelge kaydi sayisi |
| `meta.headwayRoutes` | `string` | Headway hesaplanan hat sayisi |

> Meta verileri PostgreSQL'de saklanir. `estimator.learnedEdges > 0` ise canli veriden ogrenen seyahat sureleri aktif demektir.

---

## Ortak Tipler

### LatLng

```typescript
{ lat: number, lng: number }
```

Denizli merkez civarinda beklenen degerler: `lat` ~37.7-37.8, `lng` ~29.0-29.2

### Hat Kodlari

- Sayisal: `"110"`, `"320"`, `"440"` -- Normal hatlar
- D suffix: `"110D"`, `"320D"` -- Ayni hattın donus yonu
- T prefix: `"T1"`, `"T2"`, `"T3"` -- Tramvay hatlari
- 9xx: `"910"`, `"930"` -- Gece hatlari (rotalamadan haric)
- 5'e bolunmeyen: `"111"`, `"141"` -- Takviye hatlari (rotalamadan haric)

---

## Altyapi

### Gereksinimler

| Servis | Zorunlu | Aciklama |
|--------|---------|----------|
| PostgreSQL + PostGIS | evet | Kalici veri deposu (`docker compose up -d postgres`) |
| Redis | evet | Kisa omurlu cache (`devbox run redis:start`) |
| GraphHopper | hayir | Gercek yurume mesafesi, yoksa Haversine fallback (`docker compose up -d graphhopper`) |

### Ortam Degiskenleri

| Degisken | Varsayilan | Aciklama |
|----------|------------|----------|
| `DATABASE_URL` | `postgres://denizli:denizli_dev@localhost:5432/denizli_ulasim` | PostgreSQL baglanti stringi |
| `REDIS_HOST` | `127.0.0.1` | Redis sunucusu |
| `GRAPHHOPPER_URL` | `http://localhost:8989` | GraphHopper API adresi |
| `DEFAULT_HEADWAY_S` | `900` | Cizelge verisi olmayan hatlar icin varsayilan sefer araligi (saniye) |
| `SYNC_LIVE_INTERVAL_MS` | `30000` | Canli veri guncelleme araligi |
| `SYNC_SCHEDULE_INTERVAL_MS` | `600000` | Cizelge veri toplama araligi |
| `SCHEDULE_RETENTION_DAYS` | `7` | Cizelge verisi saklama suresi (gun) |
