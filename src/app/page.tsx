import { listRuns } from "@/lib/db";
import { isPublicLaunchMode } from "@/lib/security";
import LandingClient from "./components/LandingClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const runs = listRuns(undefined, 20);
  // Show up to 5 distinct recent stores as live sample reports
  const seen = new Set<string>();
  const recentSamples = [];
  for (const r of runs) {
    if (seen.has(r.storeName)) continue;
    seen.add(r.storeName);
    recentSamples.push({
      id: r.id,
      storeName: r.storeName,
      status: r.status,
      score: r.score,
      device: r.device,
      platform: r.platform,
    });
    if (recentSamples.length >= 5) break;
  }

  return (
    <LandingClient
      recentRuns={recentSamples}
      publicLaunchMode={isPublicLaunchMode()}
    />
  );
}
