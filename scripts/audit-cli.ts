import { runVerifiedWatchdogCheck } from "../src/lib/watchdog";
import { saveRun } from "../src/lib/db";
import type { DeviceProfile } from "../src/lib/types";

async function main() {
  const allowAnalytics = process.argv.includes("--allow-analytics");
  const args = process.argv.slice(2).filter((a) => a !== "--allow-analytics");
  const url = args[0];
  const deviceArg = (args[1] as DeviceProfile | undefined) ?? "mobile";
  const couponCode = args[2];
  const productUrl = args[3];

  if (!url) {
    console.log(
      "Usage: npm run audit -- <store-url> [mobile|desktop] [optional-coupon] [optional-product-url] [--allow-analytics]"
    );
    console.log("Example: npm run audit -- https://allbirds.com mobile");
    process.exit(1);
  }

  console.log(
    `\n[StoreVigil] Starting ${deviceArg.toUpperCase()} shopper check on ${url}...\n`
  );
  const run = await runVerifiedWatchdogCheck({
    url,
    device: deviceArg,
    couponCode,
    productUrl,
    verifyOnCritical: true,
    retryDelayMs: 5000,
    // Default: pixel events are observed but never delivered to Meta/GA4/etc.
    blockAnalyticsDispatch: !allowAnalytics,
  });
  saveRun(run);

  console.log(`==================================================`);
  console.log(`Store:    ${run.storeName} (${run.platform.toUpperCase()})`);
  console.log(
    `Status:   ${run.status.toUpperCase()} | Score: ${run.score}/100${
      run.retryCount > 0 ? ` | Verified (${run.retryCount} retry)` : ""
    }`
  );
  console.log(`Duration: ${(run.totalDurationMs / 1000).toFixed(2)}s`);
  console.log(`==================================================\n`);

  for (const step of run.steps) {
    const icon =
      step.status === "passed"
        ? "[PASS]"
        : step.status === "warning"
          ? "[WARN]"
          : step.status === "failed"
            ? "[FAIL]"
            : "[SKIP]";
    console.log(`${icon} ${step.label} (${step.durationMs}ms)`);
    console.log(`       ${step.details}`);
  }

  if (run.pageErrors.length > 0) {
    console.log(`\nUncaught JS Errors (${run.pageErrors.length}):`);
    run.pageErrors.slice(0, 5).forEach((e) => console.log(`  - ${e}`));
  }

  if (run.videoUrl) {
    console.log(`\nVideo Replay saved to: data/runs/${run.id}/replay.webm (${run.videoUrl})`);
  }
  console.log(
    `\n--- Ready-to-Send Outreach / Incident Summary ---\n${run.outreachNote}\n`
  );
}

main().catch((err) => {
  console.error("[StoreVigil] Fatal error:", err);
  process.exit(1);
});
