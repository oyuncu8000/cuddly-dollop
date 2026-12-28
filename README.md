# Neon Byte Bunny — Süzülme Protokolü

Neon tarz, üçüncü şahıs uçuş oyunu (React Three Fiber + Next.js 14).

## Özellikler

- **Uçuş mekaniği:** WASD / mobil joystick ile hafifçe havalan, yatay pozisyonla süzülerek uç, bırakınca yavaşça in.
- **Starry Night dünya:** Zemin + gökyüzü `starry_night.glb` modelinden; zemin büyüdükçe arazi ölçeklenir.
- **Binalar:** `Asi_archi.glb` — rastgele, aralarında boşluk olacak şekilde yerleşir; zemin büyüdükçe genişleyen halkaya yeni binalar eklenir. Yüksekte uçarken binaların üstünden geçilir, alçakta çarpışma itmesi uygulanır.
- **Şans kutuları:** `Neon Equation Cube.glb` — her 50 saniyede bir gökten bir binaya düşer, çatıda kısa süre bekleyip binanın dibinde süzülerek bekler. Bina başına en fazla 2 kutu (fazlası otomatik silinir).
- **Coin & Skor tablosu:** Kutuya yaklaşıp tıkla → açılma efekti + ses → her zaman +10 coin. Skor tablosu ekranın solunda; kullanıcı adı + coin.
- **Kullanıcı adı:** İlk girişte sorulur; localStorage + Vercel Postgres uyumlu SQL'e kaydedilir (`sql/schema.sql`, `/api/scores`).
- **Patron dash:** `X` (mobil: ekrana çift dokun) → karakter takla atır, önünde `dimension_raid_boss` belirir, parçacık iziyle ileri fırlar, patlama efekti + ses; karakter patlama noktasına ışınlanır. Patlama kimseye zarar vermez.
- **NPC'ler:** `cyberpunk_character.glb` — uçarak rastgele dolaşır, oyuncuya asla yaklaşmaz/temas etmez. Zemin büyüdükçe 1 → 2 → 3, zemin tamamen büyüyünce 4.

## Modeller (zip'e gömülü DEĞİL)

Tüm GLB modeller uzak URL'lerden yüklenir. Oyun ilk açılışta bir indirme
ekranı gösterir; modeller **IndexedDB**'ye kaydedilir (tarayıcı
localStorage'ı metin verisi için ~5 MB ile sınırlıdır, büyük ikili
dosyalar için doğru kalıcı depo IndexedDB'dir). Sonraki girişlerde model
indirilmez, anında önbellekten yüklenir. Modeller CORS başlığı
göndermediği için `/api/glb` proxy rotası üzerinden akıtılır.

## Çalıştırma

```bash
npm install
npm run dev     # http://localhost:3000
```

## Vercel + SQL

- `vercel deploy` sonrası Vercel Postgres (Neon) bağlantısı ekleyin
  (`POSTGRES_URL` env). `/api/scores` tabloyu otomatik oluşturur;
  isterseniz `sql/schema.sql` dosyasını da elle çalıştırabilirsiniz.
- SQL tanımlı değilse oyun çalışmaya devam eder; skorlar localStorage'da yaşar.

## Dev/test paramları (URL)

| Param | Etki |
| --- | --- |
| `?boxEvery=6` | Kutu düşme aralığını 6 sn'ye indirir (varsayılan 50) |
| `?fast=1` | Oyun zamanını hızlandırır (yavaş cihazlarda test için) |
| `?wide=1` | Geniş hata ayıklama kamerası |
| `?min=1` | Starry world modeli olmadan hafif sahne |
| `?worldonly=1` | Sadece dünya modeli |
| `?lite=1` | NPC'ler kapalı |
| `?nofx=1` | Bloom/postprocessing kapalı |
