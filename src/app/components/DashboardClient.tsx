"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Code2,
  ExternalLink,
  Globe,
  Home,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tag,
  Trash2,
  Video,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  AlertChannel,
  CheckRun,
  CheckStatus,
  DeviceProfile,
  MonitoredStore,
  RumEvent,
  StepOutcome,
} from "@/lib/types";

interface Props {
  initialStores: MonitoredStore[];
  initialRuns: CheckRun[];
  initialRumEvents?: RumEvent[];
}

function statusStyles(status?: CheckStatus) {
  switch (status) {
    case "healthy":
      return {
        badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        bar: "bg-emerald-400",
        label: "Healthy",
      };
    case "warning":
      return {
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        bar: "bg-amber-400",
        label: "Warning",
      };
    case "critical":
      return {
        badge: "bg-rose-500/15 text-rose-300 border-rose-500/30",
        bar: "bg-rose-500",
        label: "Critical",
      };
    default:
      return {
        badge: "bg-slate-500/15 text-slate-300 border-slate-500/30",
        bar: "bg-slate-600",
        label: "Pending",
      };
  }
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

function formatTimeAgo(iso: string | undefined, nowMs: number | null): string {
  if (!iso) return "Never";
  if (nowMs === null) {
    return iso.length >= 16 ? `${iso.slice(11, 16)} UTC` : iso;
  }
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export default function DashboardClient({
  initialStores,
  initialRuns,
  initialRumEvents = [],
}: Props) {
  const [stores, setStores] = useState<MonitoredStore[]>(initialStores);
  const [runs, setRuns] = useState<CheckRun[]>(initialRuns);
  const [rumEvents, setRumEvents] = useState<RumEvent[]>(initialRumEvents);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    initialRuns[0]?.id ?? null
  );
  const [beaconStoreId, setBeaconStoreId] = useState<string>(
    initialStores[0]?.id ?? "demo"
  );
  const [originUrl, setOriginUrl] = useState<string>("https://your-storevigil-domain.app");
  const [copiedBeacon, setCopiedBeacon] = useState(false);
  const [simulatingRum, setSimulatingRum] = useState(false);

  // Instant quick-audit bar
  const [quickUrl, setQuickUrl] = useState("");
  const [quickCoupon, setQuickCoupon] = useState("");
  const [quickDevice, setQuickDevice] = useState<DeviceProfile>("mobile");
  const [runningTarget, setRunningTarget] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    if (typeof window !== "undefined") {
      setOriginUrl(window.location.origin);
    }
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Add / Edit Store modal state
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formProductUrl, setFormProductUrl] = useState("");
  const [formCouponCode, setFormCouponCode] = useState("");
  const [formDevice, setFormDevice] = useState<DeviceProfile>("mobile");
  const [formInterval, setFormInterval] = useState("30");
  const [formEnabled, setFormEnabled] = useState(true);
  const [formAlertChannel, setFormAlertChannel] = useState<AlertChannel | "">("");
  const [formAlertWebhookUrl, setFormAlertWebhookUrl] = useState("");
  const [formAlertEmail, setFormAlertEmail] = useState("");
  const [savingStore, setSavingStore] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [testAlertMsg, setTestAlertMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null;

  const refreshData = useCallback(async () => {
    const [storesRes, runsRes, rumRes] = await Promise.all([
      fetch("/api/stores"),
      fetch("/api/runs"),
      fetch("/api/ingest"),
    ]);
    if (storesRes.ok) {
      const data = (await storesRes.json()) as { stores: MonitoredStore[] };
      setStores(data.stores);
    }
    if (runsRes.ok) {
      const data = (await runsRes.json()) as { runs: CheckRun[] };
      setRuns(data.runs);
    }
    if (rumRes.ok) {
      const data = (await rumRes.json()) as { events: RumEvent[] };
      setRumEvents(data.events);
    }
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      refreshData().catch(() => {});
    }, 30_000);
    return () => clearInterval(timer);
  }, [autoRefresh, refreshData]);

  // Light-dismiss fallback for browsers without native dialog closedby support
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || typeof HTMLDialogElement === "undefined") return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  function openAddModal() {
    setEditingStoreId(null);
    setFormName("");
    setFormUrl("");
    setFormProductUrl("");
    setFormCouponCode("");
    setFormDevice("mobile");
    setFormInterval("30");
    setFormEnabled(true);
    setFormAlertChannel("");
    setFormAlertWebhookUrl("");
    setFormAlertEmail("");
    setTestAlertMsg(null);
    dialogRef.current?.showModal();
  }

  function openEditModal(store: MonitoredStore) {
    setEditingStoreId(store.id);
    setFormName(store.name);
    setFormUrl(store.url);
    setFormProductUrl(store.productUrl ?? "");
    setFormCouponCode(store.couponCode ?? "");
    setFormDevice(store.device);
    setFormInterval(String(store.checkIntervalMinutes || 30));
    setFormEnabled(store.enabled);
    setFormAlertChannel(store.alertChannel ?? "");
    setFormAlertWebhookUrl(store.alertWebhookUrl ?? "");
    setFormAlertEmail(store.alertEmail ?? "");
    setTestAlertMsg(null);
    dialogRef.current?.showModal();
  }

  async function handleQuickAudit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickUrl.trim() || runningTarget) return;
    setErrorBanner(null);
    setRunningTarget("quick");

    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: quickUrl.trim(),
          couponCode: quickCoupon.trim() || undefined,
          device: quickDevice,
        }),
      });
      const data = (await res.json()) as { run?: CheckRun; error?: string };
      if (!res.ok || !data.run) {
        throw new Error(data.error || "Check failed.");
      }
      setRuns((prev) => [data.run!, ...prev]);
      setSelectedRunId(data.run.id);
      setQuickUrl("");
      setQuickCoupon("");
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to run audit.");
    } finally {
      setRunningTarget(null);
    }
  }

  async function handleRunStoreCheck(store: MonitoredStore) {
    if (runningTarget) return;
    setErrorBanner(null);
    setRunningTarget(store.id);

    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: store.id }),
      });
      const data = (await res.json()) as { run?: CheckRun; error?: string };
      if (!res.ok || !data.run) {
        throw new Error(data.error || "Store check failed.");
      }
      await refreshData();
      setSelectedRunId(data.run.id);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Store check failed.");
    } finally {
      setRunningTarget(null);
    }
  }

  async function handleToggleStoreEnabled(store: MonitoredStore) {
    const res = await fetch(`/api/stores/${store.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !store.enabled }),
    });
    if (res.ok) {
      const data = (await res.json()) as { store: MonitoredStore };
      setStores((prev) => prev.map((s) => (s.id === store.id ? data.store : s)));
    }
  }

  async function handleSaveStore(e: React.FormEvent) {
    e.preventDefault();
    if (!formUrl.trim() || savingStore) return;
    setSavingStore(true);
    setErrorBanner(null);

    const payload = {
      name: formName.trim() || undefined,
      url: formUrl.trim(),
      productUrl: formProductUrl.trim(),
      couponCode: formCouponCode.trim(),
      device: formDevice,
      enabled: formEnabled,
      checkIntervalMinutes: Number(formInterval) || 30,
      alertChannel: formAlertChannel,
      alertWebhookUrl: formAlertWebhookUrl.trim(),
      alertEmail: formAlertEmail.trim(),
    };

    try {
      const endpoint = editingStoreId
        ? `/api/stores/${editingStoreId}`
        : "/api/stores";
      const method = editingStoreId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { store?: MonitoredStore; error?: string };
      if (!res.ok || !data.store) {
        throw new Error(data.error || "Could not save store.");
      }

      if (editingStoreId) {
        setStores((prev) =>
          prev.map((s) => (s.id === editingStoreId ? data.store! : s))
        );
      } else {
        setStores((prev) => [data.store!, ...prev]);
        setBeaconStoreId(data.store.id);
      }
      dialogRef.current?.close();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not save store.");
    } finally {
      setSavingStore(false);
    }
  }

  async function handleTestAlert() {
    if (!formAlertChannel || testingAlert) return;
    setTestingAlert(true);
    setTestAlertMsg(null);
    try {
      const res = await fetch("/api/alerts/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: formAlertChannel,
          webhookUrl: formAlertWebhookUrl,
          email: formAlertEmail,
          storeName: formName || formUrl || "StoreVigil Demo",
          storeUrl: formUrl || "https://example-store.com",
        }),
      });
      const data = (await res.json()) as { note?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Test alert failed.");
      }
      setTestAlertMsg({ ok: true, text: data.note || "Test alert sent!" });
    } catch (err) {
      setTestAlertMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Test alert failed.",
      });
    } finally {
      setTestingAlert(false);
    }
  }

  async function handleDeleteStore(id: string) {
    const res = await fetch(`/api/stores/${id}`, { method: "DELETE" });
    if (res.ok) {
      setStores((prev) => prev.filter((s) => s.id !== id));
    }
  }

  async function copyOutreach(run: CheckRun) {
    try {
      await navigator.clipboard.writeText(run.outreachNote);
      setCopiedId(run.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard blocked
    }
  }

  const embedSnippet = `<script async src="${originUrl}/api/beacon.js?store=${beaconStoreId}"></script>`;

  async function copyBeaconSnippet() {
    try {
      await navigator.clipboard.writeText(embedSnippet);
      setCopiedBeacon(true);
      setTimeout(() => setCopiedBeacon(false), 2000);
    } catch {
      // ignore
    }
  }

  async function handleSimulateRumEvent() {
    if (simulatingRum) return;
    setSimulatingRum(true);
    try {
      const targetStore = stores.find((s) => s.id === beaconStoreId);
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: beaconStoreId,
          kind: "cart_api_error",
          message: "HTTP 500 on /cart/add.js (simulated live shopper test)",
          pageUrl: targetStore?.url
            ? `${targetStore.url}/products/hero-sku`
            : "https://example-store.com/products/hero-sku",
          endpoint: "/cart/add.js",
          httpStatus: 500,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { event: RumEvent };
        setRumEvents((prev) => [data.event, ...prev]);
      }
    } finally {
      setSimulatingRum(false);
    }
  }

  const criticalCount = runs.filter((r) => r.status === "critical").length;
  const activeStoresCount = stores.filter((s) => s.enabled).length;
  const avgScore =
    runs.length > 0
      ? Math.round(runs.reduce((sum, r) => sum + r.score, 0) / runs.length)
      : null;

  return (
    <div className="min-h-screen bg-[#090c12] text-slate-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090c12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/40"
            >
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <Link
                  href="/"
                  className="text-base font-bold tracking-tight text-white hover:text-emerald-300"
                >
                  StoreVigil
                </Link>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  v0.5 Pro
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Synthetic Checkout Watchdog &amp; Real User Error Guard
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white md:inline-flex"
            >
              <Home className="h-3.5 w-3.5" />
              <span>Landing</span>
            </Link>
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`hidden items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition sm:inline-flex cursor-pointer ${
                autoRefresh
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${autoRefresh ? "animate-pulse" : ""}`} />
              <span>{autoRefresh ? "Live Polling: ON" : "Live Polling: OFF"}</span>
            </button>
            <button
              type="button"
              onClick={() => refreshData()}
              aria-label="Refresh dashboard"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-600 hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Store</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Instant Live Check Bar */}
        <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#111827] via-[#101520] to-[#0d141c] p-5 shadow-xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-semibold text-white">
                Instant Storefront &amp; Checkout Check
              </h1>
              <p className="text-sm text-slate-400">
                Simulates a real shopper: Storefront → Product → Auto Variant/Size → Add to Cart → Checkout → Coupon &amp; Ad Pixels with video replay.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleQuickAudit}
            className="flex flex-col gap-3 lg:flex-row lg:items-center"
          >
            <div className="relative flex-1">
              <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="Store URL (e.g. deathwishcoffee.com or gymshark.com)"
                className="w-full rounded-xl border border-slate-700/80 bg-[#090c12] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                required
              />
            </div>

            <div className="relative w-full lg:w-44">
              <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={quickCoupon}
                onChange={(e) => setQuickCoupon(e.target.value)}
                placeholder="Coupon (optional)"
                className="w-full rounded-xl border border-slate-700/80 bg-[#090c12] py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex rounded-xl border border-slate-700/80 bg-[#090c12] p-1">
              <button
                type="button"
                onClick={() => setQuickDevice("mobile")}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  quickDevice === "mobile"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>iPhone</span>
              </button>
              <button
                type="button"
                onClick={() => setQuickDevice("desktop")}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  quickDevice === "desktop"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Desktop</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={runningTarget !== null}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {runningTarget === "quick" ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              <span>
                {runningTarget === "quick" ? "Simulating..." : "Run Live Check"}
              </span>
            </button>
          </form>

          {errorBanner && (
            <div className="mt-3 flex items-center justify-between rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-sm text-rose-200">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                aria-label="Dismiss error"
                className="text-rose-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-[#101520] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Active Watchers</span>
              <Globe className="h-4 w-4 text-slate-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              <span>{activeStoresCount}</span>
              <span className="ml-1 text-sm font-normal text-slate-500">
                / {stores.length}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#101520] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Synthetic Runs</span>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{runs.length}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#101520] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Live Shopper Errors</span>
              <Zap className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-300">
              {rumEvents.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#101520] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Avg Health Score</span>
              <ShieldAlert className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              <span>{avgScore !== null ? `${avgScore}/100` : "—"}</span>
              <span className="ml-2 text-xs font-normal text-rose-400">
                ({criticalCount} critical)
              </span>
            </p>
          </div>
        </section>

        {/* Monitored Stores Table */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">Monitored Stores</h2>
            <span className="text-xs text-slate-400">
              Run <code className="rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">npm run worker</code> for 24/7 scheduled checks &amp; alerts
            </span>
          </div>

          {stores.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#101520]/60 p-8 text-center">
              <p className="text-sm text-slate-300">
                No stores saved yet. Run an instant check above or click{" "}
                <strong className="text-white">Add Store</strong> to configure 24/7 monitoring &amp; alerts.
              </p>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="stores-table-caption"
              className="sv-table-wrapper"
            >
              <table className="sv-table">
                <caption id="stores-table-caption">
                  Monitored e-commerce stores and latest checkout health status
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Store</th>
                    <th scope="col">Schedule &amp; Alerts</th>
                    <th scope="col">Device</th>
                    <th scope="col">Status &amp; History</th>
                    <th scope="col">Score</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {stores.map((store) => {
                    const st = statusStyles(store.lastStatus);
                    const isRunning = runningTarget === store.id;
                    const storeRuns = runs
                      .filter((r) => r.storeId === store.id)
                      .slice(0, 10)
                      .reverse();

                    return (
                      <tr key={store.id} className={!store.enabled ? "opacity-60" : ""}>
                        <th scope="row">
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white">
                                {store.name}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                                {store.platform}
                              </span>
                            </div>
                            <a
                              href={store.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-normal text-slate-400 hover:text-emerald-300"
                            >
                              <span>{store.url}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </th>
                        <td>
                          <div className="flex flex-col gap-1 text-xs">
                            <span className="text-slate-300">
                              <span>Every {store.checkIntervalMinutes}m · </span>
                              <span
                                className={
                                  store.enabled ? "text-emerald-400" : "text-slate-500"
                                }
                              >
                                {store.enabled ? "Active" : "Paused"}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <Bell className="h-3 w-3" />
                              <span>
                                {store.alertChannel
                                  ? `${store.alertChannel.toUpperCase()} alerts`
                                  : "No alerts"}
                                {store.couponCode ? ` · ${store.couponCode}` : ""}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1 text-xs capitalize text-slate-300">
                            {store.device === "mobile" ? (
                              <Smartphone className="h-3.5 w-3.5 text-slate-400" />
                            ) : (
                              <Monitor className="h-3.5 w-3.5 text-slate-400" />
                            )}
                            <span>{store.device}</span>
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.badge}`}
                              >
                                {st.label}
                              </span>
                              <span className="text-xs text-slate-500">
                                {formatTimeAgo(store.lastCheckedAt, nowMs)}
                              </span>
                            </div>
                            {storeRuns.length > 0 && (
                              <div
                                className="flex items-end gap-1"
                                title="Latest check history (oldest to newest)"
                              >
                                {storeRuns.map((sr) => (
                                  <button
                                    key={sr.id}
                                    type="button"
                                    onClick={() => setSelectedRunId(sr.id)}
                                    title={`${sr.score}/100 (${sr.status})`}
                                    className={`h-3.5 w-1.5 rounded-sm transition hover:scale-125 cursor-pointer ${
                                      statusStyles(sr.status).bar
                                    }`}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="font-mono text-sm font-semibold text-white">
                            {store.lastScore !== undefined
                              ? `${store.lastScore}/100`
                              : "—"}
                          </span>
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={runningTarget !== null}
                              onClick={() => handleRunStoreCheck(store)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${isRunning ? "animate-spin" : ""}`}
                              />
                              <span>{isRunning ? "Running..." : "Run"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStoreEnabled(store)}
                              aria-label={
                                store.enabled
                                  ? `Pause ${store.name}`
                                  : `Resume ${store.name}`
                              }
                              title={store.enabled ? "Pause watcher" : "Resume watcher"}
                              className="rounded-lg border border-slate-700/80 p-1.5 text-slate-400 transition hover:border-slate-500 hover:text-white cursor-pointer"
                            >
                              {store.enabled ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(store)}
                              aria-label={`Edit ${store.name}`}
                              title="Edit settings & alerts"
                              className="rounded-lg border border-slate-700/80 p-1.5 text-slate-400 transition hover:border-slate-500 hover:text-white cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStore(store.id)}
                              aria-label={`Remove ${store.name}`}
                              className="rounded-lg border border-slate-700/80 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 1-Line Real User Error Beacon (Live RUM) */}
        <section className="rounded-2xl border border-emerald-500/25 bg-[#101520] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-emerald-400" />
                <h2 className="text-base font-semibold text-white">
                  1-Line Real User Error Beacon (Noise-Filtered)
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Paste this &lt;3 KB snippet into your Shopify <code className="text-slate-300">theme.liquid</code> &lt;head&gt; to capture live shopper JS crashes, failed <code className="text-slate-300">/cart/add.js</code> requests, and CORS blocks.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stores.length > 0 && (
                <select
                  aria-label="Select store for beacon snippet"
                  value={beaconStoreId}
                  onChange={(e) => setBeaconStoreId(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#090c12] px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={simulatingRum}
                onClick={handleSimulateRumEvent}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>{simulatingRum ? "Sending..." : "Simulate Real Shopper Error"}</span>
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-slate-800 bg-[#090c12] p-3 sm:flex-row sm:items-center sm:justify-between">
            <code className="overflow-x-auto font-mono text-xs text-emerald-300">
              {embedSnippet}
            </code>
            <button
              type="button"
              onClick={copyBeaconSnippet}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white cursor-pointer"
            >
              {copiedBeacon ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <ClipboardCopy className="h-3.5 w-3.5" />
              )}
              <span>{copiedBeacon ? "Copied!" : "Copy Snippet"}</span>
            </button>
          </div>

          {/* Live Incoming RUM Events */}
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider">
                Live Shopper Error Stream ({rumEvents.length})
              </span>
            </div>
            {rumEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 bg-[#0b0f17] p-4 text-xs text-slate-500">
                No live shopper errors received yet. Click &quot;Simulate Real Shopper Error&quot; above or embed the snippet in your store to test real-time ingestion.
              </div>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {rumEvents.slice(0, 15).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f17] px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-rose-300">
                        {ev.kind.replace(/_/g, " ")}
                      </span>
                      <span className="shrink-0 font-semibold text-white">
                        {ev.storeName || ev.storeId}
                      </span>
                      <span className="truncate font-mono text-slate-300">
                        {ev.message}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-slate-500">
                      <span className="uppercase">{ev.device}</span>
                      <span>·</span>
                      <span>{formatTimeAgo(ev.receivedAt, nowMs)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Check History & Live Inspector */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Recent Runs List */}
          <div className="space-y-3 lg:col-span-4">
            <h2 className="text-base font-semibold text-white">Recent Check Runs</h2>
            {runs.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#101520] p-6 text-sm text-slate-400">
                Run your first store check above to inspect step timelines, video replays, and ad pixel health.
              </div>
            ) : (
              <div className="max-h-[760px] space-y-2 overflow-y-auto pr-1">
                {runs.map((run) => {
                  const st = statusStyles(run.status);
                  const active = selectedRun?.id === run.id;
                  return (
                    <button
                      key={run.id}
                      type="button"
                      onClick={() => setSelectedRunId(run.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition cursor-pointer ${
                        active
                          ? "border-emerald-500/60 bg-[#151e2e]"
                          : "border-slate-800 bg-[#101520] hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-white">
                          {run.storeName}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.badge}`}
                        >
                          {run.score}/100
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                        {run.summary}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="uppercase">
                          {run.device} · {run.platform}
                          {run.retryCount > 0 ? " · RETRIED" : ""}
                        </span>
                        <span>{formatTimeAgo(run.finishedAt, nowMs)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Run Detail Inspector */}
          <div className="lg:col-span-8">
            {selectedRun ? (
              <div className="space-y-5 rounded-2xl border border-slate-800 bg-[#101520] p-5">
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-white">
                        {selectedRun.storeName}
                      </h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          statusStyles(selectedRun.status).badge
                        }`}
                      >
                        {statusStyles(selectedRun.status).label} · {selectedRun.score}/100
                      </span>
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs uppercase text-slate-300">
                        {selectedRun.device}
                      </span>
                      {selectedRun.retryCount > 0 && (
                        <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                          Verified ({selectedRun.retryCount} retry)
                        </span>
                      )}
                      {selectedRun.alertSent && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                          <Bell className="h-3 w-3" />
                          <span>Alert Sent</span>
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {selectedRun.storeUrl} · Checked in{" "}
                      {(selectedRun.totalDurationMs / 1000).toFixed(2)}s
                      {selectedRun.alertDeliveryNote
                        ? ` · ${selectedRun.alertDeliveryNote}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/report/${selectedRun.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Shareable Report</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => copyOutreach(selectedRun)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white cursor-pointer"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      <span>
                        {copiedId === selectedRun.id
                          ? "Copied Summary!"
                          : "Copy Technical Note"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Funnel Step Timeline */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Shopper Funnel Verification
                  </h4>
                  <div className="space-y-2">
                    {selectedRun.steps.map((step) => (
                      <div
                        key={step.key}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0b0f17] p-3"
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5">
                            <StepIcon status={step.status} />
                          </div>
                          <div>
                            <div className="text-sm font-medium text-white">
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

                {/* Video Replay + Diagnostics */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <Video className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Recorded Browser Replay</span>
                    </div>
                    {selectedRun.videoUrl ? (
                      <video
                        key={selectedRun.videoUrl}
                        src={selectedRun.videoUrl}
                        controls
                        className="max-h-80 w-full rounded-xl border border-slate-800 bg-black"
                      />
                    ) : (
                      <div className="flex h-48 items-center justify-center rounded-xl border border-slate-800 bg-[#0b0f17] text-xs text-slate-500">
                        No video recorded for this run.
                      </div>
                    )}
                  </div>

                  {/* Ad Pixels & Runtime Errors */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Ad Pixels &amp; Diagnostics
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
                        <div className="text-xs font-medium text-slate-300">
                          Meta Pixel
                        </div>
                        <div
                          className={`mt-1 text-xs font-semibold ${
                            selectedRun.pixels.metaPixel.detected
                              ? "text-emerald-400"
                              : "text-slate-500"
                          }`}
                        >
                          {selectedRun.pixels.metaPixel.detected
                            ? selectedRun.pixels.metaPixel.events.join(", ") || "Active"
                            : "Not detected"}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
                        <div className="text-xs font-medium text-slate-300">
                          GA4 / GTM
                        </div>
                        <div
                          className={`mt-1 text-xs font-semibold ${
                            selectedRun.pixels.googleAnalytics.detected
                              ? "text-emerald-400"
                              : "text-slate-500"
                          }`}
                        >
                          {selectedRun.pixels.googleAnalytics.detected
                            ? selectedRun.pixels.googleAnalytics.events
                                .slice(0, 3)
                                .join(", ") || "Active"
                            : "Not detected"}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
                        <div className="text-xs font-medium text-slate-300">
                          TikTok Pixel
                        </div>
                        <div
                          className={`mt-1 text-xs font-semibold ${
                            selectedRun.pixels.tiktokPixel.detected
                              ? "text-emerald-400"
                              : "text-slate-500"
                          }`}
                        >
                          {selectedRun.pixels.tiktokPixel.detected
                            ? "Active"
                            : "Not detected"}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
                        <div className="text-xs font-medium text-slate-300">
                          Klaviyo
                        </div>
                        <div
                          className={`mt-1 text-xs font-semibold ${
                            selectedRun.pixels.klaviyo.detected
                              ? "text-emerald-400"
                              : "text-slate-500"
                          }`}
                        >
                          {selectedRun.pixels.klaviyo.detected ? "Active" : "Not detected"}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                        <span>Runtime, Console &amp; Network Errors</span>
                        <span className="font-mono text-slate-400">
                          {selectedRun.pageErrors.length} JS ·{" "}
                          {selectedRun.consoleErrors.length} Console ·{" "}
                          {selectedRun.networkFailures.length} HTTP
                        </span>
                      </div>
                      {selectedRun.pageErrors.length === 0 &&
                      selectedRun.consoleErrors.length === 0 &&
                      selectedRun.networkFailures.length === 0 ? (
                        <p className="mt-1.5 text-xs text-emerald-400">
                          No uncaught JS crashes, console errors, or HTTP errors captured.
                        </p>
                      ) : (
                        <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto font-mono text-[11px]">
                          {selectedRun.pageErrors.map((err, i) => (
                            <li key={`pe-${i}`} className="break-words text-rose-300">
                              [JS] {err}
                            </li>
                          ))}
                          {selectedRun.consoleErrors.slice(0, 8).map((err, i) => (
                            <li key={`ce-${i}`} className="break-words text-orange-300">
                              [CONSOLE] {err}
                            </li>
                          ))}
                          {selectedRun.networkFailures.slice(0, 8).map((nf, i) => (
                            <li key={`nf-${i}`} className="truncate text-amber-300">
                              [{nf.status}] {nf.url}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

                {/* Step Screenshots */}
                {selectedRun.steps.some((s) => s.screenshotUrl) && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Captured Step Screenshots
                    </h4>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {selectedRun.steps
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
                              className="h-36 w-full object-cover object-top transition group-hover:scale-105"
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
            ) : (
              <div className="flex h-full min-h-[300px] items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#101520]/50 p-8 text-center text-sm text-slate-400">
                Select a check run on the left or run a live store check above to inspect video replays and errors.
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Native Accessible Modal Dialog for Adding / Editing a Monitored Store */}
      <dialog
        ref={dialogRef}
        aria-labelledby="store-dialog-title"
        className="sv-dialog"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h1 id="store-dialog-title" className="text-base font-semibold text-white">
            {editingStoreId ? "Edit Monitored Store" : "Add Monitored Store"}
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSaveStore} className="space-y-4 p-5">
          <div>
            <label
              htmlFor="store-url"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Store URL *
            </label>
            <input
              id="store-url"
              type="text"
              autoFocus
              required
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder="https://example-store.com"
              className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="store-name"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Store Name
              </label>
              <input
                id="store-name"
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="My Shopify Brand"
                className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="store-coupon"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Test Coupon Code (optional)
              </label>
              <input
                id="store-coupon"
                type="text"
                value={formCouponCode}
                onChange={(e) => setFormCouponCode(e.target.value)}
                placeholder="WELCOME10"
                className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="product-url"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Specific Product URL (optional — auto-discovered if blank)
            </label>
            <input
              id="product-url"
              type="text"
              value={formProductUrl}
              onChange={(e) => setFormProductUrl(e.target.value)}
              placeholder="https://example-store.com/products/hero-sku"
              className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="store-device"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Shopper Device
              </label>
              <select
                id="store-device"
                value={formDevice}
                onChange={(e) => setFormDevice(e.target.value as DeviceProfile)}
                className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="mobile">iPhone (Mobile)</option>
                <option value="desktop">Desktop Chrome</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="store-interval"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Check Frequency
              </label>
              <select
                id="store-interval"
                value={formInterval}
                onChange={(e) => setFormInterval(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="15">Every 15 min</option>
                <option value="30">Every 30 min</option>
                <option value="60">Every 60 min</option>
              </select>
            </div>
          </div>

          {/* Alerts Configuration */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Bell className="h-3.5 w-3.5 text-emerald-400" />
                <span>Incident &amp; Recovery Alerts</span>
              </span>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formEnabled}
                  onChange={(e) => setFormEnabled(e.target.checked)}
                />
                <span>24/7 Active</span>
              </label>
            </div>

            <div>
              <label
                htmlFor="alert-channel"
                className="mb-1 block text-xs text-slate-400"
              >
                Alert Channel
              </label>
              <select
                id="alert-channel"
                value={formAlertChannel}
                onChange={(e) => {
                  setFormAlertChannel(e.target.value as AlertChannel | "");
                  setTestAlertMsg(null);
                }}
                className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Disabled (Dashboard only)</option>
                <option value="slack">Slack Incoming Webhook</option>
                <option value="discord">Discord Webhook</option>
                <option value="email">Email (Resend API)</option>
              </select>
            </div>

            {(formAlertChannel === "slack" || formAlertChannel === "discord") && (
              <div>
                <label
                  htmlFor="alert-webhook"
                  className="mb-1 block text-xs text-slate-400"
                >
                  {formAlertChannel === "slack"
                    ? "Slack Webhook URL"
                    : "Discord Webhook URL"}
                </label>
                <input
                  id="alert-webhook"
                  type="url"
                  value={formAlertWebhookUrl}
                  onChange={(e) => setFormAlertWebhookUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                  className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            {formAlertChannel === "email" && (
              <div>
                <label
                  htmlFor="alert-email"
                  className="mb-1 block text-xs text-slate-400"
                >
                  Recipient Email (requires RESEND_API_KEY)
                </label>
                <input
                  id="alert-email"
                  type="email"
                  value={formAlertEmail}
                  onChange={(e) => setFormAlertEmail(e.target.value)}
                  placeholder="founder@yourstore.com"
                  className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            {formAlertChannel && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={testingAlert}
                  onClick={handleTestAlert}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{testingAlert ? "Sending..." : "Send Test Alert"}</span>
                </button>
                {testAlertMsg && (
                  <span
                    className={`text-xs ${
                      testAlertMsg.ok ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {testAlertMsg.text}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 cursor-pointer"
            >
              <span>Cancel</span>
            </button>
            <button
              type="submit"
              disabled={savingStore}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              <span>
                {savingStore
                  ? "Saving..."
                  : editingStoreId
                    ? "Update Store"
                    : "Save Store"}
              </span>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
