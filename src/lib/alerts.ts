import { recordStoreAlert } from "./db";
import type {
  AlertChannel,
  CheckRun,
  CheckStatus,
  MonitoredStore,
  RumEvent,
  WaitlistEntry,
} from "./types";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface AlertPayload {
  kind: "incident" | "recovered" | "test";
  storeName: string;
  storeUrl: string;
  status: CheckStatus;
  score: number;
  device: string;
  summary: string;
  failedSteps: string[];
  videoUrl?: string;
}

export interface AlertDispatchResult {
  sent: boolean;
  note: string;
}

async function sendSlackWebhook(
  webhookUrl: string,
  payload: AlertPayload
): Promise<AlertDispatchResult> {
  const headline =
    payload.kind === "recovered"
      ? `✅ RECOVERED: ${payload.storeName} is healthy again (${payload.score}/100)`
      : payload.kind === "test"
        ? `🔔 StoreVigil Test Alert — ${payload.storeName}`
        : `🚨 CRITICAL INCIDENT: ${payload.storeName} (${payload.score}/100)`;

  const details =
    payload.failedSteps.length > 0
      ? payload.failedSteps.map((s) => `• ${s}`).join("\n")
      : payload.summary;

  const body = {
    text: headline,
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: headline.slice(0, 145) },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Store:*\n${payload.storeUrl}` },
          {
            type: "mrkdwn",
            text: `*Device / Score:*\n${payload.device.toUpperCase()} · ${payload.score}/100`,
          },
        ],
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: `*Details:*\n${details}` },
      },
      ...(payload.videoUrl
        ? [
            {
              type: "context",
              elements: [
                {
                  type: "mrkdwn",
                  text: `Video Replay Path: \`${payload.videoUrl}\``,
                },
              ],
            },
          ]
        : []),
    ],
  };

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Slack webhook failed with HTTP ${res.status}`);
  }
  return { sent: true, note: "Delivered to Slack webhook." };
}

async function sendDiscordWebhook(
  webhookUrl: string,
  payload: AlertPayload
): Promise<AlertDispatchResult> {
  const color =
    payload.kind === "recovered"
      ? 0x10b981
      : payload.kind === "test"
        ? 0x38bdf8
        : 0xf43f5e;

  const title =
    payload.kind === "recovered"
      ? `RECOVERED: ${payload.storeName}`
      : payload.kind === "test"
        ? `StoreVigil Test Alert — ${payload.storeName}`
        : `CRITICAL: ${payload.storeName} Checkout/Funnel Issue`;

  const description = [
    `**Summary:** ${payload.summary}`,
    payload.failedSteps.length > 0
      ? `**Issues:**\n${payload.failedSteps.map((s) => `- ${s}`).join("\n")}`
      : "",
    payload.videoUrl ? `**Replay:** \`${payload.videoUrl}\`` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "StoreVigil Watchdog",
      embeds: [
        {
          title,
          url: payload.storeUrl,
          description,
          color,
          fields: [
            { name: "Health Score", value: `${payload.score}/100`, inline: true },
            { name: "Device", value: payload.device.toUpperCase(), inline: true },
          ],
          timestamp: new Date().toISOString(),
        },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Discord webhook failed with HTTP ${res.status}`);
  }
  return { sent: true, note: "Delivered to Discord webhook." };
}

async function sendResendEmail(
  toEmail: string,
  payload: AlertPayload
): Promise<AlertDispatchResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error(
      "RESEND_API_KEY environment variable is not configured on the server."
    );
  }
  const from = process.env.ALERT_FROM_EMAIL || "StoreVigil <alerts@storevigil.app>";
  const subject =
    payload.kind === "recovered"
      ? `[StoreVigil] RECOVERED: ${payload.storeName} (${payload.score}/100)`
      : payload.kind === "test"
        ? `[StoreVigil] Test Alert for ${payload.storeName}`
        : `[StoreVigil] CRITICAL: ${payload.storeName} failed check (${payload.score}/100)`;

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#0f172a;color:#f1f5f9;border-radius:12px;">
      <h2 style="margin:0 0 8px;">${subject}</h2>
      <p style="color:#94a3b8;margin:0 0 16px;">${payload.storeUrl} · ${payload.device.toUpperCase()}</p>
      <p style="margin:0 0 12px;">${payload.summary}</p>
      ${
        payload.failedSteps.length > 0
          ? `<ul style="padding-left:18px;color:#fda4af;">${payload.failedSteps
              .map((s) => `<li>${s}</li>`)
              .join("")}</ul>`
          : ""
      }
      ${
        payload.videoUrl
          ? `<p style="font-size:12px;color:#94a3b8;margin-top:16px;">Video Replay: <code>${payload.videoUrl}</code></p>`
          : ""
      }
    </div>
  `;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [toEmail], subject, html }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Resend API error (${res.status}): ${errText.slice(0, 140)}`);
  }
  return { sent: true, note: `Email sent to ${toEmail}.` };
}

export async function dispatchAlertToChannel(
  channel: AlertChannel,
  target: { webhookUrl?: string; email?: string },
  payload: AlertPayload
): Promise<AlertDispatchResult> {
  if (channel === "slack") {
    if (!target.webhookUrl) throw new Error("Slack Webhook URL is required.");
    return sendSlackWebhook(target.webhookUrl, payload);
  }
  if (channel === "discord") {
    if (!target.webhookUrl) throw new Error("Discord Webhook URL is required.");
    return sendDiscordWebhook(target.webhookUrl, payload);
  }
  if (!target.email) throw new Error("Alert email address is required.");
  return sendResendEmail(target.email, payload);
}

/**
 * Evaluates state transitions and cooldown rules before alerting for a monitored store.
 */
export async function maybeDispatchStoreAlert(
  store: MonitoredStore,
  run: CheckRun,
  previousStatus?: CheckStatus
): Promise<AlertDispatchResult> {
  if (!store.alertChannel) {
    return { sent: false, note: "No alert channel configured." };
  }

  const isIncident = run.status === "critical" && run.verifiedFailure;
  const isRecovery = previousStatus === "critical" && run.status === "healthy";

  if (!isIncident && !isRecovery) {
    return { sent: false, note: "No alertable status transition." };
  }

  if (isIncident && store.lastAlertAt && store.lastAlertStatus === "critical") {
    const cooldownMs = (store.alertCooldownMinutes ?? 60) * 60_000;
    const elapsed = Date.now() - new Date(store.lastAlertAt).getTime();
    if (elapsed < cooldownMs) {
      const remainingMin = Math.ceil((cooldownMs - elapsed) / 60_000);
      return {
        sent: false,
        note: `Alert suppressed by cooldown (${remainingMin}m remaining).`,
      };
    }
  }

  const payload: AlertPayload = {
    kind: isRecovery ? "recovered" : "incident",
    storeName: store.name,
    storeUrl: store.url,
    status: run.status,
    score: run.score,
    device: run.device,
    summary: run.summary,
    failedSteps: run.steps
      .filter((s) => s.status === "failed")
      .map((s) => `${s.label}: ${s.details}`),
    videoUrl: run.videoUrl,
  };

  try {
    const result = await dispatchAlertToChannel(
      store.alertChannel,
      { webhookUrl: store.alertWebhookUrl, email: store.alertEmail },
      payload
    );
    if (result.sent) {
      recordStoreAlert(store.id, run.status);
    }
    return result;
  } catch (err) {
    return {
      sent: false,
      note: `Alert failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Dispatches an immediate alert when a real shopper hits a high-severity
 * cart, checkout, or CORS/network error via the 1-line RUM Beacon.
 */
export async function maybeDispatchRumAlert(
  store: MonitoredStore,
  event: RumEvent
): Promise<AlertDispatchResult> {
  if (!store.alertChannel) {
    return { sent: false, note: "No alert channel configured." };
  }

  const isCriticalRum =
    event.kind === "cart_api_error" ||
    event.kind === "checkout_error" ||
    event.kind === "cors_or_network";

  if (!isCriticalRum) {
    return { sent: false, note: "Non-critical RUM event logged without paging." };
  }

  if (store.lastAlertAt && store.lastAlertStatus === "critical") {
    const cooldownMs = (store.alertCooldownMinutes ?? 60) * 60_000;
    const elapsed = Date.now() - new Date(store.lastAlertAt).getTime();
    if (elapsed < cooldownMs) {
      const remainingMin = Math.ceil((cooldownMs - elapsed) / 60_000);
      return {
        sent: false,
        note: `RUM alert suppressed by cooldown (${remainingMin}m remaining).`,
      };
    }
  }

  const payload: AlertPayload = {
    kind: "incident",
    storeName: `${store.name} (Real Shopper Beacon)`,
    storeUrl: event.pageUrl || store.url,
    status: "critical",
    score: store.lastScore ?? 0,
    device: event.device,
    summary: `Live customer encountered ${event.kind.replace(/_/g, " ").toUpperCase()} on ${event.pageUrl}`,
    failedSteps: [
      `${event.kind.toUpperCase()}: ${event.message}`,
      ...(event.endpoint ? [`Endpoint: ${event.endpoint}`] : []),
    ],
  };

  try {
    const result = await dispatchAlertToChannel(
      store.alertChannel,
      { webhookUrl: store.alertWebhookUrl, email: store.alertEmail },
      payload
    );
    if (result.sent) {
      recordStoreAlert(store.id, "critical");
    }
    return result;
  } catch (err) {
    return {
      sent: false,
      note: `RUM alert failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Notifies the founder immediately when someone joins the early-access waitlist.
 * Always writes a structured stdout log (durable in Cloud Run / Docker logs),
 * and sends a Resend email when RESEND_API_KEY + WAITLIST_NOTIFY_EMAIL are configured.
 */
export async function notifyWaitlistSignup(
  entry: WaitlistEntry,
  created: boolean
): Promise<AlertDispatchResult> {
  // Structured log line so container/Cloud Run logs retain every lead even if local disk resets
  console.log(
    "[STOREVIGIL_WAITLIST]",
    JSON.stringify({
      event: created ? "waitlist_created" : "waitlist_updated",
      id: entry.id,
      email: entry.email,
      plan: entry.plan,
      billing: entry.billing ?? "unspecified",
      storeUrl: entry.storeUrl ?? null,
      note: entry.note ?? null,
      createdAt: entry.createdAt,
    })
  );

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const toEmail = process.env.WAITLIST_NOTIFY_EMAIL?.trim();
  if (!apiKey || !toEmail) {
    return {
      sent: false,
      note: "Logged to stdout; set RESEND_API_KEY and WAITLIST_NOTIFY_EMAIL to receive emails.",
    };
  }

  const from =
    process.env.WAITLIST_FROM_EMAIL?.trim() ||
    process.env.ALERT_FROM_EMAIL?.trim() ||
    "StoreVigil <onboarding@resend.dev>";

  const actionLabel = created ? "New Waitlist Lead" : "Updated Waitlist Lead";
  const subject = `[StoreVigil] ${actionLabel} — ${entry.plan.toUpperCase()} (${entry.email})`;

  const safeEmail = escapeHtml(entry.email);
  const safePlan = escapeHtml(entry.plan.toUpperCase());
  const safeBilling = escapeHtml(entry.billing ?? "not specified");
  const safeStore = entry.storeUrl ? escapeHtml(entry.storeUrl) : "Not provided";
  const safeNote = entry.note ? escapeHtml(entry.note) : "No answer provided";
  const safeTimestamp = escapeHtml(entry.updatedAt || entry.createdAt);

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#10131a;color:#e1e2eb;border-radius:12px;border:1px solid #2b3530;">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#4edea3;font-family:monospace;">StoreVigil Early Access</p>
      <h2 style="margin:0 0 16px;font-size:20px;color:#ffffff;">${escapeHtml(actionLabel)}</h2>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr>
          <td style="padding:8px 0;color:#94a3b8;width:120px;">Email</td>
          <td style="padding:8px 0;color:#ffffff;font-weight:600;">${safeEmail}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#94a3b8;">Plan</td>
          <td style="padding:8px 0;color:#4edea3;font-weight:600;">${safePlan} (${safeBilling})</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#94a3b8;">Store URL</td>
          <td style="padding:8px 0;color:#e1e2eb;">${safeStore}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#94a3b8;vertical-align:top;">Discovery Note</td>
          <td style="padding:8px 0;color:#e1e2eb;">${safeNote}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#94a3b8;">Timestamp</td>
          <td style="padding:8px 0;color:#94a3b8;font-family:monospace;font-size:12px;">${safeTimestamp}</td>
        </tr>
      </table>
    </div>
  `;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [toEmail],
        reply_to: entry.email,
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`[STOREVIGIL_WAITLIST_EMAIL_ERR] HTTP ${res.status}: ${errText.slice(0, 200)}`);
      return {
        sent: false,
        note: `Resend HTTP ${res.status}`,
      };
    }

    return { sent: true, note: `Waitlist notification sent to ${toEmail}.` };
  } catch (err) {
    console.error("[STOREVIGIL_WAITLIST_EMAIL_ERR]", err);
    return {
      sent: false,
      note: err instanceof Error ? err.message : "Failed to call Resend API.",
    };
  }
}
