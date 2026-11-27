import fs from "node:fs";
import path from "node:path";
import { runVerifiedWatchdogCheck } from "../src/lib/watchdog";
import { saveRun } from "../src/lib/db";
import type { CheckRun, DeviceProfile } from "../src/lib/types";

async function main() {
  const args = process.argv.slice(2);
  const filePathArg = args[0];
  const deviceArg = (args[1] as DeviceProfile | undefined) ?? "mobile";

  if (!filePathArg) {
    console.log("Usage: npm run audit:batch -- <urls-file.txt> [mobile|desktop]");
    console.log("Example: npm run audit:batch -- sample-stores.txt mobile");
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), filePathArg);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`File not found: ${resolvedPath}`);
    process.exit(1);
  }

  const urls = fs
    .readFileSync(resolvedPath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));

  if (urls.length === 0) {
    console.error("No store URLs found in input file.");
    process.exit(1);
  }

  console.log(
    `\n[StoreVigil Batch] Auditing ${urls.length} store(s) on ${deviceArg.toUpperCase()}...\n`
  );

  const results: CheckRun[] = [];
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    console.log(`[${i + 1}/${urls.length}] Checking ${url}...`);
    try {
      const run = await runVerifiedWatchdogCheck({
        url,
        device: deviceArg,
        verifyOnCritical: true,
        retryDelayMs: 5000,
      });
      saveRun(run);
      results.push(run);
      console.log(
        `    -> ${run.status.toUpperCase()} (${run.score}/100) | ${run.summary}`
      );
    } catch (err) {
      console.error(
        `    -> ERROR: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const flagged = results.filter((r) => r.status !== "healthy");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const reportDir = path.join(process.cwd(), "data");
  fs.mkdirSync(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, `batch-report-${stamp}.md`);

  const lines: string[] = [
    `# StoreVigil Batch Audit Report (${new Date().toISOString()})`,
    ``,
    `- **Total Audited:** ${results.length}`,
    `- **Device:** ${deviceArg.toUpperCase()}`,
    `- **Flagged (Critical / Warning):** ${flagged.length}`,
    `- **Healthy:** ${results.length - flagged.length}`,
    ``,
    `## Summary Table`,
    ``,
    `| Store | Platform | Status | Score | Summary | Video |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- |`,
    ...results.map(
      (r) =>
        `| ${r.storeName} | ${r.platform.toUpperCase()} | ${r.status.toUpperCase()} | ${r.score}/100 | ${r.summary} | ${r.videoUrl ? `data/runs/${r.id}/replay.webm` : "—"} |`
    ),
    ``,
    `## Actionable Outreach Notes (Flagged Stores)`,
    ``,
  ];

  if (flagged.length === 0) {
    lines.push("All audited stores passed cleanly!");
  } else {
    for (const r of flagged) {
      lines.push(`### ${r.storeName} — ${r.status.toUpperCase()} (${r.score}/100)`);
      lines.push(`- URL: ${r.storeUrl}`);
      if (r.videoUrl) lines.push(`- Video Replay: \`data/runs/${r.id}/replay.webm\``);
      lines.push("");
      lines.push("```text");
      lines.push(r.outreachNote);
      lines.push("```");
      lines.push("");
    }
  }

  fs.writeFileSync(reportPath, lines.join("\n"), "utf8");
  console.log(`\n[StoreVigil Batch] Done! Report saved to: ${reportPath}\n`);
}

main().catch((err) => {
  console.error("[StoreVigil Batch] Fatal error:", err);
  process.exit(1);
});
