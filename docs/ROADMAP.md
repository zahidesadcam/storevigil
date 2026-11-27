# StoreVigil — Product & Go-To-Market Roadmap

## Positioning

- **One-liner:** Catch broken checkouts, mobile cart bugs, and misfiring ad pixels before they burn your ad spend.
- **Target Audience:**
  1. Direct-to-consumer (DTC) Shopify / WooCommerce brands spending \$1,000+/month on Meta, TikTok, or Google Ads.
  2. Performance marketing & Shopify development agencies managing 5–30 client stores.
- **Why We Win:** Enterprise tools like Noibu charge \$5,000+/month; developer tools like Checkly require writing code. StoreVigil gives non-technical store owners zero-code real-browser monitoring with instant video proof starting at \$49/month.

## Pricing Model (Global USD)

| Tier | Price | Target | Limits |
| :--- | :--- | :--- | :--- |
| **Starter** | \$49 / mo | Solo DTC store | 1 store, hourly mobile + desktop checks, email/Slack alerts, 7-day video replays |
| **Growth** | \$129 / mo | Scaling brand | 3 stores, 15-min checks, coupon & ad pixel verification, WhatsApp/SMS alerts, 30-day history |
| **Agency** | \$349 / mo | Performance & Shopify agencies | 15 stores, white-label client incident reports, multi-channel routing, priority worker queue |

## Engineering Roadmap

### Phase 1 — Core Watchdog Engine & Local SaaS Dashboard (Current)
- [x] Playwright real-browser runner (iPhone mobile + desktop viewports)
- [x] Zero-code storefront flow: Home -> Auto Product Discovery -> Add to Cart -> Cart/Checkout verification
- [x] Video replay (`.webm`) + step-by-step screenshots
- [x] Ad Pixel detection (Meta Pixel, GA4/GTM, TikTok Pixel, Klaviyo) + JS console/network error capture
- [x] Health Score (0–100) + 1-click Outreach / Incident Summary copy
- [x] CLI runner (`npm run audit -- <url>`) for fast real-world store validation

### Phase 2 — 24/7 Cloud Worker & Alerting (Weeks 3–5)
- [ ] Migrate `src/lib/db.ts` to PostgreSQL (Supabase / Neon) + Drizzle ORM
- [ ] Background job scheduler (BullMQ + Redis or Trigger.dev / Railway worker)
- [ ] Real-time alerts: Slack Webhook, Discord, Email (Resend), WhatsApp/SMS
- [ ] Coupon code testing & custom checkout step overrides
- [ ] Storefront screenshot visual diffing

### Phase 3 — Global Monetization & Distribution (Weeks 6–8)
- [ ] Multi-tenant Auth (Clerk / Supabase Auth)
- [ ] Global USD Billing via LemonSqueezy / Paddle (Merchant of Record) + Shopify Billing API
- [ ] Shopify App Store listing (OAuth install, auto-detect store domain & test products)
- [ ] Public "Free Instant Store Check" landing page for organic SEO & viral agency sharing

## Go-To-Market Playbook (First 10 Paying Customers)

1. **Free Error Video Outreach:** Use `npm run audit` on active ad-spending stores (via Meta Ad Library). Whenever a genuine mobile cart bug, slow crash, or missing pixel is caught, send a 20-second clip of the recorded `.webm` replay to the founder/e-com manager.
2. **Agency Partnerships:** Offer 30 days free to 10 boutique Shopify / paid-media agencies managing 10+ stores.
3. **Shopify App Store:** Publish with keywords *"checkout monitoring"*, *"broken cart alert"*, *"store uptime monitor"*.
