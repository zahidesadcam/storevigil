const MAX_CONCURRENT = Math.max(1, Number(process.env.MAX_CONCURRENT_CHECKS) || 2);
const HOURLY_LIMIT_PER_IP = Math.max(
  3,
  Number(process.env.FREE_CHECK_HOURLY_LIMIT) || 12
);
const WINDOW_MS = 60 * 60 * 1000;

let activeChecks = 0;
const ipHits = new Map<string, number[]>();

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "local";
}

export function checkIpRateLimit(ip: string): {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
} {
  // Do not throttle localhost during local development unless explicitly requested
  if (
    (ip === "local" || ip === "127.0.0.1" || ip === "::1") &&
    process.env.ENFORCE_LOCAL_RATE_LIMIT !== "true"
  ) {
    return { allowed: true, remaining: HOURLY_LIMIT_PER_IP, retryAfterSec: 0 };
  }

  const now = Date.now();
  const timestamps = (ipHits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);

  if (timestamps.length >= HOURLY_LIMIT_PER_IP) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    ipHits.set(ip, timestamps);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  timestamps.push(now);
  ipHits.set(ip, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, HOURLY_LIMIT_PER_IP - timestamps.length),
    retryAfterSec: 0,
  };
}

export function acquireCheckSlot(): { acquired: boolean; active: number; max: number } {
  if (activeChecks >= MAX_CONCURRENT) {
    return { acquired: false, active: activeChecks, max: MAX_CONCURRENT };
  }
  activeChecks += 1;
  return { acquired: true, active: activeChecks, max: MAX_CONCURRENT };
}

export function releaseCheckSlot(): void {
  activeChecks = Math.max(0, activeChecks - 1);
}

const WAITLIST_HOURLY_LIMIT_PER_IP = Math.max(
  3,
  Number(process.env.WAITLIST_HOURLY_LIMIT) || 8
);
const waitlistHits = new Map<string, number[]>();

/** Separate, small limiter so waitlist spam cannot eat the free-check quota (and vice versa). */
export function checkWaitlistRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  if (
    (ip === "local" || ip === "127.0.0.1" || ip === "::1") &&
    process.env.ENFORCE_LOCAL_RATE_LIMIT !== "true"
  ) {
    return { allowed: true, retryAfterSec: 0 };
  }
  const now = Date.now();
  const timestamps = (waitlistHits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (timestamps.length >= WAITLIST_HOURLY_LIMIT_PER_IP) {
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - timestamps[0])) / 1000));
    waitlistHits.set(ip, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  waitlistHits.set(ip, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}
