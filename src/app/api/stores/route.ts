import { NextResponse } from "next/server";
import { createStore, listStores } from "@/lib/db";
import {
  assertSafePublicUrl,
  assertSafeWebhookUrl,
  requireAdminOrLocal,
} from "@/lib/security";
import type { AlertChannel, DeviceProfile } from "@/lib/types";

export async function GET(request: Request) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;
  return NextResponse.json({ stores: listStores() });
}

export async function POST(request: Request) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;

  try {
    const body = (await request.json()) as {
      name?: string;
      url?: string;
      productUrl?: string;
      couponCode?: string;
      device?: DeviceProfile;
      enabled?: boolean;
      checkIntervalMinutes?: number;
      alertChannel?: AlertChannel | "";
      alertWebhookUrl?: string;
      alertEmail?: string;
      alertCooldownMinutes?: number;
    };

    if (!body.url) {
      return NextResponse.json({ error: "Store URL is required." }, { status: 400 });
    }

    const normalizedUrl = await assertSafePublicUrl(body.url);
    const safeProductUrl = body.productUrl?.trim()
      ? await assertSafePublicUrl(body.productUrl)
      : undefined;
    const hostname = new URL(normalizedUrl).hostname.replace(/^www\./, "");
    const alertChannel =
      body.alertChannel === "slack" ||
      body.alertChannel === "discord" ||
      body.alertChannel === "email"
        ? body.alertChannel
        : undefined;

    let safeWebhookUrl = body.alertWebhookUrl?.trim() || undefined;
    if (safeWebhookUrl && (alertChannel === "slack" || alertChannel === "discord")) {
      safeWebhookUrl = assertSafeWebhookUrl(safeWebhookUrl, alertChannel);
    }

    const store = createStore({
      name: body.name?.trim() || hostname,
      url: normalizedUrl,
      productUrl: safeProductUrl,
      couponCode: body.couponCode?.trim() || undefined,
      device: body.device === "desktop" ? "desktop" : "mobile",
      platform: "custom",
      enabled: body.enabled ?? true,
      checkIntervalMinutes: Math.max(5, Number(body.checkIntervalMinutes) || 30),
      alertChannel,
      alertWebhookUrl: safeWebhookUrl,
      alertEmail: body.alertEmail?.trim() || undefined,
      alertCooldownMinutes: Math.max(5, Number(body.alertCooldownMinutes) || 60),
    });

    return NextResponse.json({ store }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request." },
      { status: 400 }
    );
  }
}
