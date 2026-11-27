# StoreVigil

**24/7 Automated Checkout, Variant, Coupon, Mobile & Ad Pixel Watchdog for E-Commerce Stores.**

StoreVigil simulates real mobile and desktop shoppers on e-commerce stores (Shopify, WooCommerce, and custom storefronts) to catch silent revenue killers—broken Add-to-Cart buttons, variant/size lockouts, mobile popup overlaps, failed checkout redirects, expired promo codes, JavaScript crashes, and misfiring Meta/Google/TikTok ad pixels—before they burn your ad budget.

## Quick Start

```bash
npm install
npx playwright install chromium
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to access the StoreVigil dashboard.

## Commands

### 1. Single Store Live Audit
```bash
npm run audit -- https://allbirds.com mobile
# With optional coupon test:
npm run audit -- https://your-store.com mobile WELCOME10
```

### 2. Batch Store Audit (Outreach Lead Finder)
Audits a list of store URLs and outputs a Markdown report (`data/batch-report-*.md`) with only flagged stores, video replays, and copy-paste outreach messages:
```bash
npm run audit:batch -- sample-stores.txt mobile
```

### 3. 24/7 Background Scheduler Worker & Alerts
Polls due stores based on each store's `checkIntervalMinutes`, runs verified checks (auto-retries once on critical failures to prevent false positives), and dispatches Slack, Discord, or Resend email alerts (with cooldown & recovery notifications):
```bash
npm run worker
# Or run a single pass and exit:
npx tsx src/worker/scheduler.ts --once
```

### 4. Early-Access Waitlist
The landing page pricing buttons open a waitlist form (email, store URL, plan, optional "how do you find out when checkout breaks today?"). Entries are saved to `data/storevigil.json` and are **never exposed over HTTP**. Read them locally:
```bash
npm run waitlist              # readable list + count per plan
npm run waitlist -- --csv     # CSV (redirect with > waitlist.csv)
```

## Analytics isolation (synthetic runs)
By default the synthetic shopper does **not** deliver analytics events: pixel libraries load and fire normally (so detection works), but the outgoing event calls to Meta, GA4, TikTok, Klaviyo and Shopify analytics are answered locally inside the test browser. Merchants' ad and analytics data never receives a fake AddToCart.
```bash
# Opt out for a single CLI audit:
npm run audit -- https://store.com mobile --allow-analytics
# Opt out globally (worker / API):
STOREVIGIL_BLOCK_ANALYTICS=false
```

## Docker & Security Verification

StoreVigil ships with a multi-stage standalone production [Dockerfile](./Dockerfile) (Chromium-only, non-root `node` user, `PORT=8080`, `/api/health` healthcheck) plus SSRF & Public Launch Mode guards (`PUBLIC_LAUNCH_MODE=true`).

```bash
# Run 42 automated SSRF, webhook & admin-guard security tests
npm run verify:security

# Build and run production container locally
docker build -t storevigil:local .
docker run --rm -p 8080:8080 \
  -e PUBLIC_LAUNCH_MODE=true \
  -e ADMIN_TOKEN=your-secret \
  -e RESEND_API_KEY=re_xxxxxxxxx \
  -e WAITLIST_NOTIFY_EMAIL=you@example.com \
  storevigil:local
```

## Optional Environment Variables

See [.env.example](./.env.example) for the complete list (`PUBLIC_LAUNCH_MODE`, `ADMIN_TOKEN`, `RESEND_API_KEY`, `WAITLIST_NOTIFY_EMAIL`, `STOREVIGIL_BLOCK_ANALYTICS`, `MAX_CONCURRENT_CHECKS`, `STOREVIGIL_DATA_DIR`).

See [docs/ROADMAP.md](./docs/ROADMAP.md) for the architecture notes and roadmap.
