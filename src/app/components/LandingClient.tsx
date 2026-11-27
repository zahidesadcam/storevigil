"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  Code2,
  Gauge,
  Globe,
  Monitor,
  Play,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  X,
  Zap,
} from "lucide-react";
import type { CheckRun, DeviceProfile, WaitlistPlan } from "@/lib/types";
import WaitlistModal from "./WaitlistModal";

interface Props {
  recentRuns: Array<
    Pick<CheckRun, "id" | "storeName" | "status" | "score" | "device" | "platform">
  >;
  publicLaunchMode?: boolean;
}

const FAQ_ITEMS = [
  {
    q: "Will synthetic checkout tests skew Google Analytics, Meta Ads or place real orders?",
    a: "No orders: StoreVigil stops before payment submission, so nothing is purchased and no payment details are ever entered. No fake ad events: pixel libraries load normally so we can confirm they fire, but the outgoing event calls (Meta, GA4, TikTok, Klaviyo, Shopify analytics) are intercepted inside our browser and never reach those platforms. One honest caveat: the test still creates a normal cart on your store, so your own server-side cart records may include it.",
  },
  {
    q: "How does the 1-line Real User Error Beacon affect store speed?",
    a: "The beacon is under 3 KB, loads with async, and has zero external dependencies. It listens to native browser error events and to cart API calls (like /cart/add.js), and reports failures via navigator.sendBeacon so it never blocks rendering.",
  },
  {
    q: "Does the Beacon also run on the Shopify checkout page?",
    a: "No. Shopify does not let theme scripts run on its secure checkout pages, so the Beacon covers your storefront, product pages, cart drawer and cart. The checkout step itself is verified by the synthetic shopper, which walks all the way to the checkout page on a real mobile browser and records a video.",
  },
  {
    q: "Does StoreVigil support custom Shopify themes and headless storefronts?",
    a: "Yes. Because StoreVigil drives an actual headless Chromium browser across iPhone and desktop viewports, it works with Shopify themes, Hydrogen/Next.js headless storefronts, and WooCommerce — and lets you pin your exact hero product URL & coupon code.",
  },
  {
    q: "How does StoreVigil keep alerts from being noisy?",
    a: "Synthetic failures are re-checked automatically before anyone is paged, and alerts have per-store cooldowns. The Real User Beacon filters known noise (browser-extension errors, opaque cross-origin \"Script error.\", aborted requests, offline shoppers, sold-out 422s). No monitoring tool can promise zero false alarms, so every alert comes with a video or error trace you can verify yourself.",
  },
];

export default function LandingClient({ recentRuns, publicLaunchMode = false }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [url, setUrl] = useState("");
  const [device, setDevice] = useState<DeviceProfile>("mobile");
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [billing, setBilling] = useState<"monthly" | "annual">("annual");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistPlan, setWaitlistPlan] = useState<WaitlistPlan>("growth");

  function openWaitlist(plan: WaitlistPlan) {
    setWaitlistPlan(plan);
    setWaitlistOpen(true);
  }

  const beaconSample =
    '<script async src="https://storevigil.app/api/beacon.js?store=sv_live_948a"></script>';

  async function handleRunFreeCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim() || running) return;
    setRunning(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          device,
          verifyOnCritical: false,
        }),
      });
      const data = (await res.json()) as { run?: CheckRun; error?: string };
      if (!res.ok || !data.run) {
        throw new Error(data.error || "Could not complete store check.");
      }
      router.push(`/report/${data.run.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Store check failed.");
      setRunning(false);
    }
  }

  async function handleCopyBeacon() {
    try {
      await navigator.clipboard.writeText(beaconSample);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  function focusHeroInput() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => inputRef.current?.focus(), 350);
  }

  const prices =
    billing === "annual"
      ? { starter: "$39", growth: "$99", agency: "$279" }
      : { starter: "$49", growth: "$129", agency: "$349" };

  const waitlistPlans = [
    { id: "starter" as const, name: "Starter", price: prices.starter, blurb: "1 store, hourly checks." },
    { id: "growth" as const, name: "Growth", price: prices.growth, blurb: "Up to 3 stores, 15-minute checks." },
    { id: "agency" as const, name: "Agency", price: prices.agency, blurb: "Up to 15 client stores." },
  ];

  return (
    <div className="min-h-screen bg-[#10131a] text-[#e1e2eb]">
      {/* Fixed Header */}
      <header className="fixed top-0 z-50 w-full border-b border-[#3c4a42]/50 bg-[#0b0e14]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#10b981]/15 ring-1 ring-[#4edea3]/40">
                <ShieldCheck className="h-4.5 w-4.5 text-[#4edea3]" />
              </div>
              <span className="text-[17px] font-semibold tracking-tight text-[#e1e2eb]">
                StoreVigil
              </span>
            </Link>
            <span className="hidden items-center rounded border border-[#3c4a42] bg-[#1d2026] px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#4edea3] sm:inline-flex">
              STATUS 200 OK
            </span>
          </div>

          <nav className="hidden items-center gap-7 text-[13px] md:flex">
            <a
              href="#how-it-works"
              className="font-medium text-[#4edea3] transition hover:text-[#6ffbbe]"
            >
              How It Works
            </a>
            <a
              href="#real-user-beacon"
              className="text-[#bbcabf] transition hover:text-white"
            >
              Real User Beacon
            </a>
            <a href="#pricing" className="text-[#bbcabf] transition hover:text-white">
              Pricing
            </a>
            <a href="#faq" className="text-[#bbcabf] transition hover:text-white">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            {publicLaunchMode ? (
              <>
                <button
                  type="button"
                  onClick={focusHeroInput}
                  className="hidden rounded px-3 py-1.5 text-[13px] text-[#bbcabf] transition hover:bg-[#1d2026] hover:text-white sm:inline-block"
                >
                  <span>Run Free Check</span>
                </button>
                <button
                  type="button"
                  onClick={() => openWaitlist("growth")}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-3.5 py-2 text-[13px] font-semibold text-[#002113] transition hover:bg-[#4edea3]"
                >
                  <span>Request Early Access</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/dashboard"
                  className="hidden rounded px-3 py-1.5 text-[13px] text-[#bbcabf] transition hover:bg-[#1d2026] hover:text-white sm:inline-block"
                >
                  <span>Log In</span>
                </Link>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-3.5 py-2 text-[13px] font-semibold text-[#002113] transition hover:bg-[#4edea3]"
                >
                  <span>Open Dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="w-full pt-16">
        {/* Top Ambient Emerald Glow */}
        <div className="pointer-events-none relative mx-auto max-w-[1440px] overflow-hidden">
          <div className="absolute -top-40 left-1/2 h-[340px] w-[720px] -translate-x-1/2 rounded-full bg-[#4edea3]/10 opacity-75 blur-[140px]" />
        </div>

        {/* 1. Hero Section */}
        <section className="relative px-4 pb-16 pt-12 sm:px-8 sm:pt-16">
          <div className="mx-auto flex max-w-[1240px] flex-col items-center text-center">
            {/* Pulsing Pill */}
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#3c4a42]/70 bg-[#1d2026] px-3.5 py-1.5 shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4edea3] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#4edea3]" />
              </span>
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#e1e2eb]">
                Synthetic Checkout Watchdog + 1-Line Real User Error Guard
              </span>
            </div>

            {/* Catchphrase Headline */}
            <h1 className="mb-4 max-w-4xl text-[34px] font-bold leading-[1.08] tracking-tight text-[#e1e2eb] sm:text-[54px]">
              Catch silent checkout bugs &amp; broken pixels{" "}
              <span className="bg-gradient-to-r from-[#4edea3] via-[#6ffbbe] to-[#10b981] bg-clip-text text-transparent">
                before they burn your ad spend.
              </span>
            </h1>

            <p className="mb-8 max-w-3xl text-[15px] leading-relaxed text-[#bbcabf] sm:text-[16px]">
              Traditional uptime monitors only check HTTP 200 on your homepage. StoreVigil
              autonomously simulates real iPhone shoppers through Add-to-Cart and Shopify
              Checkout with video replays, while catching live shopper JavaScript crashes
              and CORS drops via an ultra-light 1-line script.
            </p>

            {/* Interactive Hero Input Bar */}
            <div className="mb-4 w-full max-w-2xl rounded-xl border border-[#3c4a42]/80 bg-[#191c22] p-2 shadow-2xl transition hover:border-[#4edea3]/50">
              <form
                onSubmit={handleRunFreeCheck}
                className="flex flex-col items-center gap-2 sm:flex-row"
              >
                <div className="flex w-full flex-1 items-center gap-2 rounded-lg border border-[#3c4a42]/50 bg-[#0b0e14] px-3 py-2 focus-within:border-[#4edea3]">
                  <Globe className="h-4 w-4 shrink-0 text-[#86948a]" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="Enter any Shopify store URL, e.g. deathwishcoffee.com..."
                    className="w-full border-none bg-transparent text-[13px] text-[#e1e2eb] outline-none placeholder:text-[#86948a]/80"
                    required
                  />
                </div>

                {/* Device Toggle */}
                <div className="flex shrink-0 items-center rounded-lg border border-[#3c4a42]/50 bg-[#0b0e14] p-1">
                  <button
                    type="button"
                    onClick={() => setDevice("mobile")}
                    className={`flex items-center gap-1 rounded px-2.5 py-1.5 font-mono text-[11px] font-semibold transition cursor-pointer ${
                      device === "mobile"
                        ? "bg-[#10b981] text-[#002113]"
                        : "text-[#bbcabf] hover:text-white"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>iPhone</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDevice("desktop")}
                    className={`flex items-center gap-1 rounded px-2.5 py-1.5 font-mono text-[11px] font-semibold transition cursor-pointer ${
                      device === "desktop"
                        ? "bg-[#10b981] text-[#002113]"
                        : "text-[#bbcabf] hover:text-white"
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Desktop</span>
                  </button>
                </div>

                {/* Submit CTA */}
                <button
                  type="submit"
                  disabled={running}
                  className="flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#10b981] px-5 py-2.5 text-[13px] font-semibold text-[#002113] shadow-sm transition hover:bg-[#4edea3] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto cursor-pointer"
                >
                  {running ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Zap className="h-4 w-4 fill-current" />
                  )}
                  <span>{running ? "Testing (~15s)..." : "Free Live Check"}</span>
                </button>
              </form>
            </div>

            {errorMsg && (
              <div className="mb-4 flex w-full max-w-2xl items-center justify-between rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-left text-xs text-rose-200">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  aria-label="Dismiss error"
                  className="text-rose-300 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Live Verified Run Chips */}
            {recentRuns.length > 0 && (
              <div className="mb-10 flex flex-wrap items-center justify-center gap-2 font-mono text-[11px] text-[#bbcabf]">
                <span className="mr-1 uppercase tracking-wider text-[#86948a]">
                  Inspect recent runs:
                </span>
                {recentRuns.map((run) => (
                  <Link
                    key={run.id}
                    href={`/report/${run.id}`}
                    className="inline-flex items-center gap-1.5 rounded border border-[#3c4a42]/60 bg-[#1d2026] px-2.5 py-1 transition hover:border-[#4edea3]/50 hover:text-white"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        run.status === "healthy"
                          ? "bg-[#4edea3]"
                          : run.status === "warning"
                            ? "bg-amber-400"
                            : "bg-rose-500"
                      }`}
                    />
                    <span>{run.storeName}</span>
                    <span
                      className={`ml-0.5 ${
                        run.status === "healthy"
                          ? "text-[#4edea3]"
                          : run.status === "warning"
                            ? "text-amber-400"
                            : "text-rose-400"
                      }`}
                    >
                      {run.score}/100
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {/* Telemetry Showcase Window */}
            <div className="w-full max-w-[1200px] overflow-hidden rounded-xl border border-[#3c4a42]/80 bg-[#191c22] text-left shadow-2xl">
              {/* HUD Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3c4a42]/70 bg-[#0b0e14] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400/60" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/60" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#4edea3]/60" />
                  <span className="ml-2 font-mono text-[11px] text-[#bbcabf]">
                    storevigil://inspector/live-shopify-checkout-run
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded border border-[#4edea3]/30 bg-[#4edea3]/10 px-2 py-0.5 font-mono text-[11px] text-[#4edea3]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4edea3]" />
                  <span>IPHONE MOBILE · CHROMIUM REPLAY</span>
                </span>
              </div>

              {/* Split View */}
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Left Mobile Replay Mock */}
                <div className="flex flex-col justify-between border-b border-[#3c4a42]/70 bg-[#0b0e14]/80 p-5 lg:col-span-5 lg:border-b-0 lg:border-r">
                  <div>
                    <div className="mb-3 flex items-center justify-between font-mono text-[11px]">
                      <span className="uppercase tracking-wider text-[#86948a]">
                        Automated Headless Replay
                      </span>
                      <span className="text-[#bbcabf]">00:08.4 / 00:14.2</span>
                    </div>

                    <div className="relative mx-auto flex h-[330px] w-[240px] flex-col overflow-hidden rounded-2xl border-2 border-[#3c4a42]/80 bg-[#1d2026] p-3 shadow-inner sm:w-[260px]">
                      <div className="mx-auto mb-2 h-3 w-16 shrink-0 rounded-full bg-[#0b0e14]" />
                      <div className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-lg bg-[#191c22] p-2.5">
                        <div>
                          <div className="mb-2 h-2 w-16 rounded bg-[#3c4a42]/70" />
                          <div className="mb-1 h-4 w-36 rounded bg-[#86948a]/35" />
                          <div className="mb-3 h-3 w-20 rounded bg-[#4edea3]/30" />
                          <div className="relative mb-2 flex h-24 w-full items-center justify-center overflow-hidden rounded border border-[#3c4a42]/40 bg-[#272a31]">
                            <ShoppingBag className="h-8 w-8 text-[#86948a]" />
                            <div className="absolute bottom-2 right-4 h-6 w-6 animate-ping rounded-full border-2 border-[#4edea3] bg-[#4edea3]/20" />
                          </div>
                          <div className="mb-2 flex gap-1 font-mono text-[9px]">
                            <span className="rounded border border-[#3c4a42] bg-[#272a31] px-2 py-0.5 text-[#86948a]">
                              S
                            </span>
                            <span className="rounded bg-[#10b981] px-2 py-0.5 font-bold text-[#002113]">
                              M
                            </span>
                            <span className="rounded border border-[#3c4a42] bg-[#272a31] px-2 py-0.5 text-[#86948a]">
                              L
                            </span>
                          </div>
                        </div>

                        <div className="relative w-full rounded bg-[#10b981] py-1.5 text-center font-mono text-[10px] font-bold text-[#002113]">
                          <span>ADD TO CART · VERIFIED</span>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[#86948a]">
                        <span>viewport(390x844)</span>
                        <span className="text-[#4edea3]">CART_JS_OK</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-[#3c4a42]/40 pt-3">
                    <div className="relative mb-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1d2026]">
                      <div className="h-full w-[62%] bg-[#4edea3]" />
                      <div className="absolute left-[32%] top-0 h-full w-1 bg-amber-400" />
                    </div>
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#86948a]">
                      <span className="inline-flex items-center gap-1">
                        <Play className="h-3 w-3 fill-current text-[#4edea3]" />
                        <span>WEBM REPLAY CAPTURED</span>
                      </span>
                      <span>1.0X</span>
                    </div>
                  </div>
                </div>

                {/* Right 5-Step Funnel */}
                <div className="flex flex-col justify-between bg-[#1d2026] p-5 lg:col-span-7">
                  <div>
                    <div className="mb-3 flex items-center justify-between border-b border-[#3c4a42]/50 pb-2.5">
                      <div className="flex items-center gap-2 font-mono text-[12px]">
                        <span className="font-semibold text-[#e1e2eb]">
                          SYNTHETIC FUNNEL STEPS
                        </span>
                        <span className="text-[#86948a]">[5/5 PASSING]</span>
                      </div>
                      <span className="font-mono text-[11px] text-[#4edea3]">
                        DURATION: 14.2s
                      </span>
                    </div>

                    <div className="space-y-2">
                      {[
                        {
                          title: "1. Storefront Load & Platform Detection",
                          sub: "GET / · HTTP 200 · SHOPIFY detected · 0 broken images",
                          badge: "HTTP 200",
                        },
                        {
                          title: "2. Standard Product Discovery",
                          sub: "GET /products.json · Auto-skipped gift & custom SKUs",
                          badge: "FOUND",
                        },
                        {
                          title: "3. In-Stock Variant / Size Selection",
                          sub: "Selected available variant · Add-to-Cart enabled",
                          badge: "IN STOCK",
                        },
                        {
                          title: "4. Add to Cart & /cart.js Verification",
                          sub: "POST /cart/add.js · Verified item_count >= 1",
                          badge: "CART OK",
                        },
                        {
                          title: "5. Checkout Reachability & Safe Stop",
                          sub: "Reached /checkouts/cn/... · Stopped safely before payment",
                          badge: "REACHABLE",
                        },
                      ].map((step) => (
                        <div
                          key={step.title}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3c4a42]/50 bg-[#191c22] p-2.5"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#4edea3]/40 bg-[#4edea3]/10 text-[#4edea3]">
                              <Check className="h-3 w-3" />
                            </span>
                            <div>
                              <div className="text-[12px] font-semibold text-[#e1e2eb]">
                                {step.title}
                              </div>
                              <div className="font-mono text-[11px] text-[#bbcabf]">
                                {step.sub}
                              </div>
                            </div>
                          </div>
                          <span className="rounded border border-[#4edea3]/30 bg-[#4edea3]/10 px-2 py-0.5 font-mono text-[10px] text-[#4edea3]">
                            {step.badge}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Real CORS Example Alert */}
                  <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-[#0b0e14] p-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div className="flex-1">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-bold text-amber-400">
                          CORS API BLOCK CAPTURED
                        </span>
                        <span className="text-[#86948a]">CONSOLE DIAGNOSTIC</span>
                      </div>
                      <p className="mt-0.5 text-[12px] text-[#bbcabf]">
                        Third-party product/analytics API blocked by CORS policy on regional
                        storefront. Core checkout passed — full trace ready to share with your
                        dev team.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Two Layers of Protection (Bento Grid) */}
        <section
          id="how-it-works"
          className="border-y border-[#3c4a42]/40 bg-[#0b0e14]/60 px-4 py-16 sm:px-8"
        >
          <div className="mx-auto max-w-[1240px]">
            <div className="mx-auto mb-10 max-w-3xl text-center">
              <div className="mb-3 inline-flex items-center gap-1.5 rounded border border-[#3c4a42] bg-[#1d2026] px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[#4edea3]">
                Hybrid Checkout Observability
              </div>
              <h2 className="text-[26px] font-semibold tracking-tight text-[#e1e2eb] sm:text-[32px]">
                Two layers of protection. Each covers what the other cannot.
              </h2>
              <p className="mt-2 text-[14px] text-[#bbcabf]">
                Synthetic checks catch broken deployments before customers arrive. Real User
                Beacon catches failures happening on real customer phones right now.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {/* Card 1 */}
              <div className="flex flex-col justify-between rounded-xl border border-[#3c4a42]/80 bg-[#1d2026] p-6 shadow-lg">
                <div>
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-[#3c4a42]/60 bg-[#272a31] text-[#4edea3]">
                    <Bot className="h-5 w-5" />
                  </div>
                  <h3 className="mb-2 text-[17px] font-semibold text-[#e1e2eb]">
                    24/7 Synthetic Shopper + Video
                  </h3>
                  <p className="mb-4 text-[13px] leading-relaxed text-[#bbcabf]">
                    Headless Chromium tests real mobile &amp; desktop purchase journeys every
                    15–60 minutes, verifying variants, Add-to-Cart, promo codes, and checkout
                    transitions.
                  </p>
                  <div className="space-y-1.5 rounded-lg border border-[#3c4a42]/60 bg-[#0b0e14] p-3 font-mono text-[11px]">
                    <div className="flex items-center justify-between text-[#86948a]">
                      <span>RUNNER: mobile-iphone</span>
                      <span className="text-[#4edea3]">OK</span>
                    </div>
                    <div className="text-[#bbcabf]">&gt; Viewport 390x844 touch</div>
                    <div className="text-[#bbcabf]">&gt; Click Add to Cart</div>
                    <div className="text-[#4edea3]">&gt; /cart.js verified (item_count: 1)</div>
                    <div className="text-[#bbcabf]">&gt; Saved replay.webm</div>
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#3c4a42]/40 pt-3 font-mono text-[11px] text-[#86948a]">
                  <span>EVERY 15–60 MIN</span>
                  <span className="text-[#e1e2eb]">VIDEO PROOF</span>
                </div>
              </div>

              {/* Card 2 (Core Innovation - Highlighted) */}
              <div
                id="real-user-beacon"
                className="relative flex flex-col justify-between rounded-xl border-2 border-[#4edea3] bg-[#222730] p-6 shadow-[0_0_32px_rgba(16,185,129,0.14)]"
              >
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#4edea3] px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#002113]">
                  Noise-Filtered Real Errors
                </div>
                <div>
                  <div className="mb-4 mt-1 flex h-10 w-10 items-center justify-center rounded-lg border border-[#4edea3]/40 bg-[#4edea3]/15 text-[#4edea3]">
                    <Code2 className="h-5 w-5" />
                  </div>
                  <h3 className="mb-2 text-[17px] font-semibold text-[#e1e2eb]">
                    1-Line Real User Error Beacon
                  </h3>
                  <p className="mb-4 text-[13px] leading-relaxed text-[#bbcabf]">
                    Zero-dependency async snippet that catches live customer{" "}
                    <code className="text-[#4edea3]">/cart/add.js</code> 500s, uncaught JS
                    crashes, and CORS drops on your storefront, product and cart pages.
                    Browser-extension and cross-origin noise is filtered out.
                  </p>

                  <div className="relative mb-4 rounded-lg border border-[#3c4a42] bg-[#0b0e14] p-3 font-mono text-[11px]">
                    <div className="mb-1 text-[10px] uppercase text-[#86948a]">
                      {"// Paste into theme.liquid <head>"}
                    </div>
                    <div className="overflow-x-auto whitespace-nowrap pb-1 text-[#4edea3]">
                      {beaconSample}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyBeacon}
                      className="mt-2 inline-flex items-center gap-1 rounded border border-[#3c4a42] bg-[#1d2026] px-2 py-1 text-[10px] text-[#bbcabf] transition hover:border-[#4edea3] hover:text-[#4edea3] cursor-pointer"
                    >
                      {copiedSnippet ? (
                        <Check className="h-3 w-3 text-[#4edea3]" />
                      ) : (
                        <ClipboardCopy className="h-3 w-3" />
                      )}
                      <span>{copiedSnippet ? "Copied!" : "Copy Snippet"}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 rounded border border-[#4edea3]/30 bg-[#4edea3]/10 p-2 font-mono text-[11px] text-[#4edea3]">
                    <Gauge className="h-4 w-4 shrink-0" />
                    <span>&lt;3 KB async · Non-blocking sendBeacon</span>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-[#86948a]">
                    Shopify blocks theme scripts on its checkout pages, so the checkout step
                    itself is covered by the synthetic shopper above.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#3c4a42]/40 pt-3 font-mono text-[11px] font-semibold text-[#4edea3]">
                  <span>LIVE SHOPPER TELEMETRY</span>
                  <span>INSTANT ALERTS</span>
                </div>
              </div>

              {/* Card 3 */}
              <div className="flex flex-col justify-between rounded-xl border border-[#3c4a42]/80 bg-[#1d2026] p-6 shadow-lg">
                <div>
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-[#3c4a42]/60 bg-[#272a31] text-[#4edea3]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <h3 className="mb-2 text-[17px] font-semibold text-[#e1e2eb]">
                    Verified Alerts &amp; Pixel Audits
                  </h3>
                  <p className="mb-4 text-[13px] leading-relaxed text-[#bbcabf]">
                    Automatic verification retry before paging Slack, Discord, or Email — plus
                    continuous verification of Meta, GA4, TikTok, and Klaviyo tracking signals.
                  </p>
                  <div className="space-y-1.5 rounded-lg border border-[#3c4a42]/60 bg-[#0b0e14] p-3 font-mono text-[11px]">
                    {[
                      { name: "Meta Pixel", status: "ACTIVE" },
                      { name: "Google Analytics 4", status: "VIEW_ITEM + ATC" },
                      { name: "TikTok Pixel", status: "DETECTED" },
                      { name: "Klaviyo Onsite", status: "LOADED" },
                    ].map((p) => (
                      <div
                        key={p.name}
                        className="flex items-center justify-between border-b border-[#3c4a42]/30 py-1 last:border-b-0"
                      >
                        <span className="flex items-center gap-1.5 text-[#e1e2eb]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#4edea3]" />
                          <span>{p.name}</span>
                        </span>
                        <span className="text-[10px] text-[#4edea3]">{p.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#3c4a42]/40 pt-3 font-mono text-[11px] text-[#86948a]">
                  <span>SLACK · DISCORD · EMAIL</span>
                  <span className="text-[#e1e2eb]">AUTO-RETRY</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Architecture Metrics Strip (100% Honest Capabilities) */}
        <section className="px-4 py-14 sm:px-8">
          <div className="mx-auto max-w-[1240px] text-center">
            <p className="mb-6 font-mono text-[12px] uppercase tracking-widest text-[#86948a]">
              Built for Shopify, WooCommerce &amp; Headless DTC Stores
            </p>
            <div className="grid grid-cols-2 gap-4 rounded-xl border border-[#3c4a42]/70 bg-[#191c22] p-5 shadow-md lg:grid-cols-4">
              <div className="p-2 lg:border-r lg:border-[#3c4a42]/40">
                <div className="font-mono text-[30px] font-bold text-[#e1e2eb]">
                  5-Step
                </div>
                <div className="mt-1 text-[12px] text-[#bbcabf]">
                  Full Checkout Funnel Tested
                </div>
              </div>
              <div className="p-2 lg:border-r lg:border-[#3c4a42]/40">
                <div className="font-mono text-[30px] font-bold text-[#4edea3]">
                  &lt;20s
                </div>
                <div className="mt-1 text-[12px] text-[#bbcabf]">
                  Instant Video Audit Report
                </div>
              </div>
              <div className="p-2 lg:border-r lg:border-[#3c4a42]/40">
                <div className="font-mono text-[30px] font-bold text-[#e1e2eb]">
                  &lt;3 KB
                </div>
                <div className="mt-1 text-[12px] text-[#bbcabf]">
                  Async Real User Beacon
                </div>
              </div>
              <div className="p-2">
                <div className="font-mono text-[30px] font-bold text-[#4edea3]">
                  2-Stage
                </div>
                <div className="mt-1 text-[12px] text-[#bbcabf]">
                  Retry-Verified Alerts
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Transparent 3-Tier Pricing */}
        <section
          id="pricing"
          className="border-t border-[#3c4a42]/40 bg-[#0b0e14]/50 px-4 py-16 sm:px-8"
        >
          <div className="mx-auto max-w-[1240px]">
            <div className="mx-auto mb-10 max-w-2xl text-center">
              <h2 className="mb-2 text-[26px] font-semibold tracking-tight text-[#e1e2eb] sm:text-[32px]">
                Enterprise Checkout Protection Without the $5,000/mo Tag
              </h2>
              <p className="mb-6 text-[14px] text-[#bbcabf]">
                Simple, transparent pricing. Saving one broken weekend pays for 5 years.
              </p>

              {/* Billing Cycle Toggle */}
              <div className="inline-flex items-center gap-2 rounded-lg border border-[#3c4a42] bg-[#1d2026] p-1">
                <button
                  type="button"
                  onClick={() => setBilling("monthly")}
                  className={`rounded px-4 py-1.5 text-[12px] font-semibold transition cursor-pointer ${
                    billing === "monthly"
                      ? "bg-[#10b981] text-[#002113]"
                      : "text-[#bbcabf] hover:text-white"
                  }`}
                >
                  <span>Monthly</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBilling("annual")}
                  className={`flex items-center gap-1.5 rounded px-4 py-1.5 text-[12px] font-semibold transition cursor-pointer ${
                    billing === "annual"
                      ? "bg-[#10b981] text-[#002113]"
                      : "text-[#bbcabf] hover:text-white"
                  }`}
                >
                  <span>Annual</span>
                  <span className="rounded bg-[#0b0e14] px-1.5 py-0.5 font-mono text-[10px] text-[#4edea3]">
                    Save 20%
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                {
                  id: "starter" as WaitlistPlan,
                  name: "Starter",
                  tag: "SOLO DTC",
                  desc: "For growing Shopify & WooCommerce stores running paid ads.",
                  price: prices.starter,
                  featured: false,
                  features: [
                    "1 monitored store (iPhone + Desktop)",
                    "Hourly synthetic checkout checks",
                    "Full .webm video replays (7-day retention)",
                    "1-Line Real User Error Beacon (RUM)",
                    "Slack, Discord & Email alerts",
                  ],
                },
                {
                  id: "growth" as WaitlistPlan,
                  name: "Growth",
                  tag: "SCALING BRANDS",
                  desc: "For scaling brands spending $10k+/mo on Meta, TikTok & Google Ads.",
                  price: prices.growth,
                  featured: true,
                  features: [
                    "Up to 3 monitored stores",
                    "15-minute synthetic checks + Auto-Retry",
                    "Coupon code & Ad Pixel verification",
                    "30-day video replay & shareable reports",
                    "Unlimited Real User Beacon error stream",
                    "Instant Slack, Discord & Email alerts",
                  ],
                },
                {
                  id: "agency" as WaitlistPlan,
                  name: "Agency",
                  tag: "PORTFOLIO",
                  desc: "For Shopify dev agencies & performance marketing teams.",
                  price: prices.agency,
                  featured: false,
                  features: [
                    "Up to 15 client stores included",
                    "Priority 15-minute checkout scans",
                    "Shareable client engineering reports",
                    "Per-client Slack / Discord webhook routing",
                    "Batch Audit CLI for prospective store checks",
                  ],
                },
              ].map((plan) => (
                <div
                  key={plan.name}
                  className={`relative flex flex-col justify-between rounded-xl p-6 shadow-lg ${
                    plan.featured
                      ? "border-2 border-[#4edea3] bg-[#222730] shadow-[0_0_30px_rgba(16,185,129,0.12)]"
                      : "border border-[#3c4a42]/80 bg-[#1d2026]"
                  }`}
                >
                  {plan.featured && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#4edea3] px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#002113]">
                      Most Popular
                    </div>
                  )}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-[18px] font-semibold text-[#e1e2eb]">
                        {plan.name}
                      </h3>
                      <span
                        className={`font-mono text-[11px] ${
                          plan.featured ? "font-semibold text-[#4edea3]" : "text-[#86948a]"
                        }`}
                      >
                        {plan.tag}
                      </span>
                    </div>
                    <p className="mb-5 text-[12px] text-[#bbcabf]">{plan.desc}</p>
                    <div className="mb-6 flex items-baseline gap-1">
                      <span className="font-mono text-[38px] font-bold text-[#e1e2eb]">
                        {plan.price}
                      </span>
                      <span className="text-[12px] text-[#86948a]">/mo</span>
                    </div>
                    <ul className="space-y-2.5 border-t border-[#3c4a42]/40 pt-5 text-[13px] text-[#e1e2eb]">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4edea3]" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-7">
                    <button
                      type="button"
                      onClick={() => openWaitlist(plan.id)}
                      className={`inline-flex w-full items-center justify-center rounded-lg py-2.5 text-[13px] font-semibold transition cursor-pointer ${
                        plan.featured
                          ? "bg-[#10b981] text-[#002113] shadow-md hover:bg-[#4edea3]"
                          : "border border-[#3c4a42] bg-[#272a31] text-[#e1e2eb] hover:border-[#4edea3]/50"
                      }`}
                    >
                      <span>Join Early Access</span>
                    </button>
                    <p className="mt-2 text-center text-[11px] text-[#86948a]">
                      Free during beta · no card required
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. FAQ Accordion */}
        <section id="faq" className="px-4 py-16 sm:px-8">
          <div className="mx-auto max-w-[840px]">
            <div className="mb-10 text-center">
              <h2 className="mb-2 text-[26px] font-semibold tracking-tight text-[#e1e2eb] sm:text-[32px]">
                Frequently Asked Questions
              </h2>
              <p className="text-[14px] text-[#bbcabf]">
                What founders and e-commerce developers ask about synthetic checks and our
                1-line beacon.
              </p>
            </div>

            <div className="space-y-3">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="rounded-xl border border-[#3c4a42]/80 bg-[#1d2026] p-4"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="text-[15px] font-semibold text-[#e1e2eb]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#86948a] transition-transform ${
                          isOpen ? "rotate-180 text-[#4edea3]" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-3 border-t border-[#3c4a42]/40 pt-3 text-[13px] leading-relaxed text-[#bbcabf]">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. Bottom CTA Banner */}
        <section className="border-t border-[#3c4a42]/40 bg-[#191c22] px-4 py-16 sm:px-8">
          <div className="relative mx-auto max-w-[1060px] overflow-hidden rounded-2xl border border-[#4edea3]/40 bg-gradient-to-b from-[#272a31] to-[#1d2026] p-8 text-center shadow-2xl sm:p-12">
            <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-[#4edea3]/20 blur-[100px]" />
            <div className="relative z-10 mx-auto max-w-2xl">
              <div className="mb-4 inline-flex items-center gap-1.5 rounded border border-[#4edea3]/30 bg-[#4edea3]/10 px-3 py-1 font-mono text-[11px] text-[#4edea3]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#4edea3]" />
                <span>ZERO LOCK-IN · 2-MINUTE SETUP</span>
              </div>
              <h2 className="mb-3 text-[28px] font-bold leading-tight text-[#e1e2eb] sm:text-[38px]">
                Don&apos;t let a silent script break your weekend ad spend.
              </h2>
              <p className="mb-7 text-[14px] text-[#bbcabf]">
                Run a free mobile checkout &amp; pixel diagnostic on your store right now —
                no credit card required.
              </p>
              <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={focusHeroInput}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#10b981] px-6 py-3 text-[13px] font-bold text-[#002113] shadow-lg transition hover:bg-[#4edea3] sm:w-auto cursor-pointer"
                >
                  <span>Run Free Live Check Now</span>
                  <Zap className="h-4 w-4 fill-current" />
                </button>
                <Link
                  href="/dashboard"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#3c4a42] bg-[#0b0e14] px-6 py-3 text-[13px] font-semibold text-[#e1e2eb] transition hover:border-[#4edea3]/50 sm:w-auto"
                >
                  <span>Open Watchdog Dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#3c4a42]/40 bg-[#0b0e14]">
        <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8">
          <div className="mb-10 grid grid-cols-1 gap-8 md:grid-cols-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#4edea3]" />
                <span className="text-[16px] font-semibold text-[#e1e2eb]">
                  StoreVigil
                </span>
              </div>
              <p className="max-w-xs text-[12px] leading-relaxed text-[#bbcabf]">
                Automated synthetic checkout telemetry and 1-line real user error detection
                for modern Shopify and DTC brands.
              </p>
              <div className="flex items-center gap-2 font-mono text-[11px] text-[#4edea3]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#4edea3]" />
                <span>Watchdog Engine Active</span>
              </div>
            </div>

            <div>
              <h4 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#e1e2eb]">
                Observability
              </h4>
              <ul className="space-y-2 text-[12px] text-[#bbcabf]">
                <li>
                  <a href="#real-user-beacon" className="hover:text-[#4edea3]">
                    Real User Beacon (RUM)
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-[#4edea3]">
                    Checkout Step Health
                  </a>
                </li>
                <li>
                  <Link href="/dashboard" className="hover:text-[#4edea3]">
                    Live Error Stream
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#e1e2eb]">
                Platform
              </h4>
              <ul className="space-y-2 text-[12px] text-[#bbcabf]">
                <li>
                  <a href="#pricing" className="hover:text-[#4edea3]">
                    Pricing Tiers
                  </a>
                </li>
                <li>
                  <Link href="/dashboard" className="hover:text-[#4edea3]">
                    Watchdog Console
                  </Link>
                </li>
                <li>
                  <a href="#faq" className="hover:text-[#4edea3]">
                    Technical FAQ
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#e1e2eb]">
                CLI Batch Audit
              </h4>
              <p className="mb-2 text-[12px] text-[#bbcabf]">
                Run real-browser funnel checks directly from your terminal or CI pipeline.
              </p>
              <div className="rounded border border-[#3c4a42] bg-[#1d2026] p-2.5 font-mono text-[11px] text-[#e1e2eb]">
                <span className="text-[#4edea3]">$</span> npm run audit -- store.com
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between gap-3 border-t border-[#3c4a42]/30 pt-6 font-mono text-[11px] text-[#86948a] sm:flex-row">
            <div>© {new Date().getUTCFullYear()} StoreVigil. Checkout Integrity &amp; RUM Telemetry.</div>
            <div className="flex gap-5">
              <Link href="/dashboard" className="hover:text-[#e1e2eb]">
                Dashboard
              </Link>
              <a href="#pricing" className="hover:text-[#e1e2eb]">
                Pricing
              </a>
              <a href="#faq" className="hover:text-[#e1e2eb]">
                FAQ
              </a>
            </div>
          </div>
        </div>
      </footer>

      <WaitlistModal
        open={waitlistOpen}
        initialPlan={waitlistPlan}
        billing={billing}
        plans={waitlistPlans}
        onClose={() => setWaitlistOpen(false)}
      />
    </div>
  );
}
