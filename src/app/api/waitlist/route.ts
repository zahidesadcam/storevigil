import { NextResponse } from "next/server";
import { saveWaitlistEntry } from "@/lib/db";
import { notifyWaitlistSignup } from "@/lib/alerts";
import { checkWaitlistRateLimit, getClientIp } from "@/lib/rate-limit";
import type { WaitlistPlan } from "@/lib/types";

const VALID_PLANS = new Set<WaitlistPlan>(["starter", "growth", "agency"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Early-access waitlist intake.
 * Intentionally POST-only: collected emails are never exposed over HTTP.
 * Read them locally with `npm run waitlist`.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkWaitlistRateLimit(ip);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again a bit later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      email?: unknown;
      storeUrl?: unknown;
      plan?: unknown;
      billing?: unknown;
      note?: unknown;
      company?: unknown; // honeypot: real users never see or fill this
    };

    // Honeypot tripped: pretend success so bots learn nothing.
    if (typeof body.company === "string" && body.company.trim() !== "") {
      return NextResponse.json({ ok: true });
    }

    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (!email || email.length > 160 || !EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const plan = body.plan as WaitlistPlan;
    if (!VALID_PLANS.has(plan)) {
      return NextResponse.json({ error: "Please pick a plan." }, { status: 400 });
    }

    // Store URL is optional but, if given, must look like a real http(s) URL.
    let storeUrl: string | undefined;
    if (typeof body.storeUrl === "string" && body.storeUrl.trim()) {
      const raw = body.storeUrl.trim().slice(0, 200);
      const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      try {
        const parsed = new URL(withProtocol);
        if (!parsed.hostname.includes(".")) throw new Error("bad host");
        storeUrl = parsed.origin;
      } catch {
        return NextResponse.json(
          { error: "That store URL doesn't look right. Try something like mystore.com." },
          { status: 400 }
        );
      }
    }

    const billing =
      body.billing === "monthly" || body.billing === "annual" ? body.billing : undefined;
    // Strip control characters (terminal escape codes etc.) before storing free text.
    const note =
      typeof body.note === "string" && body.note.trim()
        ? body.note.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, 500)
        : undefined;

    const { entry, created } = saveWaitlistEntry({
      email,
      storeUrl,
      plan,
      billing,
      note,
      source: "landing_pricing",
    });

    // Notify founder via Resend + structured container log (never fails the signup if Resend hiccups)
    await notifyWaitlistSignup(entry, created).catch(() => {});

    return NextResponse.json({ ok: true, created }, { status: created ? 201 : 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save your request." },
      { status: 500 }
    );
  }
}
