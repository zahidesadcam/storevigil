# StoreVigil — Proje Özeti

## Özet Durum (v0.5.2)
- **Ne Yapar?** E-ticaret mağazaları (Shopify, WooCommerce, DTC) için 2 katmanlı gelir koruması:
  1. **7/24 Sentetik Playwright Bekçisi:** iPhone/Desktop tarayıcıyla Anasayfa → Ürün → Varyant → Sepet → Ödeme → Kupon → Reklam Pikselleri testi + `.webm` video kaydı + Auto-Retry + Analytics İzolasyonu.
  2. **1 Satırlık Gerçek Kullanıcı Hata İzleme (`StoreVigil Beacon / RUM`):** `<3 KB` async script (`/api/beacon.js` → `/api/ingest`) ile gerçek müşteri JS/CORS/`/cart/add.js` hatalarını gürültü filtreli yakalar ve Slack/Discord/E-posta alarmı tetikler.
  3. **Üretim Güvenliği & Docker:** SSRF koruması (`127.0.0.1`, RFC1918, `169.254.169.254`), `PUBLIC_LAUNCH_MODE` koruması, 42 otomatik güvenlik testi ve multi-stage Chromium `Dockerfile`.
- **Mevcut Rotalar:** `/` (Landing + Free Live Check + Waitlist), `/dashboard` (Kontrol Paneli + Canlı RUM Akışı), `/report/[id]` (Paylaşılabilir 3 katmanlı teknik rapor), `/api/health`.

## Komutlar
- `npm run dev` — Web sunucusu (`http://localhost:3000`)
- `npm run worker` — 7/24 zamanlayıcı & alarm worker
- `npm run audit -- <url> [mobile|desktop] [coupon]` — Tekli canlı mağaza testi
- `npm run audit:batch -- target-stores.txt mobile` — Toplu tarama & Markdown rapor
- `npm run typecheck && npm run build` — Tip ve üretim derleme doğrulaması
