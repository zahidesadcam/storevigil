import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
  Video,
  XCircle,
} from "lucide-react";
import { getRunById } from "@/lib/db";
import CopyLinkButton from "@/app/components/CopyLinkButton";
import type { CheckStatus, StepOutcome } from "@/lib/types";

export const dynamic = "force-dynamic";

function badgeForStatus(status: CheckStatus) {
  if (status === "healthy") {
    return {
      cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      label: "Healthy",
    };
  }
  if (status === "warning") {
    return {
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      label: "Technical Warnings",
    };
  }
  return {
    cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    label: "Action Needed",
  };
}

function StepIcon({ status }: { status: StepOutcome }) {
  if (status === "passed") {
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
  }
  if (status === "warning") {
    return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />;
  }
  if (status === "failed") {
    return <XCircle className="h-4 w-4 shrink-0 text-rose-400" />;
  }
  return <Clock className="h-4 w-4 shrink-0 text-slate-500" />;
}

export default async function ShareableReportPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  const run = getRunById(id);
  if (!run) {
    notFound();
  }

  const badge = badgeForStatus(run.status);
  const funnelSteps = run.steps.filter((s) => s.key !== "pixels_and_health");
  const funnelFailed = funnelSteps.some((s) => s.status === "failed");
  const funnelWarn = funnelSteps.some((s) => s.status === "warning");

  const criticalConsoleErrors = run.consoleErrors.filter((e) =>
    /CORS|TypeError|ReferenceError|SyntaxError|500|502|503|blocked by/i.test(e)
  );
  const runtimeHealthy =
    run.pageErrors.length === 0 &&
    criticalConsoleErrors.length === 0 &&
    run.networkFailures.filter((f) => f.isFirstParty && f.status >= 500).length === 0;

  return (
    <div className="min-h-screen bg-[#090c12] text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#090c12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/40">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <span className="text-sm font-bold text-white">StoreVigil Report</span>
          </Link>

          <div className="flex items-center gap-2">
            <CopyLinkButton path={`/report/${run.id}`} />
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <span>Dashboard</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {/* Report Title Banner */}
        <section className="rounded-2xl border border-slate-800 bg-[#101520] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <Link
                href="/"
                className="mb-3 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-300"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Run another free check</span>
              </Link>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold text-white">{run.storeName}</h1>
                <span
                  className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${badge.cls}`}
                >
                  {badge.label} · {run.score}/100
                </span>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs uppercase text-slate-300">
                  {run.device} · {run.platform}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <a
                  href={run.storeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                >
                  <span>{run.storeUrl}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <span>·</span>
                <span>Completed in {(run.totalDurationMs / 1000).toFixed(2)}s</span>
                <span>·</span>
                <span>{run.finishedAt.replace("T", " ").slice(0, 19)} UTC</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#090c12] px-5 py-3 text-center">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Health Score
              </div>
              <div className="mt-0.5 font-mono text-3xl font-extrabold text-white">
                {run.score}
                <span className="text-sm font-normal text-slate-500">/100</span>
              </div>
            </div>
          </div>

          {/* 3-Layer Surgical Breakdown Cards */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-4">
              <div className="text-xs font-medium text-slate-400">
                1. Checkout &amp; Cart Flow
              </div>
              <div
                className={`mt-1.5 text-sm font-semibold ${
                  funnelFailed
                    ? "text-rose-400"
                    : funnelWarn
                      ? "text-amber-300"
                      : "text-emerald-400"
                }`}
              >
                {funnelFailed
                  ? "Automated Flow Blocked"
                  : funnelWarn
                    ? "Completed with Minor Note"
                    : "Verified End-to-End"}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-4">
              <div className="text-xs font-medium text-slate-400">
                2. Runtime &amp; API Health
              </div>
              <div
                className={`mt-1.5 text-sm font-semibold ${
                  runtimeHealthy ? "text-emerald-400" : "text-amber-300"
                }`}
              >
                {runtimeHealthy
                  ? "0 JS Crashes · 0 CORS Blocks"
                  : `${run.pageErrors.length} JS Crash · ${criticalConsoleErrors.length} CORS/API`}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-4">
              <div className="text-xs font-medium text-slate-400">
                3. Ad Pixels &amp; Attribution
              </div>
              <div className="mt-1.5 text-sm font-semibold text-slate-200">
                {[
                  run.pixels.metaPixel.detected ? "Meta" : null,
                  run.pixels.googleAnalytics.detected ? "GA4" : null,
                  run.pixels.tiktokPixel.detected ? "TikTok" : null,
                  run.pixels.klaviyo.detected ? "Klaviyo" : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "None detected"}
              </div>
            </div>
          </div>
        </section>

        {/* Funnel Timeline + Video Replay */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-800 bg-[#101520] p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Step-by-Step Shopper Verification
              </h2>
              <div className="mt-3 space-y-2.5">
                {run.steps.map((step) => (
                  <div
                    key={step.key}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5">
                        <StepIcon status={step.status} />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {step.label}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {step.details}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-slate-500">
                      {step.durationMs}ms
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Technical Error Log */}
            <div className="rounded-2xl border border-slate-800 bg-[#101520] p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Captured Runtime, CORS &amp; Network Diagnostics
              </h2>
              {run.pageErrors.length === 0 &&
              run.consoleErrors.length === 0 &&
              run.networkFailures.length === 0 ? (
                <p className="mt-3 text-sm text-emerald-400">
                  No uncaught JavaScript exceptions, console errors, or failed HTTP
                  requests were captured during this shopper session.
                </p>
              ) : (
                <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto font-mono text-xs">
                  {run.pageErrors.map((err, i) => (
                    <li
                      key={`p-${i}`}
                      className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5 text-rose-300"
                    >
                      [JS CRASH] {err}
                    </li>
                  ))}
                  {run.consoleErrors.slice(0, 10).map((err, i) => (
                    <li
                      key={`c-${i}`}
                      className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-2.5 break-words text-orange-200"
                    >
                      [CONSOLE] {err}
                    </li>
                  ))}
                  {run.networkFailures.slice(0, 10).map((nf, i) => (
                    <li
                      key={`n-${i}`}
                      className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 break-all text-amber-200"
                    >
                      [HTTP {nf.status}] {nf.url}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-[#101520] p-5">
              <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Video className="h-3.5 w-3.5 text-emerald-400" />
                <span>Recorded Browser Replay</span>
              </div>
              {run.videoUrl ? (
                <video
                  src={run.videoUrl}
                  controls
                  className="max-h-96 w-full rounded-xl border border-slate-800 bg-black"
                />
              ) : (
                <div className="flex h-48 items-center justify-center rounded-xl border border-slate-800 bg-[#0b0f17] text-xs text-slate-500">
                  No video replay available.
                </div>
              )}
            </div>

            {run.steps.some((s) => s.screenshotUrl) && (
              <div className="rounded-2xl border border-slate-800 bg-[#101520] p-5">
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Captured Step Screenshots
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  {run.steps
                    .filter((s) => s.screenshotUrl)
                    .map((step) => (
                      <a
                        key={step.key}
                        href={step.screenshotUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="group overflow-hidden rounded-lg border border-slate-800 bg-black"
                      >
                        <img
                          src={step.screenshotUrl}
                          alt={`${step.label} screenshot`}
                          className="h-32 w-full object-cover object-top transition group-hover:scale-105"
                        />
                        <div className="border-t border-slate-800 bg-[#0b0f17] px-2 py-1 text-[11px] text-slate-300">
                          {step.label}
                        </div>
                      </a>
                    ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Bottom Conversion CTA */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-[#101520] to-[#101520] p-6">
          <div>
            <h2 className="text-base font-bold text-white">
              Monitor {run.storeName} 24/7 + Capture Real Shopper Errors
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              Add our 1-line StoreVigil Beacon script to catch real customer JS/CORS/cart
              failures (browser-extension noise filtered out) with Slack/Discord alerts.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <span>Set Up 24/7 Watchdog</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </main>
    </div>
  );
}
