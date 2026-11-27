import { NextResponse } from "next/server";
import { dispatchAlertToChannel } from "@/lib/alerts";
import { assertSafeWebhookUrl, requireAdminOrLocal } from "@/lib/security";
import type { AlertChannel } from "@/lib/types";

export async function POST(request: Request) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;

  try {
    const body = (await request.json()) as {
      channel?: AlertChannel;
      webhookUrl?: string;
      email?: string;
      storeName?: string;
      storeUrl?: string;
    };

    if (
      body.channel !== "slack" &&
      body.channel !== "discord" &&
      body.channel !== "email"
    ) {
      return NextResponse.json(
        { error: "Valid alert channel (slack, discord, or email) is required." },
        { status: 400 }
      );
    }

    const safeWebhookUrl =
      body.channel === "slack" || body.channel === "discord"
        ? assertSafeWebhookUrl(body.webhookUrl ?? "", body.channel)
        : undefined;

    const result = await dispatchAlertToChannel(
      body.channel,
      {
        webhookUrl: safeWebhookUrl,
        email: body.email?.trim(),
      },
      {
        kind: "test",
        storeName: body.storeName?.trim() || "Demo Store",
        storeUrl: body.storeUrl?.trim() || "https://example-store.com",
        status: "healthy",
        score: 100,
        device: "mobile",
        summary:
          "This is a test alert from StoreVigil. Your checkout watchdog notifications are wired up!",
        failedSteps: [],
      }
    );

    return NextResponse.json({ ok: true, note: result.note });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Test alert failed." },
      { status: 400 }
    );
  }
}
