import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { NextResponse } from "next/server";

/**
 * Returns true when StoreVigil is deployed publicly for early-access validation
 * (Landing + Free Live Check + Shareable Video Report + Waitlist).
 * In this mode, private admin routes (/dashboard, /api/stores, /api/alerts/test)
 * require ADMIN_TOKEN so anonymous visitors cannot mutate or abuse the server.
 */
export function isPublicLaunchMode(): boolean {
  return process.env.PUBLIC_LAUNCH_MODE === "true";
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function isAdminRequest(request: Request): boolean {
  if (!isPublicLaunchMode()) return true;
  const expected = process.env.ADMIN_TOKEN?.trim();
  if (!expected) return false;

  const auth = request.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token && safeEqual(token, expected)) return true;
  }

  const headerToken = request.headers.get("x-admin-token")?.trim();
  if (headerToken && safeEqual(headerToken, expected)) return true;

  const cookieToken = getCookieValue(request.headers.get("cookie"), "sv_admin");
  if (cookieToken && safeEqual(cookieToken, expected)) return true;

  return false;
}

export function isAdminTokenValue(token: string | undefined | null): boolean {
  if (!isPublicLaunchMode()) return true;
  const expected = process.env.ADMIN_TOKEN?.trim();
  if (!expected || !token) return false;
  return safeEqual(token.trim(), expected);
}

/**
 * Guard for admin-only API routes when PUBLIC_LAUNCH_MODE=true.
 * Returns a 403 NextResponse if blocked, or null if allowed.
 */
export function requireAdminOrLocal(request: Request): NextResponse | null {
  if (isAdminRequest(request)) return null;
  return NextResponse.json(
    {
      error:
        "This endpoint is restricted in public beta mode. Join the early-access waitlist to enable 24/7 monitored stores.",
    },
    { status: 403 }
  );
}

// ---------------------------------------------------------------------------
// SSRF Protection for Public Playwright Checks & Alert Webhooks
// ---------------------------------------------------------------------------

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true;

  const inRange = (cidrBase: string, prefixBits: number): boolean => {
    const base = ipv4ToInt(cidrBase);
    if (base === null) return false;
    const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0;
    return (n & mask) === (base & mask);
  };

  return (
    inRange("0.0.0.0", 8) || // "This" network
    inRange("10.0.0.0", 8) || // RFC1918 private
    inRange("100.64.0.0", 10) || // Carrier-grade NAT (RFC6598)
    inRange("127.0.0.0", 8) || // Loopback
    inRange("169.254.0.0", 16) || // Link-local & Cloud Run/GCP/AWS metadata (169.254.169.254)
    inRange("172.16.0.0", 12) || // RFC1918 private
    inRange("192.0.0.0", 24) || // IETF protocol assignments
    inRange("192.0.2.0", 24) || // TEST-NET-1
    inRange("192.168.0.0", 16) || // RFC1918 private
    inRange("198.18.0.0", 15) || // Benchmarking
    inRange("198.51.100.0", 24) || // TEST-NET-2
    inRange("203.0.113.0", 24) || // TEST-NET-3
    inRange("224.0.0.0", 4) || // Multicast
    inRange("240.0.0.0", 4) // Reserved / Broadcast
  );
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().split("%")[0];
  if (lower === "::" || lower === "::1") return true;

  // IPv4-mapped IPv6 address (e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254)
  if (lower.startsWith("::ffff:")) {
    const tail = lower.slice(7);
    if (net.isIPv4(tail)) return isPrivateOrReservedIpv4(tail);
    // Hex form like ::ffff:7f00:1
    const hexParts = tail.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
    return true;
  }

  // Unique local addresses fc00::/7 (fc.. / fd..)
  if (/^f[cd][0-9a-f]{2}:/i.test(lower)) return true;
  // Link-local fe80::/10 (fe80..febf)
  if (/^fe[89ab][0-9a-f]:/i.test(lower)) return true;
  // Multicast ff00::/8
  if (/^ff[0-9a-f]{2}:/i.test(lower)) return true;

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIpv4(ip);
  if (version === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".lan",
];

/**
 * Validates that a user-supplied store URL is a safe, public HTTP(S) storefront
 * and does not point to loopback, RFC1918 private networks, or cloud metadata IPs.
 */
export async function assertSafePublicUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 300) {
    throw new Error("Please enter a valid public store URL.");
  }

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error("Invalid URL format. Try something like mystore.com.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS storefront URLs are supported.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed.");
  }

  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    throw new Error("Only standard web ports (80/443) are supported for store checks.");
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) {
    throw new Error("Store hostname is required.");
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    throw new Error("Private or internal hostnames are not allowed.");
  }

  // Literal IP check (e.g., 127.0.0.1, 169.254.169.254, [::1])
  const unwrappedHost = host.startsWith("[") && host.endsWith("]")
    ? host.slice(1, -1)
    : host;
  if (net.isIP(unwrappedHost)) {
    if (isBlockedIp(unwrappedHost)) {
      throw new Error("Private, loopback, or metadata IP addresses are not allowed.");
    }
  } else {
    if (!host.includes(".")) {
      throw new Error("Please enter a full domain name (e.g. mystore.com).");
    }

    let addresses: Array<{ address: string; family: number }>;
    try {
      addresses = await dns.lookup(host, { all: true, verbatim: true });
    } catch {
      throw new Error(`Could not resolve domain "${host}". Check the spelling and try again.`);
    }

    if (addresses.length === 0) {
      throw new Error(`Domain "${host}" did not resolve to a public address.`);
    }

    for (const entry of addresses) {
      if (isBlockedIp(entry.address)) {
        throw new Error("Target domain resolves to a private or reserved network address.");
      }
    }
  }

  return (
    parsed.origin +
    (parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, ""))
  );
}

/**
 * Restricts Slack / Discord webhook URLs to official HTTPS hosts so alert webhooks
 * cannot be abused as an SSRF proxy.
 */
export function assertSafeWebhookUrl(
  rawUrl: string,
  channel: "slack" | "discord"
): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid webhook URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Webhook URL must use HTTPS.");
  }
  const host = parsed.hostname.toLowerCase();
  if (channel === "slack" && host !== "hooks.slack.com") {
    throw new Error("Slack webhook URL must use hooks.slack.com.");
  }
  if (
    channel === "discord" &&
    host !== "discord.com" &&
    host !== "discordapp.com" &&
    host !== "ptb.discord.com" &&
    host !== "canary.discord.com"
  ) {
    throw new Error("Discord webhook URL must use discord.com.");
  }
  return parsed.toString();
}
