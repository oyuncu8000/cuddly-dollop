# Neon Byte Bunny — Süzülme Protokolü

Neon tarz, üçüncü şahıs uçuş oyunu (React Three Fiber + Next.js 14).

## Özellikler

- **Uçuş mekaniği:** WASD / mobil joystick ile hafifçe havalan, yatay pozisyonla süzülerek uç, bırakınca yavaşça in.
- **Neon zemin:** Zemin artık dikişsiz, prosedürel neon ızgara — arenayla birlikte büyür, bozuk/yırtık görünmez. Gök kubbesi `starry_night.glb` modelinden gelir.
- **Binalar:** `Asi_archi.glb` — rastgele, aralarında boşluk olacak şekilde yerleşir; zemin büyüdükçe genişleyen halkaya yeni binalar eklenir. Çarpışma itmesi yoktur: karakter binaların içine serbestçe uçabilir.
- **Şans kutuları:** `Neon Equation Cube.glb` — her 50 saniyede bir gökten bir binaya düşer, çatıda kısa süre bekleyip binanın dibinde süzülerek bekler. Bina başına en fazla 2 kutu (fazlası otomatik silinir).
- **Coin & Skor tablosu:** Kutuya yaklaşıp tıkla → açılma efekti + ses → her zaman +10 coin. Skor tablosu ekranın solunda; kullanıcı adı + coin.
- **Kullanıcı adı:** İlk girişte sorulur; localStorage + Vercel Postgres uyumlu SQL'e kaydedilir (`sql/schema.sql`, `/api/scores`).
- **Patron dash:** `X` (mobil: ekrana çift dokun) → karakter takla atır, önünde `dimension_raid_boss` belirir, parçacık iziyle ileri fırlar, patlama efekti + ses; karakter patlama noktasına ışınlanır. Patlama kimseye zarar vermez.
- **NPC'ler:** `cyberpunk_character.glb` — oyuncuyla aynı yükseklikte (yaklaşık 2.7 birim) uçar; NPC'ler birbirine ve oyuncuya asla temas etmez. Zemin büyüdükçe 1 → 2 → 3, zemin tamamen büyüyünce 4.
- **Oyun menüsü:** `ESC` (mobil: geri tuşu) menüyü açar; oyun tamamen duraklar. Butonlar: Oyuna Devam Et, Grafik Ayarları (Düşük/Orta/Yüksek), Kozmetik (çok yakında).
- **Maden biyomu (yer altı):** Ana dünyada yalnızca `mana_fantasy_teamed_portal.glb` büyü portalı görünur; içinden geçince `mana_fantasy_teamed_portal.glb` büyü portalına yaklaşınca ekran kararıp yer altı mağara biyomuna inilir (kristal damarlar, sarkıtlar, terk edilmiş maden dekoru). Mağaradaki portal kapısından — ve yalnızca oradan — normal dünyaya dönülür (yalnızca oyuncu kullanabilir). Madende alçak süzülme modu: zıplama/yükselme yok. Mağara sahnesi her karede hazır bekler (ışık sayısı sabit) — geçişte takılma/çökme olmaz. Zemin katıdır: karakter hiçbir koşulda zemine sızamaz.
- **NPC maden döngüsü:** NPC'ler ara ara maden girişine uçar, yer altına inip bir kristal damarda **55 saniye** çalışır. Dönmeye karar verdiklerinde kafalarının üstünde parlayan `diamond.glb` belirir — bu NPC'nin elmas taşıdığı anlamına gelir. Elmaslı NPC'ye **sağ tık** (mobil: NPC'ye **çift dokun**) → **+15 puan**.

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
