import { NextResponse } from "next/server";
import { getStoreById, listRumEvents, saveRumEvent } from "@/lib/db";
import { maybeDispatchRumAlert } from "@/lib/alerts";
import { isPublicLaunchMode, requireAdminOrLocal } from "@/lib/security";
import type { DeviceProfile, RumEventKind } from "@/lib/types";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const VALID_KINDS = new Set<RumEventKind>([
  "js_error",
  "promise_rejection",
  "cart_api_error",
  "checkout_error",
  "cors_or_network",
]);

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get("storeId") || undefined;
  return NextResponse.json(
    { events: listRumEvents(storeId, 60) },
    { headers: CORS_HEADERS }
  );
}

export async function POST(request: Request) {
  try {
    const rawText = await request.text();
    if (rawText.length > 8192) {
      return NextResponse.json(
        { error: "Payload too large." },
        { status: 413, headers: CORS_HEADERS }
      );
    }
    const body = JSON.parse(rawText || "{}") as {
      storeId?: string;
      kind?: RumEventKind;
      message?: string;
      pageUrl?: string;
      endpoint?: string;
      httpStatus?: number;
    };

    const storeId = (body.storeId || "").trim();
    if (!storeId) {
      return NextResponse.json(
        { error: "storeId is required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const kind: RumEventKind =
      body.kind && VALID_KINDS.has(body.kind) ? body.kind : "js_error";
    const ua = request.headers.get("user-agent") || "Unknown";
    const device: DeviceProfile = /Mobile|Android|iPhone|iPad/i.test(ua)
      ? "mobile"
      : "desktop";

    const store = getStoreById(storeId);
    if (isPublicLaunchMode() && !store) {
      return NextResponse.json(
        { error: "Unknown storeId." },
        { status: 404, headers: CORS_HEADERS }
      );
    }
    const saved = saveRumEvent({
      storeId,
      storeName: store?.name,
      kind,
      message: (body.message || "Unknown runtime error").slice(0, 320),
      pageUrl: (body.pageUrl || store?.url || "unknown").slice(0, 300),
      endpoint: body.endpoint ? body.endpoint.slice(0, 220) : undefined,
      httpStatus: typeof body.httpStatus === "number" ? body.httpStatus : undefined,
      userAgent: ua.slice(0, 180),
      device,
    });

    let alertResult = { sent: false, note: "Store not registered for alerts." };
    if (store) {
      alertResult = await maybeDispatchRumAlert(store, saved);
    }

    return NextResponse.json(
      { ok: true, event: saved, alert: alertResult },
      { status: 201, headers: CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid ingest payload." },
      { status: 400, headers: CORS_HEADERS }
    );
  }
}
