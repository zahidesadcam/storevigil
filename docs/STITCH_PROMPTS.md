# StoreVigil — Google Stitch UI Design Prompts (3 Core Pages)

Use all three prompts inside the **same Stitch project** so fonts, dark obsidian surfaces, emerald accents, and component proportions stay 100% consistent across the entire SaaS.

## Shared Design System Anchor (Included in All 3 Prompts)
- **Aesthetic:** Precision observability SaaS (Linear / Better Stack / Vercel Dark inspired — ultra-clean, high-contrast, trustworthy, zero gimmicky gradients or clutter)
- **Palette:** Deep obsidian background `#090C12`, elevated card surface `#101520`, crisp 1px borders `#232D42`, primary brand accent Emerald `#10B981`, semantic status colors (Healthy Emerald `#10B981`, Warning Amber `#F59E0B`, Critical Crimson `#F43F5E`), text primary `#F1F5F9`, muted `#94A3B8`
- **Typography:** Inter for UI/headings + JetBrains Mono for URLs, HTTP codes, health scores, and `<script>` snippets

---

## Prompt 1 — SaaS Landing Page (`/`)

```text
Design a high-converting, dark-mode B2B SaaS landing page for "StoreVigil" — an Automated E-Commerce Checkout Watchdog & Real User Error Guard for Shopify and DTC brands.

Visual style: Precision developer/observability aesthetic inspired by Linear and Better Stack. Deep obsidian background (#090C12), sleek card surfaces (#101520), crisp 1px borders (#232D42), emerald green primary accent (#10B981), clean sans-serif typography (Inter) paired with monospace metrics (JetBrains Mono).

Layout sections (top to bottom):
1. Sticky Top Navigation Bar: Left shield-check icon + "StoreVigil" wordmark; center links ("How It Works", "Real User Beacon", "Pricing"); right "Log In" ghost link and emerald "Open Dashboard ->" CTA button.
2. Hero Section (Centered, spacious):
   - Pill badge: "Synthetic Checkout Watchdog + 1-Line Real User Error Guard"
   - Bold headline: "Catch silent checkout bugs & broken pixels before they burn your ad spend."
   - Subheadline explaining that uptime monitors only check HTTP 200, while StoreVigil simulates real iPhone shoppers through Add-to-Cart & Checkout with video replay AND captures real shopper JS/CORS/cart errors via a 1-line script.
   - Interactive Hero Input Bar (prominent glass/obsidian container): Store URL input ("Enter any Shopify store URL..."), segmented iPhone / Desktop toggle, and emerald "Free Live Check" button.
   - Underneath the input bar: a row of clickable live sample report pills showing store domain + colored status dot + monospace score (e.g., "deathwishcoffee.com 100/100", "ridge.com 74/100", "alphapaw.com 100/100").
   - Below hero: a realistic dark-mode product preview frame showing a split-view mobile video replay + 5-step green/amber checkout funnel timeline + a captured CORS API alert.
3. "Two Layers of Protection" 3-Column Bento Grid:
   - Card 1: "24/7 Synthetic Shopper + Video Replay" (iPhone & Desktop checkout simulation every 15–60 min)
   - Card 2 (highlighted emerald border): "1-Line Real User Error Beacon (<3 KB)" showing a crisp monospace `<script async src="..."></script>` preview catching real `/cart/add.js` 500s and CORS blocks with zero false alarms.
   - Card 3: "Verified Alerts & Pixel Audits" (Auto-retry verification before paging Slack, Discord, or Email + Meta/GA4/TikTok pixel checks).
4. Transparent 3-Tier Pricing Section ("Enterprise Checkout Protection Without the $5,000/mo Tag"):
   - Starter ($49/mo · 1 store), Growth ($129/mo · 3 stores, highlighted "Most Popular" badge), Agency ($349/mo · 15 client stores + white-label reports). All with "Start 14-Day Free Trial" buttons.
5. Minimal Dark Footer with StoreVigil brand and links.
```

---

## Prompt 2 — Monitoring Control Panel (`/dashboard`)

```text
Design a sleek, high-density dark-mode B2B SaaS monitoring dashboard for "StoreVigil" (/dashboard) matching the exact Linear / Better Stack precision aesthetic: deep obsidian background (#090C12), card surfaces (#101520), subtle 1px borders (#232D42), emerald accent (#10B981), amber warnings (#F59E0B), crimson incidents (#F43F5E), Inter + JetBrains Mono typography.

Layout structure:
1. Top Utility Header: Left StoreVigil shield logo + "v0.5 Pro" badge; right controls: "Landing" link, "Live Polling: ON" status pill with subtle pulsing dot, icon Refresh button, and emerald "+ Add Store" primary button.
2. Compact Instant Store Check Bar: Single horizontal card with URL input, optional Coupon Code input, iPhone/Desktop segmented switch, and emerald "Run Live Check" CTA.
3. 4-Column KPI Summary Strip:
   - "Active Watchers" (3 / 4)
   - "Synthetic Runs" (142)
   - "Live Shopper Errors" (2 — amber highlight)
   - "Avg Health Score" (88/100)
4. Monitored Stores Data Table: Clean dark table with columns: Store (name + platform pill like SHOPIFY + external link), Schedule & Alerts ("Every 30m · Active" + Slack/Discord bell badge), Device (iPhone/Desktop icon), Status & History (colored status pill + 10 vertical mini uptime/sparkline history bars in green/amber/red), monospace Score (e.g., 100/100), and compact Action buttons (Run, Pause, Edit pencil, Delete).
5. "1-Line Real User Error Beacon (Zero False Alarms)" Card:
   - Top row with store selector dropdown and amber "Simulate Real Shopper Error" test button.
   - Monospace code box displaying `<script async src="https://storevigil.app/api/beacon.js?store=str_demo"></script>` with a right-aligned "Copy Snippet" button.
   - Compact live event feed underneath showing real-time incoming rows with red `CART API ERROR` / `CORS ERROR` badges, store name, monospace error message, device, and relative timestamp.
6. Split-View Run History & Inspector (4 cols left / 8 cols right):
   - Left column: scrollable list of recent check runs (selected card highlighted with emerald border).
   - Right column: Detailed Run Inspector with header badges ("Healthy · 100/100", "MOBILE", "Verified (1 retry)"), "Shareable Report" + "Copy Technical Note" buttons, 6-step Shopper Funnel Verification timeline with ms timings, side-by-side embedded mobile `<video>` Browser Replay player + Ad Pixels 2x2 grid (Meta, GA4/GTM, TikTok, Klaviyo) + monospace Runtime/Console/Network error box, and a 4-thumbnail row of captured step screenshots at the bottom.
```

---

## Prompt 3 — Shareable Engineering Report Page (`/report/[id]`)

```text
Design a clean, executive-ready, public shareable engineering report page for "StoreVigil" (/report/[id]) that a Shopify store founder or agency can open via a direct link without logging in.

Visual style: Matches StoreVigil's dark obsidian observability aesthetic (#090C12 canvas, #101520 elevated cards, #232D42 borders, #10B981 emerald, #F59E0B amber, #F43F5E crimson, Inter + JetBrains Mono). Clean, trustworthy, zero salesy hype — feels like a Stripe/Cloudflare/Vercel diagnostic report.

Layout structure:
1. Minimal Top Bar: Left StoreVigil shield icon + "StoreVigil Report"; right "Copy Shareable Link" secondary button and emerald "Dashboard ->" button.
2. Executive Summary Card:
   - Left: Store domain title ("eu.ridge.com"), status pill ("Technical Warnings · 74/100"), platform/device tag ("MOBILE · SHOPIFY"), clickable store URL, run duration ("16.9s"), and UTC timestamp.
   - Right: Prominent monospace Health Score dial/box ("74 / 100").
   - Bottom row inside the card: 3 crisp surgical status cards side-by-side:
     - "1. Checkout & Cart Flow" -> Emerald "Verified End-to-End"
     - "2. Runtime & API Health" -> Amber "1 JS Crash · 1 CORS Block"
     - "3. Ad Pixels & Attribution" -> "Meta · GA4 · TikTok · Klaviyo"
3. Two-Column Evidence Section (7 cols left / 5 cols right):
   - Left column:
     - "Step-by-Step Shopper Verification" card listing 6 clean step rows (Storefront Load, Product Page, Variant Selection, Add to Cart, Checkout Reachability, Ad Pixels & JS Health) with green check / amber warning icons, concise descriptions, and right-aligned monospace millisecond timings.
     - "Captured Runtime, CORS & Network Diagnostics" card showing color-coded monospace log blocks (`[JS CRASH]`, `[CONSOLE]` CORS error highlight, `[HTTP 500]`).
   - Right column:
     - "Recorded Browser Replay" card featuring a framed vertical iPhone video player with playback controls.
     - "Captured Step Screenshots" 2x2 thumbnail grid with clean step labels below each screenshot.
4. Bottom Conversion Banner Card (subtle emerald border):
   - "Monitor eu.ridge.com 24/7 + Capture Real Shopper Errors"
   - Short copy mentioning the 1-line StoreVigil Beacon script & Slack/Discord alerts + emerald "Set Up 24/7 Watchdog ->" button.
```
