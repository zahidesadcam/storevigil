import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { listRumEvents, listRuns, listStores } from "@/lib/db";
import { isAdminTokenValue, isPublicLaunchMode } from "@/lib/security";
import DashboardClient from "../components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (isPublicLaunchMode()) {
    const cookieStore = await cookies();
    const token = cookieStore.get("sv_admin")?.value;
    if (!isAdminTokenValue(token)) {
      redirect("/#pricing");
    }
  }

  const stores = listStores();
  const runs = listRuns(undefined, 40);
  const rumEvents = listRumEvents(undefined, 40);

  return (
    <DashboardClient
      initialStores={stores}
      initialRuns={runs}
      initialRumEvents={rumEvents}
    />
  );
}
