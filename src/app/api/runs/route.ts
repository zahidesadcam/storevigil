import { NextResponse } from "next/server";
import { getStoreById, listRuns, saveRun } from "@/lib/db";
import { runVerifiedWatchdogCheck } from "@/lib/watchdog";
import { maybeDispatchStoreAlert } from "@/lib/alerts";
import {
  acquireCheckSlot,
  checkIpRateLimit,
  getClientIp,
  releaseCheckSlot,
} from "@/lib/rate-limit";
import { assertSafePublicUrl, requireAdminOrLocal } from "@/lib/security";
import type { DeviceProfile } from "@/lib/types";

export const maxDuration = 120;

export async function GET(request: Request) {
  const denied = requireAdminOrLocal(request);
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get("storeId") || undefined;
  return NextResponse.json({ runs: listRuns(storeId) });
}

export async function POST(request: Request) {
  let slotAcquired = false;

  try {
    const body = (await request.json()) as {
      storeId?: string;
      url?: string;
      productUrl?: string;
      couponCode?: string;
      device?: DeviceProfile;
      storeName?: string;
      verifyOnCritical?: boolean;
    };

    if (body.storeId) {
      const denied = requireAdminOrLocal(request);
      if (denied) return denied;
    }

    // Validate public URLs BEFORE consuming rate-limit quota or a Chromium slot (SSRF guard)
    let safeUrl: string | undefined;
    let safeProductUrl: string | undefined;
    if (!body.storeId) {
      if (!body.url) {
        return NextResponse.json(
          { error: "Either storeId or url is required." },
          { status: 400 }
        );
      }
      try {
        safeUrl = await assertSafePublicUrl(body.url);
        if (body.productUrl?.trim()) {
          safeProductUrl = await assertSafePublicUrl(body.productUrl);
        }
      } catch (urlErr) {
        return NextResponse.json(
          { error: urlErr instanceof Error ? urlErr.message : "Invalid store URL." },
          { status: 400 }
        );
      }

      // Apply IP rate limit to public / free ad-hoc checks
      const ip = getClientIp(request);
      const rate = checkIpRateLimit(ip);
      if (!rate.allowed) {
        return NextResponse.json(
          {
            error: `Hourly free check limit reached. Please retry in ${Math.ceil(
              rate.retryAfterSec / 60
            )} minute(s) or join early access for 24/7 scheduled monitoring.`,
          },
          {
            status: 429,
            headers: { "Retry-After": String(rate.retryAfterSec) },
          }
        );
      }
    }

    // Protect server RAM by capping concurrent Playwright Chromium sessions
    const slot = acquireCheckSlot();
    if (!slot.acquired) {
      return NextResponse.json(
        {
          error: `StoreVigil browser workers are currently busy (${slot.active}/${slot.max} checks running). Please try again in 15 seconds.`,
        },
        { status: 429, headers: { "Retry-After": "15" } }
      );
    }
    slotAcquired = true;

    if (body.storeId) {
      const store = getStoreById(body.storeId);
      if (!store) {
        return NextResponse.json({ error: "Store not found." }, { status: 404 });
      }
      const previousStatus = store.lastStatus;
      const run = await runVerifiedWatchdogCheck({
        storeId: store.id,
        storeName: store.name,
        url: store.url,
        productUrl: store.productUrl,
        couponCode: store.couponCode,
        device: body.device ?? store.device,
        verifyOnCritical: body.verifyOnCritical ?? true,
        retryDelayMs: 6000,
      });

      const alertResult = await maybeDispatchStoreAlert(store, run, previousStatus);
      run.alertSent = alertResult.sent;
      run.alertDeliveryNote = alertResult.note;
      saveRun(run);
      return NextResponse.json({ run }, { status: 201 });
    }

    const run = await runVerifiedWatchdogCheck({
      url: safeUrl!,
      storeName: body.storeName,
      productUrl: safeProductUrl,
      couponCode: body.couponCode,
      device: body.device ?? "mobile",
      verifyOnCritical: body.verifyOnCritical ?? false,
    });
    saveRun(run);
    return NextResponse.json({ run }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run check." },
      { status: 500 }
    );
  } finally {
    if (slotAcquired) {
      releaseCheckSlot();
    }
  }
}
