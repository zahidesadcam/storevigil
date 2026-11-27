import { NextResponse } from "next/server";
import { isPublicLaunchMode } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "storevigil",
    version: "0.5.2",
    publicLaunchMode: isPublicLaunchMode(),
    resendConfigured: Boolean(
      process.env.RESEND_API_KEY?.trim() && process.env.WAITLIST_NOTIFY_EMAIL?.trim()
    ),
    uptimeSec: Math.floor(process.uptime()),
  });
}
