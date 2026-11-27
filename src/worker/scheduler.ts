import { listStores, saveRun } from "../lib/db";
import { runVerifiedWatchdogCheck } from "../lib/watchdog";
import { maybeDispatchStoreAlert } from "../lib/alerts";
import type { MonitoredStore } from "../lib/types";

const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_MS) || 60_000;
const MAX_CONCURRENCY = Math.max(1, Number(process.env.WORKER_MAX_CONCURRENCY) || 2);
const ONCE_MODE = process.argv.includes("--once");

const activeStoreIds = new Set<string>();

function isStoreDue(store: MonitoredStore): boolean {
  if (!store.enabled) return false;
  if (activeStoreIds.has(store.id)) return false;
  if (!store.lastCheckedAt) return true;
  const elapsedMs = Date.now() - new Date(store.lastCheckedAt).getTime();
  return elapsedMs >= store.checkIntervalMinutes * 60_000;
}

async function processStore(store: MonitoredStore): Promise<void> {
  activeStoreIds.add(store.id);
  const previousStatus = store.lastStatus;
  console.log(
    `[Worker] Checking "${store.name}" (${store.device}, interval ${store.checkIntervalMinutes}m)...`
  );

  try {
    const run = await runVerifiedWatchdogCheck({
      storeId: store.id,
      storeName: store.name,
      url: store.url,
      productUrl: store.productUrl,
      couponCode: store.couponCode,
      device: store.device,
      verifyOnCritical: true,
    });

    const alertResult = await maybeDispatchStoreAlert(store, run, previousStatus);
    run.alertSent = alertResult.sent;
    run.alertDeliveryNote = alertResult.note;
    saveRun(run);

    console.log(
      `[Worker] Finished "${store.name}" -> ${run.status.toUpperCase()} (${run.score}/100) | Alert: ${alertResult.note}`
    );
  } catch (err) {
    console.error(
      `[Worker] Error checking "${store.name}":`,
      err instanceof Error ? err.message : err
    );
  } finally {
    activeStoreIds.delete(store.id);
  }
}

async function tick(): Promise<void> {
  const dueStores = listStores().filter(isStoreDue);
  if (dueStores.length === 0) {
    console.log(
      `[Worker] ${new Date().toISOString()} — No stores due (active: ${activeStoreIds.size}).`
    );
    return;
  }

  console.log(
    `[Worker] ${dueStores.length} store(s) due. Running with concurrency=${MAX_CONCURRENCY}...`
  );

  // Run due stores in bounded concurrent batches
  for (let i = 0; i < dueStores.length; i += MAX_CONCURRENCY) {
    const batch = dueStores.slice(i, i + MAX_CONCURRENCY);
    await Promise.all(batch.map((store) => processStore(store)));
  }
}

async function main() {
  console.log(
    `[StoreVigil Worker] Started (poll=${POLL_INTERVAL_MS / 1000}s, maxConcurrency=${MAX_CONCURRENCY}, once=${ONCE_MODE})`
  );

  await tick();

  if (ONCE_MODE) {
    console.log("[StoreVigil Worker] --once cycle complete. Exiting.");
    process.exit(0);
  }

  setInterval(() => {
    tick().catch((err) => console.error("[Worker] Tick error:", err));
  }, POLL_INTERVAL_MS);
}

main().catch((err) => {
  console.error("[StoreVigil Worker] Fatal error:", err);
  process.exit(1);
});
