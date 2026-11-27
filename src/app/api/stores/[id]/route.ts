import { NextResponse } from "next/server";
import { deleteStore, getStoreById, updateStore } from "@/lib/db";
import {
  assertSafePublicUrl,
  assertSafeWebhookUrl,
  requireAdminOrLocal,
} from "@/lib/security";
import type { AlertChannel, DeviceProfile } from "@/lib/types";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;
  const { id } = await context.params;
  const store = getStoreById(id);
  if (!store) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }
  return NextResponse.json({ store });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const existing = getStoreById(id);
    if (!existing) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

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

    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name.trim() || existing.name;
    if (body.url !== undefined) patch.url = await assertSafePublicUrl(body.url);
    if (body.productUrl !== undefined) {
      patch.productUrl = body.productUrl.trim()
        ? await assertSafePublicUrl(body.productUrl)
        : undefined;
    }
    if (body.couponCode !== undefined)
      patch.couponCode = body.couponCode.trim() || undefined;
    if (body.device !== undefined)
      patch.device = body.device === "desktop" ? "desktop" : "mobile";
    if (body.enabled !== undefined) patch.enabled = Boolean(body.enabled);
    if (body.checkIntervalMinutes !== undefined)
      patch.checkIntervalMinutes = Math.max(
        5,
        Number(body.checkIntervalMinutes) || 30
      );
    if (body.alertChannel !== undefined) {
      patch.alertChannel =
        body.alertChannel === "slack" ||
        body.alertChannel === "discord" ||
        body.alertChannel === "email"
          ? body.alertChannel
          : undefined;
    }
    const effectiveChannel =
      (patch.alertChannel as AlertChannel | undefined) ?? existing.alertChannel;
    if (body.alertWebhookUrl !== undefined) {
      const trimmed = body.alertWebhookUrl.trim();
      patch.alertWebhookUrl =
        trimmed && (effectiveChannel === "slack" || effectiveChannel === "discord")
          ? assertSafeWebhookUrl(trimmed, effectiveChannel)
          : trimmed || undefined;
    }
    if (body.alertEmail !== undefined)
      patch.alertEmail = body.alertEmail.trim() || undefined;
    if (body.alertCooldownMinutes !== undefined)
      patch.alertCooldownMinutes = Math.max(
        5,
        Number(body.alertCooldownMinutes) || 60
      );

    const updated = updateStore(id, patch);
    return NextResponse.json({ store: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update store." },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;
  const { id } = await context.params;
  const removed = deleteStore(id);
  if (!removed) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
