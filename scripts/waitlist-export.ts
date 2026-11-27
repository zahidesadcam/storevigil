import { listWaitlist } from "../src/lib/db";

/**
 * Prints the early-access waitlist.
 *   npm run waitlist           -> readable table + plan summary
 *   npm run waitlist -- --csv  -> CSV (pipe into a file: npm run waitlist -- --csv > waitlist.csv)
 */
function csvCell(v: string | undefined): string {
  let s = (v ?? "").replace(/\r?\n/g, " ").replace(/"/g, '""');
  // Neutralise spreadsheet formula injection (=, +, -, @ at the start of a cell).
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return `"${s}"`;
}

const entries = listWaitlist();
const asCsv = process.argv.includes("--csv");

if (asCsv) {
  console.log("created_at,email,plan,billing,store_url,note");
  for (const e of entries) {
    console.log(
      [e.createdAt, e.email, e.plan, e.billing, e.storeUrl, e.note].map(csvCell).join(",")
    );
  }
} else if (entries.length === 0) {
  console.log("\nWaitlist is empty. No early-access requests yet.\n");
} else {
  const byPlan: Record<string, number> = {};
  for (const e of entries) byPlan[e.plan] = (byPlan[e.plan] ?? 0) + 1;
  console.log(`\nEarly-access waitlist: ${entries.length} request(s)`);
  console.log(
    "By plan: " +
      Object.entries(byPlan)
        .map(([k, v]) => `${k}=${v}`)
        .join("  ")
  );
  console.log("-".repeat(72));
  for (const e of entries) {
    console.log(
      `${e.createdAt.slice(0, 16).replace("T", " ")}  ${e.plan.padEnd(7)}  ${e.email}` +
        (e.storeUrl ? `  ${e.storeUrl}` : "")
    );
    if (e.note) console.log(`    note: ${e.note}`);
  }
  console.log("");
}
