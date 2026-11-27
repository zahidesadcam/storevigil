import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { chromium, type BrowserContext, type Page } from "playwright";
import { getDataDir } from "./db";
import type {
  CheckRun,
  CheckStatus,
  DeviceProfile,
  NetworkFailure,
  PixelReport,
  StepResult,
  StorePlatform,
} from "./types";

export interface WatchdogOptions {
  storeId?: string;
  storeName?: string;
  url: string;
  productUrl?: string;
  couponCode?: string;
  device?: DeviceProfile;
  timeoutMs?: number;
  /**
   * When true (default) the synthetic shopper never delivers analytics events to
   * Meta / GA4 / TikTok / Klaviyo / Shopify analytics. The outgoing request is still
   * observed (so we can verify the pixel fired) but is answered locally, so the
   * merchant's real ad and analytics data never receives a fake AddToCart.
   * Opt out with `blockAnalyticsDispatch: false` or env STOREVIGIL_BLOCK_ANALYTICS=false.
   */
  blockAnalyticsDispatch?: boolean;
}

export interface VerifiedWatchdogOptions extends WatchdogOptions {
  verifyOnCritical?: boolean;
  retryDelayMs?: number;
}

export function normalizeStoreUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Store URL is required.");
  }
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const parsed = new URL(withProtocol);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS URLs are supported.");
  }
  return (
    parsed.origin +
    (parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, ""))
  );
}

async function dismissCommonPopups(page: Page): Promise<void> {
  // Handle cookie banners, geo/shipping selectors, and promotional popups (EN + TR)
  const popupSelectors = [
    // Turkish cookie/consent banners (matches button, a, or div)
    'text=/^Tümünü Kabul Et$/i',
    'text=/^Kabul Et$/i',
    'button:has-text("Onayla")',
    'button:has-text("Tamam")',
    // English cookie & geo/shipping modals (e.g. "Where are we shipping to? -> CONFIRM")
    'button:has-text("Accept All")',
    'button:has-text("Accept Cookies")',
    'button:has-text("Allow All")',
    'button:has-text("Accept")',
    'text=/^CONFIRM$/i',
    'button:has-text("Confirm")',
    'button:has-text("Got it")',
    'button:has-text("No thanks")',
    'button:has-text("Continue")',
    // Explicit modal close buttons
    '[role="dialog"] button[aria-label*="close" i]',
    '[class*="modal" i] button[aria-label*="close" i]',
    '[class*="modal" i] button[class*="close" i]',
    '[class*="popup" i] button[class*="close" i]',
    'button[aria-label*="close" i]',
    'button[aria-label*="dismiss" i]',
    'button[data-testid*="close" i]',
  ];

  for (const selector of popupSelectors) {
    try {
      const locator = page.locator(selector).first();
      if (await locator.isVisible({ timeout: 220 })) {
        await locator.click({ timeout: 600 }).catch(() => {});
        await page.waitForTimeout(250);
      }
    } catch {
      // ignore popup misses
    }
  }

  // Send Escape once to close any remaining dialog overlay
  await page.keyboard.press("Escape").catch(() => {});
}

const NON_STANDARD_PRODUCT_RX =
  /\b(gift\s*(card|with\s*purchase|box|wrap)?|free\s*gift|gwp|custom|personaliz\w*|monogram|upload|engraving|build[\s-]your|sample|donation|shipping\s*protection|package\s*protection|route\s*protection|warranty|tip)\b/i;

async function discoverShopifyProduct(
  origin: string
): Promise<{ url: string; variantId?: number; variantTitle?: string } | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${origin}/products.json?limit=30`, {
      signal: controller.signal,
      headers: {
        "User-Agent": "StoreVigil/0.2 (+https://storevigil.app)",
        Accept: "application/json",
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      products?: Array<{
        handle?: string;
        title?: string;
        product_type?: string;
        tags?: string[] | string;
        variants?: Array<{
          id?: number;
          title?: string;
          available?: boolean;
          price?: string;
        }>;
      }>;
    };
    const products = data.products ?? [];

    const isStandardProduct = (p: NonNullable<typeof data.products>[number]) => {
      const tagsStr = Array.isArray(p.tags) ? p.tags.join(" ") : p.tags || "";
      const meta = `${p.title || ""} ${p.handle || ""} ${p.product_type || ""} ${tagsStr}`;
      return !NON_STANDARD_PRODUCT_RX.test(meta);
    };

    // Pass 1: Standard, in-stock product with real price >= $5
    for (const p of products) {
      if (!p.handle || !isStandardProduct(p)) continue;
      const availableVariant = p.variants?.find(
        (v) => v.available && v.id && (!v.price || Number(v.price) >= 5)
      );
      if (availableVariant) {
        return {
          url: `${origin}/products/${p.handle}`,
          variantId: availableVariant.id,
          variantTitle: availableVariant.title,
        };
      }
    }

    // Pass 2: Any in-stock product
    for (const p of products) {
      if (!p.handle) continue;
      const availableVariant = p.variants?.find((v) => v.available && v.id);
      if (availableVariant) {
        return {
          url: `${origin}/products/${p.handle}`,
          variantId: availableVariant.id,
          variantTitle: availableVariant.title,
        };
      }
    }

    const fallback = products.find((p) => p.handle);
    return fallback?.handle ? { url: `${origin}/products/${fallback.handle}` } : null;
  } catch {
    return null;
  }
}

async function discoverShopifyVariantForUrl(
  productUrl: string
): Promise<{ variantId: number; title?: string } | null> {
  try {
    const parsed = new URL(productUrl);
    if (!parsed.pathname.includes("/products/")) return null;
    const cleanPath = parsed.pathname.replace(/\/$/, "");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${parsed.origin}${cleanPath}.js`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      variants?: Array<{ id?: number; title?: string; available?: boolean }>;
    };
    const available = data.variants?.find((v) => v.available && v.id);
    return available?.id
      ? { variantId: available.id, title: available.title }
      : null;
  } catch {
    return null;
  }
}

async function scanPageForProductLink(
  page: Page,
  origin: string
): Promise<string | null> {
  try {
    return await page.evaluate((baseOrigin) => {
      const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"));

      // 1. Direct URL patterns (global + Turkish e-commerce stores)
      const productUrlPatterns = [
        /\/products\/[^/?#]+/i,
        /\/product\/[^/?#]+/i,
        /\/urun\/[^/?#]+/i,
        /\/urunler\/[^/?#]+\/[^/?#]+/i,
        /-p-\d+/i,
        /\/p-\d+/i,
        /\/p\/[^/?#]+/i,
        /\/dp\/[^/?#]+/i,
        /\/item\/[^/?#]+/i,
      ];

      for (const a of anchors) {
        const href = a.href;
        if (!href || !href.startsWith(baseOrigin)) continue;
        if (/\/(cart|sepet|account|hesap|login|giris|search|ara|blog|help|yardim)/i.test(href)) {
          continue;
        }
        if (productUrlPatterns.some((rx) => rx.test(href))) {
          return href.split("#")[0];
        }
      }

      // 2. Smart Product Card fallback: an <a> inside a card/container with an image AND a currency price
      const priceRegex = /(\d[\d.,]*\s*(TL|₺|USD|EUR|GBP))|(([$€£₺])\s*\d[\d.,]*)/i;
      for (const a of anchors) {
        const href = a.href;
        if (!href || !href.startsWith(baseOrigin) || href === `${baseOrigin}/`) continue;
        if (/\/(cart|sepet|account|hesap|login|giris|search|ara|blog|help|yardim|kampanya)/i.test(href)) {
          continue;
        }
        const card =
          a.closest('article, li, [class*="product" i], [class*="card" i], [class*="item" i]') ?? a;
        const text = (card.textContent || "").trim();
        const hasImg = card.querySelector("img") !== null;
        if (hasImg && text.length > 5 && text.length < 360 && priceRegex.test(text)) {
          return href.split("#")[0];
        }
      }

      return null;
    }, origin);
  } catch {
    return null;
  }
}

async function discoverDomProductUrl(
  page: Page,
  origin: string,
  timeoutMs: number
): Promise<string | null> {
  // Pass 1: Look directly on the homepage
  const direct = await scanPageForProductLink(page, origin);
  if (direct) return direct;

  // Pass 2: 1-hop category discovery (for storefronts whose homepage only shows category banners like FLO)
  try {
    const categoryUrl = await page.evaluate((baseOrigin) => {
      const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"));
      const catPatterns = [
        /\/(collections|collection|shop|kadin|erkek|cocuk|ayakkabi|giyim|women|men|new-arrivals|bestsellers|kategori)\b/i,
      ];
      for (const a of anchors) {
        const href = a.href;
        if (!href || !href.startsWith(baseOrigin) || href === `${baseOrigin}/`) continue;
        if (catPatterns.some((rx) => rx.test(href))) {
          return href.split("#")[0];
        }
      }
      return null;
    }, origin);

    if (categoryUrl) {
      await page.goto(categoryUrl, {
        waitUntil: "domcontentloaded",
        timeout: Math.min(timeoutMs, 15000),
      });
      await page.waitForTimeout(1600);
      await dismissCommonPopups(page);
      return await scanPageForProductLink(page, origin);
    }
  } catch {
    // ignore category hop failure
  }

  return null;
}

async function countBrokenImages(page: Page): Promise<number> {
  try {
    return await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll("img"));
      const maxY = window.innerHeight * 1.25;
      return imgs.filter((img) => {
        const src = (img.currentSrc || img.getAttribute("src") || "").trim();
        if (!src || src.startsWith("data:")) return false;
        const style = window.getComputedStyle(img);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
          return false;
        }
        const rect = img.getBoundingClientRect();
        const isInViewport = rect.bottom > 0 && rect.top < maxY;
        const isMeaningfulSize = rect.width >= 20 && rect.height >= 20;
        if (!isInViewport || !isMeaningfulSize) return false;
        // Skip lazy images that haven't been triggered yet unless directly inside viewport
        if (img.loading === "lazy" && rect.top >= window.innerHeight) return false;
        return img.complete && img.naturalWidth === 0;
      }).length;
    });
  } catch {
    return 0;
  }
}

const ATC_SELECTORS = [
  'form[action*="/cart/add"] button[type="submit"]:not([disabled])',
  'button[name="add"]:not([disabled])',
  'button[data-testid*="add-to-cart" i]:not([disabled])',
  'button[id*="add-to-cart" i]:not([disabled])',
  'button:has-text("Add to Cart"):not([disabled])',
  'button:has-text("Add to Bag"):not([disabled])',
  'button:has-text("Add To Cart"):not([disabled])',
  'button:has-text("Sepete Ekle"):not([disabled])',
  'button:has-text("SEPETE EKLE"):not([disabled])',
  'button:has-text("Sepete At"):not([disabled])',
  'a:has-text("Sepete Ekle")',
  'input[type="submit"][name="add"]:not([disabled])',
];

async function findEnabledAtcSelector(page: Page): Promise<{ selector: string; index: number } | null> {
  for (const selector of ATC_SELECTORS) {
    const locator = page.locator(selector);
    const count = Math.min(await locator.count().catch(() => 0), 8);
    for (let i = 0; i < count; i++) {
      const btn = locator.nth(i);
      if (!(await btn.isVisible({ timeout: 250 }).catch(() => false))) continue;
      const box = await btn.boundingBox().catch(() => null);
      if (!box || box.width < 60 || box.height < 22) continue;
      const text = ((await btn.textContent().catch(() => "")) || "").trim();
      if (
        !/select\s+(a\s+)?size|choose\s+(a\s+)?(size|option)|beden\s+seç|sold\s*out|out\s*of\s*stock|tükendi/i.test(
          text
        )
      ) {
        return { selector, index: i };
      }
    }
  }
  return null;
}

async function tryAutoSelectVariant(
  page: Page,
  platform: StorePlatform,
  productUrl: string
): Promise<{ selected: boolean; detail: string }> {
  const variantDomSelectors = [
    'button[aria-label*="Add Size" i]:not([disabled])',
    'button[aria-label*="Size" i]:not([disabled])',
    'button[data-testid*="size" i]:not([disabled])',
    '[class*="size" i] button:not([disabled])',
    '[class*="beden" i] button:not([disabled])',
    '[class*="numara" i] button:not([disabled])',
    '[class*="size" i] label:not([class*="disabled" i])',
    '[data-option-index] button:not([disabled])',
    'fieldset input[type="radio"]:not([disabled]) + label',
    'input[type="radio"][name*="size" i]:not([disabled]) + label',
    '[class*="variant" i] button:not([disabled])',
  ];

  for (const sel of variantDomSelectors) {
    try {
      const candidates = page.locator(sel);
      const count = Math.min(await candidates.count(), 14);
      for (let i = 0; i < count; i++) {
        const el = candidates.nth(i);
        if (!(await el.isVisible({ timeout: 200 }).catch(() => false))) continue;
        const labelText = (
          (await el.innerText().catch(() => "")) ||
          (await el.getAttribute("aria-label").catch(() => "")) ||
          ""
        ).trim();
        if (
          /guide|chart|tablo|rehber|sold\s*out|unavailable|notify|waitlist|fit|tükendi/i.test(
            labelText
          )
        ) {
          continue;
        }
        const ariaDisabled = await el.getAttribute("aria-disabled").catch(() => null);
        if (ariaDisabled === "true") continue;

        await el.scrollIntoViewIfNeeded().catch(() => {});
        await el.click({ timeout: 2500 });
        await page.waitForTimeout(700);
        const atcReady = await findEnabledAtcSelector(page);
        if (atcReady) {
          return {
            selected: true,
            detail: `Auto-selected variant "${labelText || sel}" via DOM.`,
          };
        }
      }
    } catch {
      // continue trying selectors
    }
  }

  try {
    const selects = page.locator(
      'select[name*="id" i], select[name*="size" i], select[name*="beden" i], select[name*="option" i], form[action*="/cart/add"] select'
    );
    const selectCount = Math.min(await selects.count(), 4);
    for (let i = 0; i < selectCount; i++) {
      const select = selects.nth(i);
      if (!(await select.isVisible({ timeout: 250 }).catch(() => false))) continue;
      const chosen = await select.evaluate((el) => {
        const s = el as HTMLSelectElement;
        const opt = Array.from(s.options).find(
          (o) =>
            !o.disabled &&
            o.value.trim() !== "" &&
            !/select|choose|seç|sold out|tükendi/i.test(o.textContent || "")
        );
        if (!opt) return null;
        s.value = opt.value;
        s.dispatchEvent(new Event("change", { bubbles: true }));
        return opt.textContent?.trim() || opt.value;
      });
      if (chosen) {
        await page.waitForTimeout(600);
        if (await findEnabledAtcSelector(page)) {
          return {
            selected: true,
            detail: `Auto-selected dropdown variant "${chosen}".`,
          };
        }
      }
    }
  } catch {
    // ignore select failures
  }

  if (platform === "shopify") {
    const shopifyVariant = await discoverShopifyVariantForUrl(productUrl);
    if (shopifyVariant) {
      const urlWithVariant = new URL(productUrl);
      urlWithVariant.searchParams.set("variant", String(shopifyVariant.variantId));
      await page.goto(urlWithVariant.toString(), {
        waitUntil: "domcontentloaded",
        timeout: 15000,
      });
      await page.waitForTimeout(1200);
      await dismissCommonPopups(page);
      if (await findEnabledAtcSelector(page)) {
        return {
          selected: true,
          detail: `Loaded available Shopify variant "${shopifyVariant.title || shopifyVariant.variantId}" via ?variant=${shopifyVariant.variantId}.`,
        };
      }
    }
  }

  return {
    selected: false,
    detail:
      "Could not find an interactive size/variant option to enable Add-to-Cart.",
  };
}

function buildOutreachNote(run: Omit<CheckRun, "outreachNote">): string {
  const failedSteps = run.steps.filter(
    (s) => s.status === "failed" || s.status === "warning"
  );
  if (
    failedSteps.length === 0 &&
    run.consoleErrors.length === 0 &&
    run.pageErrors.length === 0
  ) {
    return `StoreVigil checked ${run.storeUrl} on ${run.device} (${run.totalDurationMs}ms). Storefront, Add-to-Cart, and Checkout passed with a ${run.score}/100 health score.`;
  }

  const issueLines = failedSteps
    .map((s) => `- ${s.label}: ${s.details}`)
    .join("\n");

  const topConsoleErr = run.consoleErrors.find((e) =>
    /CORS|TypeError|ReferenceError|500|502|503|blocked/i.test(e)
  );
  const funnelPassed = !run.steps.some(
    (s) =>
      (s.key === "storefront_load" ||
        s.key === "add_to_cart" ||
        s.key === "checkout_reach") &&
      s.status === "failed"
  );

  const technicalBullets: string[] = [];
  if (topConsoleErr) {
    technicalBullets.push(`- API / Console Error: ${topConsoleErr}`);
  }
  if (run.pageErrors.length > 0) {
    technicalBullets.push(
      `- Uncaught JS Exceptions (${run.pageErrors.length}): ${run.pageErrors[0]}`
    );
  }
  if (!funnelPassed && issueLines) {
    technicalBullets.push(issueLines);
  }

  return [
    `Hi — I'm building an automated technical monitor for Shopify storefronts. During a ${run.device} check on ${run.storeUrl}, ${
      funnelPassed
        ? "your core cart/checkout flow worked cleanly, but our monitor flagged a technical warning your dev team might want to see:"
        : "our automated mobile check hit an issue worth reviewing:"
    }`,
    technicalBullets.join("\n") || issueLines,
    `Full shareable technical report & video replay: /report/${run.id} (Health Score: ${run.score}/100).`,
    `No strings attached — hope this helps your team!`,
  ].join("\n\n");
}


/**
 * Endpoints that RECEIVE analytics events. Matching is deliberately narrow:
 * the pixel *libraries* (fbevents.js, gtm.js, events.js, klaviyo onsite js ...) must still
 * load and run so we can prove the pixel is installed and fires. Only the final
 * "send event" calls are intercepted.
 */
const ANALYTICS_DISPATCH_PATTERNS: RegExp[] = [
  // Meta Pixel
  /^https?:\/\/([a-z0-9-]+\.)*facebook\.com\/tr\/?(\?|$)/i,
  // GA4 / Google Ads conversion / Universal Analytics
  /^https?:\/\/([a-z0-9-]+\.)*google-analytics\.com\/(g|j|r)?\/?collect/i,
  /^https?:\/\/([a-z0-9-]+\.)*analytics\.google\.com\/g\/collect/i,
  /^https?:\/\/stats\.g\.doubleclick\.net\/g\/collect/i,
  /^https?:\/\/([a-z0-9-]+\.)*google\.com\/(ccm|pagead)\/(collect|1p-conversion|viewthroughconversion)/i,
  /^https?:\/\/([a-z0-9-]+\.)*googleadservices\.com\/pagead\/conversion/i,
  /^https?:\/\/([a-z0-9-]+\.)*doubleclick\.net\/pagead\/(viewthroughconversion|1p-user-list)/i,
  // TikTok Pixel
  /^https?:\/\/analytics\.tiktok\.com\/api\//i,
  // Klaviyo tracking (not the onsite JS bundle)
  /^https?:\/\/[a-z0-9.-]*klaviyo\.com\/(api\/(track|identify)|client\/(events|profiles))/i,
  // Shopify's own storefront analytics (sessions / add-to-cart funnel)
  /^https?:\/\/monorail-edge\.shopifysvc\.com\//i,
  /\/\.well-known\/shopify\/monorail\//i,
];

export function isAnalyticsDispatchUrl(url: string): boolean {
  return ANALYTICS_DISPATCH_PATTERNS.some((re) => re.test(url));
}

// 1x1 transparent GIF: image-style pixels (Meta's <img> fallback) expect a real image.
const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

/**
 * Answers analytics "send event" calls locally so nothing reaches the merchant's real
 * ad / analytics accounts. Returns a live counter of intercepted calls.
 *
 * Context-level route: also covers iframes and popups opened during the run.
 * `page.on("request")` still fires for routed requests, so pixel detection keeps full
 * visibility into what the store *tried* to send.
 */
export async function installAnalyticsIsolation(
  context: BrowserContext
): Promise<{ count: () => number }> {
  let blocked = 0;
  await context.route(
    (url) => isAnalyticsDispatchUrl(url.toString()),
    async (route) => {
      blocked += 1;
      const req = route.request();
      // Answer with proper CORS headers. A bare 204 would make the page's own
      // cross-origin fetch() fail and we would report a fake "CORS error" ourselves.
      const headers = req.headers();
      const origin = headers["origin"];
      const cors: Record<string, string> = origin
        ? {
            "access-control-allow-origin": origin,
            "access-control-allow-credentials": "true",
            "access-control-allow-methods": "GET, POST, OPTIONS",
            "access-control-allow-headers": headers["access-control-request-headers"] || "*",
          }
        : {};
      if (req.resourceType() === "image") {
        await route.fulfill({
          status: 200,
          contentType: "image/gif",
          body: TRANSPARENT_GIF,
          headers: cors,
        });
      } else {
        await route.fulfill({ status: 204, headers: cors });
      }
    }
  );
  return { count: () => blocked };
}

export async function runWatchdogCheck(options: WatchdogOptions): Promise<CheckRun> {
  const startedAt = new Date().toISOString();
  const runStart = Date.now();
  const device: DeviceProfile = options.device ?? "mobile";
  const timeoutMs = options.timeoutMs ?? 20000;
  const storeUrl = normalizeStoreUrl(options.url);
  let parsedOrigin = new URL(storeUrl).origin;
  const storeHost = new URL(storeUrl).hostname.replace(/^www\./, "");
  const storeName = options.storeName?.trim() || storeHost;

  const runId = `run_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  // Store run artifacts under data/runs/ (outside public/) so Next.js dev server never triggers Fast Refresh reloads!
  const runDir = path.join(getDataDir(), "runs", runId);
  fs.mkdirSync(runDir, { recursive: true });
  const mediaUrl = (filename: string) => `/api/media/${runId}/${filename}`;

  const steps: StepResult[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const networkFailures: NetworkFailure[] = [];
  let brokenImageCount = 0;
  const blockAnalyticsDispatch =
    options.blockAnalyticsDispatch ??
    process.env.STOREVIGIL_BLOCK_ANALYTICS !== "false";
  let platform: StorePlatform = "custom";
  let testedProductUrl: string | undefined = options.productUrl?.trim() || undefined;
  let preDiscoveredVariantId: number | undefined;

  const pixels: PixelReport = {
    metaPixel: { detected: false, events: [] },
    googleAnalytics: { detected: false, events: [] },
    tiktokPixel: { detected: false },
    klaviyo: { detected: false },
  };

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  });
  let videoUrl: string | undefined;
  let analyticsIsolation: { count: () => number } | null = null;

  try {
    const context = await browser.newContext({
      viewport:
        device === "mobile"
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 },
      isMobile: device === "mobile",
      hasTouch: device === "mobile",
      userAgent:
        device === "mobile"
          ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
          : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
      recordVideo: {
        dir: runDir,
        size:
          device === "mobile"
            ? { width: 390, height: 844 }
            : { width: 1280, height: 720 },
      },
    });

    if (blockAnalyticsDispatch) {
      analyticsIsolation = await installAnalyticsIsolation(context);
    }

    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);
    const video = page.video();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text().slice(0, 300);
        if (consoleErrors.length < 30 && !consoleErrors.includes(text)) {
          consoleErrors.push(text);
        }
      }
    });

    page.on("pageerror", (err) => {
      const text = (err.message || String(err)).slice(0, 300);
      if (pageErrors.length < 20 && !pageErrors.includes(text)) {
        pageErrors.push(text);
      }
    });

    page.on("request", (req) => {
      const reqUrl = req.url();
      if (reqUrl.includes("connect.facebook.net") || reqUrl.includes("facebook.com/tr")) {
        pixels.metaPixel.detected = true;
        try {
          const ev = new URL(reqUrl).searchParams.get("ev");
          if (ev && !pixels.metaPixel.events.includes(ev)) {
            pixels.metaPixel.events.push(ev);
          }
        } catch {
          // ignore
        }
      }
      if (
        reqUrl.includes("googletagmanager.com") ||
        reqUrl.includes("google-analytics.com/g/collect")
      ) {
        pixels.googleAnalytics.detected = true;
        try {
          const en = new URL(reqUrl).searchParams.get("en");
          if (en && !pixels.googleAnalytics.events.includes(en)) {
            pixels.googleAnalytics.events.push(en);
          }
        } catch {
          // ignore
        }
      }
      if (reqUrl.includes("analytics.tiktok.com")) {
        pixels.tiktokPixel.detected = true;
      }
      if (reqUrl.includes("static.klaviyo.com") || reqUrl.includes("klaviyo.com/onsite")) {
        pixels.klaviyo.detected = true;
      }
    });

    page.on("response", (res) => {
      const status = res.status();
      if (status >= 400) {
        const reqUrl = res.url();
        const isFirstParty = reqUrl.includes(storeHost);
        if (networkFailures.length < 30) {
          networkFailures.push({
            url: reqUrl.slice(0, 220),
            status,
            resourceType: res.request().resourceType(),
            isFirstParty,
          });
        }
      }
    });

    // STEP 1: Storefront Load
    const step1Start = Date.now();
    let homeLoaded = false;
    try {
      const response = await page.goto(storeUrl, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      await page.waitForTimeout(2000);
      await dismissCommonPopups(page);

      // Update origin after any www / regional redirect (e.g. ridge.com -> eu.ridge.com)
      try {
        const landedUrl = page.url();
        if (landedUrl.startsWith("http")) {
          parsedOrigin = new URL(landedUrl).origin;
        }
      } catch {
        // keep initial origin
      }

      const statusCode = response?.status() ?? 0;
      const detectedPlatform = await page.evaluate(() => {
        const html = document.documentElement.innerHTML;
        if (
          "Shopify" in window ||
          html.includes("cdn.shopify.com") ||
          html.includes("shopify-features")
        ) {
          return "shopify";
        }
        if (
          html.includes("woocommerce") ||
          html.includes("wp-content/plugins/woocommerce")
        ) {
          return "woocommerce";
        }
        return "custom";
      });
      platform = detectedPlatform as StorePlatform;
      brokenImageCount += await countBrokenImages(page);

      const shot1 = "01-storefront.png";
      await page.screenshot({ path: path.join(runDir, shot1), fullPage: false });

      const loadDuration = Date.now() - step1Start;
      if (statusCode >= 400 || statusCode === 0) {
        steps.push({
          key: "storefront_load",
          label: "Storefront Load",
          status: "failed",
          durationMs: loadDuration,
          details: `Storefront returned HTTP ${statusCode || "unreachable"}.`,
          screenshotUrl: mediaUrl(shot1),
        });
      } else {
        homeLoaded = true;
        steps.push({
          key: "storefront_load",
          label: "Storefront Load",
          status: loadDuration > 6500 ? "warning" : "passed",
          durationMs: loadDuration,
          details: `Loaded HTTP ${statusCode} (${platform.toUpperCase()}) in ${(
            loadDuration / 1000
          ).toFixed(2)}s.`,
          screenshotUrl: mediaUrl(shot1),
        });
      }
    } catch (err) {
      steps.push({
        key: "storefront_load",
        label: "Storefront Load",
        status: "failed",
        durationMs: Date.now() - step1Start,
        details: `Failed to load storefront: ${
          err instanceof Error ? err.message : String(err)
        }`,
      });
    }

    // STEP 2: Product Discovery & Load
    const step2Start = Date.now();
    let productLoaded = false;
    if (homeLoaded) {
      try {
        if (!testedProductUrl) {
          if (platform === "shopify") {
            const discovered = await discoverShopifyProduct(parsedOrigin);
            if (discovered) {
              testedProductUrl = discovered.url;
              preDiscoveredVariantId = discovered.variantId;
            }
          }
          if (!testedProductUrl) {
            testedProductUrl =
              (await discoverDomProductUrl(page, parsedOrigin, timeoutMs)) ??
              undefined;
          }
        }

        if (!testedProductUrl) {
          steps.push({
            key: "product_discovery",
            label: "Product Page Check",
            status: "warning",
            durationMs: Date.now() - step2Start,
            details:
              "No product link found automatically (this site may be a catalog/brochure or require a direct Product URL in store settings).",
          });
        } else {
          const targetUrl =
            preDiscoveredVariantId && !testedProductUrl.includes("variant=")
              ? `${testedProductUrl}?variant=${preDiscoveredVariantId}`
              : testedProductUrl;

          const prodRes = await page.goto(targetUrl, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          await page.waitForTimeout(2000);
          await dismissCommonPopups(page);
          brokenImageCount += await countBrokenImages(page);

          const shot2 = "02-product.png";
          await page.screenshot({ path: path.join(runDir, shot2), fullPage: false });

          const prodStatus = prodRes?.status() ?? 0;
          if (prodStatus >= 400 || prodStatus === 0) {
            steps.push({
              key: "product_discovery",
              label: "Product Page Check",
              status: "failed",
              durationMs: Date.now() - step2Start,
              details: `Product page (${targetUrl}) returned HTTP ${prodStatus}.`,
              screenshotUrl: mediaUrl(shot2),
            });
          } else {
            productLoaded = true;
            steps.push({
              key: "product_discovery",
              label: "Product Page Check",
              status: "passed",
              durationMs: Date.now() - step2Start,
              details: `Loaded product page cleanly (${new URL(targetUrl).pathname}).`,
              screenshotUrl: mediaUrl(shot2),
            });
          }
        }
      } catch (err) {
        steps.push({
          key: "product_discovery",
          label: "Product Page Check",
          status: "failed",
          durationMs: Date.now() - step2Start,
          details: `Product page error: ${
            err instanceof Error ? err.message : String(err)
          }`,
        });
      }
    } else {
      steps.push({
        key: "product_discovery",
        label: "Product Page Check",
        status: "skipped",
        durationMs: 0,
        details: "Skipped because storefront failed to load.",
      });
    }

    // STEP 3: Smart Variant / Size Selection
    const stepVariantStart = Date.now();
    let readyAtcMatch: { selector: string; index: number } | null = null;
    if (productLoaded && testedProductUrl) {
      await dismissCommonPopups(page);
      readyAtcMatch = await findEnabledAtcSelector(page);
      if (readyAtcMatch) {
        steps.push({
          key: "variant_selection",
          label: "Variant / Size Selection",
          status: "passed",
          durationMs: Date.now() - stepVariantStart,
          details: preDiscoveredVariantId
            ? `Pre-selected available variant (?variant=${preDiscoveredVariantId}); Add-to-Cart ready.`
            : "Product variant already selected / single-variant SKU ready.",
        });
      } else {
        const variantAttempt = await tryAutoSelectVariant(
          page,
          platform,
          testedProductUrl
        );
        readyAtcMatch = await findEnabledAtcSelector(page);
        steps.push({
          key: "variant_selection",
          label: "Variant / Size Selection",
          status: variantAttempt.selected ? "passed" : "warning",
          durationMs: Date.now() - stepVariantStart,
          details: variantAttempt.detail,
        });
      }
    } else {
      steps.push({
        key: "variant_selection",
        label: "Variant / Size Selection",
        status: "skipped",
        durationMs: 0,
        details: "Skipped because product page was not loaded.",
      });
    }

    // STEP 4: Add to Cart Verification
    const step3Start = Date.now();
    let cartAdded = false;
    if (productLoaded) {
      try {
        // Clear any late-appearing shipping/promo popup right before clicking Add to Cart
        await dismissCommonPopups(page);
        const atcMatch = readyAtcMatch ?? (await findEnabledAtcSelector(page));

        if (!atcMatch) {
          const shot3 = "03-add-to-cart-missing.png";
          await page.screenshot({ path: path.join(runDir, shot3), fullPage: false });
          steps.push({
            key: "add_to_cart",
            label: "Add to Cart Action",
            status: "failed",
            durationMs: Date.now() - step3Start,
            details:
              "No visible, enabled Add-to-Cart button found even after variant check (sold out, hidden by mobile popup, or broken).",
            screenshotUrl: mediaUrl(shot3),
          });
        } else {
          const btn = page.locator(atcMatch.selector).nth(atcMatch.index);
          await btn.scrollIntoViewIfNeeded().catch(() => {});
          try {
            await btn.click({ timeout: 4500 });
          } catch {
            // One extra popup dismissal attempt in case a geo/newsletter overlay appeared mid-scroll
            await dismissCommonPopups(page);
            await btn.click({ timeout: 4500 });
          }
          await page.waitForTimeout(2200);

          let shopifyCartCount: number | null = null;
          if (platform === "shopify") {
            shopifyCartCount = await page
              .evaluate(async () => {
                try {
                  const r = await fetch("/cart.js");
                  if (!r.ok) return null;
                  const j = (await r.json()) as { item_count?: number };
                  return typeof j.item_count === "number" ? j.item_count : null;
                } catch {
                  return null;
                }
              })
              .catch(() => null);
          }

          const shot3 = "03-add-to-cart.png";
          await page.screenshot({ path: path.join(runDir, shot3), fullPage: false });

          if (platform === "shopify" && shopifyCartCount === 0) {
            steps.push({
              key: "add_to_cart",
              label: "Add to Cart Action",
              status: "failed",
              durationMs: Date.now() - step3Start,
              details:
                "Add-to-Cart button was clicked, but Shopify /cart.js still reports 0 items in cart!",
              screenshotUrl: mediaUrl(shot3),
            });
          } else {
            cartAdded = true;
            steps.push({
              key: "add_to_cart",
              label: "Add to Cart Action",
              status: "passed",
              durationMs: Date.now() - step3Start,
              details:
                shopifyCartCount !== null
                  ? `Add-to-Cart succeeded — verified ${shopifyCartCount} item(s) in /cart.js.`
                  : "Add-to-Cart button clicked successfully without errors.",
              screenshotUrl: mediaUrl(shot3),
            });
          }
        }
      } catch (err) {
        const shot3 = "03-add-to-cart-error.png";
        await page
          .screenshot({ path: path.join(runDir, shot3), fullPage: false })
          .catch(() => {});
        steps.push({
          key: "add_to_cart",
          label: "Add to Cart Action",
          status: "failed",
          durationMs: Date.now() - step3Start,
          details: `Add-to-Cart click failed (possibly blocked by overlay/popup): ${
            err instanceof Error ? err.message.split("\n")[0] : String(err)
          }`,
          screenshotUrl: mediaUrl(shot3),
        });
      }
    } else {
      steps.push({
        key: "add_to_cart",
        label: "Add to Cart Action",
        status: "skipped",
        durationMs: 0,
        details: "Skipped because product page was not loaded.",
      });
    }

    // STEP 5: Cart & Checkout Reachability
    const step4Start = Date.now();
    let checkoutReached = false;
    if (cartAdded) {
      try {
        const checkoutSelectors = [
          'button[name="checkout"]:not([disabled])',
          'input[name="checkout"]:not([disabled])',
          'a[href*="/checkout"]:not([disabled])',
          'a[href*="/checkouts"]:not([disabled])',
          'button:has-text("Checkout"):not([disabled])',
          'button:has-text("Check out"):not([disabled])',
          'button:has-text("Proceed to Checkout"):not([disabled])',
          'button:has-text("Secure Checkout"):not([disabled])',
          '[role="button"]:has-text("Checkout")',
          'a:has-text("Checkout")',
          'a:has-text("Check out")',
          'text=/^Checkout\\+?(\\s*[|\\-•].*)?$/i',
          'text=/checkout without protection/i',
          'a:has-text("Sepete Git")',
          'button:has-text("Sepete Git"):not([disabled])',
          'button:has-text("Alışverişi Tamamla"):not([disabled])',
          'button:has-text("Siparişi Tamamla"):not([disabled])',
          'button:has-text("Ödemeye Geç"):not([disabled])',
          'a[href*="/sepet"]',
        ];

        const cartDrawerTriggerSelectors = [
          'header button[aria-label*="cart" i]',
          'header button[aria-label*="bag" i]',
          'header a[aria-label*="cart" i]',
          'header a[aria-label*="bag" i]',
          'button[data-testid*="cart" i]',
          'a[data-testid*="cart" i]',
          'header a[href*="/cart"]',
          '[class*="cart-icon" i]',
          '[class*="cart-toggle" i]',
          '[class*="bag-icon" i]',
        ];

        const tryFindAndClickCheckout = async () => {
          for (const sel of checkoutSelectors) {
            const loc = page.locator(sel);
            const count = Math.min(await loc.count().catch(() => 0), 6);
            for (let i = 0; i < count; i++) {
              const el = loc.nth(i);
              if (!(await el.isVisible({ timeout: 300 }).catch(() => false))) continue;
              const box = await el.boundingBox().catch(() => null);
              if (!box || box.width < 50 || box.height < 18) continue;
              const text = ((await el.textContent().catch(() => "")) || "").trim();
              // Avoid clicking info footnotes like "Shipping & taxes calculated in checkout"
              if (/calculated\s+(at|in)\s+checkout|learn more/i.test(text)) continue;
              await el.scrollIntoViewIfNeeded().catch(() => {});
              await el.click({ timeout: 4500 }).catch(() => {});
              return true;
            }
          }

          // Smart fallback for custom Checkout+ / slide-cart div widgets
          const clickedViaDom = await page
            .evaluate(() => {
              const candidates = Array.from(
                document.querySelectorAll<HTMLElement>(
                  'button, a, [role="button"], div, span'
                )
              );
              const ctaRx =
                /^(proceed to |secure |go to )?check\s*out\+?(\s*[\|\-•].*)?$|^or checkout without protection$/i;
              for (const el of candidates) {
                const txt = (el.innerText || "").trim();
                if (!txt || txt.length > 46 || !ctaRx.test(txt)) continue;
                const rect = el.getBoundingClientRect();
                if (rect.width < 60 || rect.height < 20) continue;
                const style = window.getComputedStyle(el);
                if (style.display === "none" || style.visibility === "hidden") continue;
                el.click();
                return true;
              }
              return false;
            })
            .catch(() => false);

          return clickedViaDom;
        };

        const tryOpenCartDrawer = async () => {
          for (const sel of cartDrawerTriggerSelectors) {
            const loc = page.locator(sel).first();
            if (await loc.isVisible({ timeout: 350 }).catch(() => false)) {
              await loc.click({ timeout: 3000 }).catch(() => {});
              await page.waitForTimeout(1600);
              return true;
            }
          }
          return false;
        };

        let checkoutFound = await tryFindAndClickCheckout();
        // If not visible right away, try opening the header cart/bag drawer (e.g. Jones Road)
        if (!checkoutFound) {
          const openedDrawer = await tryOpenCartDrawer();
          if (openedDrawer) {
            checkoutFound = await tryFindAndClickCheckout();
          }
        }
        // Fallback: navigate to /cart page (and re-try drawer trigger if /cart redirects)
        if (!checkoutFound && platform === "shopify") {
          await page.goto(`${parsedOrigin}/cart`, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          await page.waitForTimeout(1600);
          checkoutFound = await tryFindAndClickCheckout();
          if (!checkoutFound) {
            const openedAfterNav = await tryOpenCartDrawer();
            if (openedAfterNav) {
              checkoutFound = await tryFindAndClickCheckout();
            }
          }
        }

        if (checkoutFound) {
          await page.waitForTimeout(2500);
          const currentUrl = page.url();
          const shot4 = "04-checkout.png";
          await page.screenshot({ path: path.join(runDir, shot4), fullPage: false });

          checkoutReached = /checkout|checkouts|cart|sepet|payment|odeme|siparis/i.test(
            currentUrl
          );
          steps.push({
            key: "checkout_reach",
            label: "Checkout Reachability",
            status: checkoutReached ? "passed" : "warning",
            durationMs: Date.now() - step4Start,
            details: checkoutReached
              ? `Checkout/Cart flow reachable (${new URL(currentUrl).pathname}). Stopped safely before payment.`
              : `Checkout button clicked, landed on ${currentUrl}. Verify redirect behavior.`,
            screenshotUrl: mediaUrl(shot4),
          });
        } else {
          const shot4 = "04-checkout-missing.png";
          await page.screenshot({ path: path.join(runDir, shot4), fullPage: false });
          steps.push({
            key: "checkout_reach",
            label: "Checkout Reachability",
            status: "failed",
            durationMs: Date.now() - step4Start,
            details:
              "Could not locate or trigger a visible Checkout CTA from cart drawer or /cart page.",
            screenshotUrl: mediaUrl(shot4),
          });
        }
      } catch (err) {
        steps.push({
          key: "checkout_reach",
          label: "Checkout Reachability",
          status: "failed",
          durationMs: Date.now() - step4Start,
          details: `Checkout transition error: ${
            err instanceof Error ? err.message.split("\n")[0] : String(err)
          }`,
        });
      }
    } else {
      steps.push({
        key: "checkout_reach",
        label: "Checkout Reachability",
        status: "skipped",
        durationMs: 0,
        details: "Skipped because Add-to-Cart did not complete.",
      });
    }

    // STEP 6: Optional Coupon Code Verification
    if (options.couponCode?.trim()) {
      const couponStart = Date.now();
      const code = options.couponCode.trim();
      if (!checkoutReached) {
        steps.push({
          key: "coupon_test",
          label: `Coupon Test (${code})`,
          status: "skipped",
          durationMs: 0,
          details: "Skipped because checkout/cart step was not reached.",
        });
      } else {
        try {
          const couponInputSelectors = [
            'input[name="reductions"]',
            'input[name*="discount" i]',
            'input[name*="coupon" i]',
            'input[name*="kupon" i]',
            'input[placeholder*="discount" i]',
            'input[placeholder*="promo" i]',
            'input[placeholder*="coupon" i]',
            'input[placeholder*="kupon" i]',
            'input[placeholder*="indirim" i]',
            'input[aria-label*="discount" i]',
          ];

          let inputFound = false;
          for (const sel of couponInputSelectors) {
            const inp = page.locator(sel).first();
            if (await inp.isVisible({ timeout: 400 }).catch(() => false)) {
              await inp.fill(code);
              inputFound = true;
              const applyBtn = page
                .locator(
                  'button:has-text("Apply"), button:has-text("Uygula"), button[type="submit"]:near(input[name="reductions"])'
                )
                .first();
              if (await applyBtn.isVisible({ timeout: 500 }).catch(() => false)) {
                await applyBtn.click({ timeout: 3000 }).catch(() => {});
              } else {
                await inp.press("Enter").catch(() => {});
              }
              await page.waitForTimeout(2000);
              break;
            }
          }

          if (!inputFound) {
            steps.push({
              key: "coupon_test",
              label: `Coupon Test (${code})`,
              status: "warning",
              durationMs: Date.now() - couponStart,
              details: `No visible discount/coupon input field found on checkout page for code "${code}".`,
            });
          } else {
            const shotCoupon = "05-coupon.png";
            await page.screenshot({
              path: path.join(runDir, shotCoupon),
              fullPage: false,
            });
            const bodyText = await page.evaluate(() => document.body.innerText || "");
            const couponError =
              /enter a valid discount|isn['’]t valid|not valid|expired|invalid (code|coupon|discount)|could not be found|geçersiz|bulunamadı/i.test(
                bodyText
              );

            steps.push({
              key: "coupon_test",
              label: `Coupon Test (${code})`,
              status: couponError ? "failed" : "passed",
              durationMs: Date.now() - couponStart,
              details: couponError
                ? `Coupon "${code}" was rejected as invalid or expired on checkout!`
                : `Coupon "${code}" submitted without rejection error.`,
              screenshotUrl: mediaUrl(shotCoupon),
            });
          }
        } catch (err) {
          steps.push({
            key: "coupon_test",
            label: `Coupon Test (${code})`,
            status: "warning",
            durationMs: Date.now() - couponStart,
            details: `Coupon check encountered an error: ${
              err instanceof Error ? err.message.split("\n")[0] : String(err)
            }`,
          });
        }
      }
    }

    // STEP 7: Ad Pixels & Runtime Health Summary
    const step5Start = Date.now();
    const detectedPixelsList: string[] = [];
    if (pixels.metaPixel.detected) {
      detectedPixelsList.push(
        `Meta Pixel (${pixels.metaPixel.events.join(", ") || "loaded"})`
      );
    }
    if (pixels.googleAnalytics.detected) {
      detectedPixelsList.push(
        `GA4/GTM (${pixels.googleAnalytics.events.slice(0, 4).join(", ") || "loaded"})`
      );
    }
    if (pixels.tiktokPixel.detected) detectedPixelsList.push("TikTok Pixel");
    if (pixels.klaviyo.detected) detectedPixelsList.push("Klaviyo");

    const firstPartyServerErrors = networkFailures.filter(
      (f) => f.isFirstParty && f.status >= 500
    );
    const actionableConsoleErrors = consoleErrors.filter((e) =>
      /CORS|TypeError|ReferenceError|SyntaxError|500|502|503|blocked by/i.test(e)
    );
    const metaMissingAtc =
      cartAdded &&
      pixels.metaPixel.detected &&
      !pixels.metaPixel.events.some((e) => /AddToCart/i.test(e));

    let step5Status: StepResult["status"] = "passed";
    if (firstPartyServerErrors.length > 0 || pageErrors.length >= 3) {
      step5Status = "failed";
    } else if (
      pageErrors.length > 0 ||
      actionableConsoleErrors.length > 0 ||
      brokenImageCount > 0
    ) {
      step5Status = "warning";
    }

    const pixelSummaryParts = [
      detectedPixelsList.length > 0
        ? `Pixels: ${detectedPixelsList.join(" · ")}`
        : "No ad pixels detected",
      `JS errors: ${pageErrors.length} uncaught / ${actionableConsoleErrors.length} critical console (${consoleErrors.length} total)`,
      `Broken images: ${brokenImageCount}`,
    ];
    if (metaMissingAtc) {
      pixelSummaryParts.push("Meta browser AddToCart not observed (may use CAPI)");
    }
    if (blockAnalyticsDispatch) {
      pixelSummaryParts.push(
        `Analytics isolation: ${analyticsIsolation?.count() ?? 0} outbound event call(s) intercepted locally, nothing delivered to ad platforms`
      );
    }

    steps.push({
      key: "pixels_and_health",
      label: "Ad Pixels & JS Health",
      status: step5Status,
      durationMs: Date.now() - step5Start,
      details: pixelSummaryParts.join(" | "),
    });

    await context.close();
    if (video) {
      try {
        const rawPath = await video.path();
        if (rawPath && fs.existsSync(rawPath)) {
          const finalPath = path.join(runDir, "replay.webm");
          fs.renameSync(rawPath, finalPath);
          videoUrl = mediaUrl("replay.webm");
        }
      } catch {
        // ignore video finalization errors
      }
    }
  } finally {
    await browser.close();
  }

  let score = 100;
  const criticalFailure = steps.some(
    (s) =>
      (s.key === "storefront_load" ||
        s.key === "add_to_cart" ||
        s.key === "checkout_reach" ||
        s.key === "coupon_test") &&
      s.status === "failed"
  );

  for (const s of steps) {
    if (s.status === "failed") score -= 35;
    else if (s.status === "warning") score -= 10;
  }
  const actionableConsoleCount = consoleErrors.filter((e) =>
    /CORS|TypeError|ReferenceError|SyntaxError|500|502|503|blocked by/i.test(e)
  ).length;
  score -= Math.min(20, pageErrors.length * 8);
  score -= Math.min(12, actionableConsoleCount * 4);
  score -= Math.min(10, brokenImageCount * 4);
  score -= Math.min(
    20,
    networkFailures.filter((f) => f.isFirstParty && f.status >= 500).length * 15
  );
  score = Math.max(0, Math.min(100, score));

  let status: CheckStatus = "healthy";
  if (criticalFailure || score < 60) {
    status = "critical";
  } else if (score < 90 || steps.some((s) => s.status === "warning")) {
    status = "warning";
  }

  const finishedAt = new Date().toISOString();
  const totalDurationMs = Date.now() - runStart;
  const failedLabels = steps
    .filter((s) => s.status === "failed")
    .map((s) => s.label);
  const warningLabels = steps
    .filter((s) => s.status === "warning")
    .map((s) => s.label);

  const summary =
    failedLabels.length > 0
      ? `CRITICAL: Failed at ${failedLabels.join(", ")} (${device}).`
      : warningLabels.length > 0
        ? `WARNING: Minor issues in ${warningLabels.join(", ")} (${device}).`
        : `All funnel steps & pixels healthy on ${device}.`;

  const baseRun: Omit<CheckRun, "outreachNote"> = {
    id: runId,
    storeId: options.storeId,
    storeName,
    storeUrl,
    testedProductUrl,
    device,
    platform,
    status,
    score,
    totalDurationMs,
    startedAt,
    finishedAt,
    retryCount: 0,
    verifiedFailure: status === "critical",
    steps,
    pixels,
    consoleErrors,
    pageErrors,
    networkFailures,
    brokenImageCount,
    analyticsDispatchBlocked: analyticsIsolation ? analyticsIsolation.count() : undefined,
    videoUrl,
    summary,
  };

  return {
    ...baseRun,
    outreachNote: buildOutreachNote(baseRun),
  };
}

export async function runVerifiedWatchdogCheck(
  options: VerifiedWatchdogOptions
): Promise<CheckRun> {
  const firstRun = await runWatchdogCheck(options);
  if (!options.verifyOnCritical || firstRun.status !== "critical") {
    return firstRun;
  }

  const delayMs = options.retryDelayMs ?? 10_000;
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  const retryRun = await runWatchdogCheck(options);

  return {
    ...retryRun,
    retryCount: 1,
    verifiedFailure: retryRun.status === "critical",
    summary:
      retryRun.status === "critical"
        ? `[VERIFIED] ${retryRun.summary}`
        : `[RECOVERED ON RETRY] ${retryRun.summary}`,
  };
}
