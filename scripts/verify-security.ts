import assert from "node:assert/strict";
import {
  assertSafePublicUrl,
  assertSafeWebhookUrl,
  isBlockedIp,
  requireAdminOrLocal,
} from "../src/lib/security";

async function main() {
  let passed = 0;

  // 1. Blocked IPs (IPv4 + IPv6 + Cloud Run/GCP/AWS metadata)
  const blockedIps = [
    "127.0.0.1",
    "127.255.255.254",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "fe80::1",
    "fd12:3456:789a::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:7f00:1",
  ];
  for (const ip of blockedIps) {
    assert.equal(isBlockedIp(ip), true, `Expected IP ${ip} to be blocked`);
    passed++;
  }

  // 2. Public IPs should be allowed
  const publicIps = ["8.8.8.8", "1.1.1.1", "23.227.38.65", "2606:4700:4700::1111"];
  for (const ip of publicIps) {
    assert.equal(isBlockedIp(ip), false, `Expected public IP ${ip} to be allowed`);
    passed++;
  }

  // 3. Dangerous URLs must be rejected by assertSafePublicUrl
  const dangerousUrls = [
    "http://127.0.0.1",
    "http://localhost:8080",
    "http://169.254.169.254/computeMetadata/v1/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://10.0.0.5/admin",
    "http://192.168.0.1/",
    "http://[::1]/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "https://user:pass@example.com",
    "https://example.com:8443",
    "http://myservice.local",
    "http://db.internal",
  ];
  for (const u of dangerousUrls) {
    let rejected = false;
    try {
      await assertSafePublicUrl(u);
    } catch {
      rejected = true;
    }
    assert.equal(rejected, true, `Expected dangerous URL "${u}" to be rejected`);
    passed++;
  }

  // 4. Legitimate public storefront URL should pass
  const safe = await assertSafePublicUrl("example.com");
  assert.equal(safe, "https://example.com");
  passed++;

  // 5. Webhook validation
  assert.throws(() => assertSafeWebhookUrl("http://169.254.169.254/", "slack"));
  assert.throws(() => assertSafeWebhookUrl("https://evil.example.com/hook", "discord"));
  assert.equal(
    assertSafeWebhookUrl("https://hooks.slack.com/services/T00/B00/XXX", "slack"),
    "https://hooks.slack.com/services/T00/B00/XXX"
  );
  assert.equal(
    assertSafeWebhookUrl("https://discord.com/api/webhooks/123/abc", "discord"),
    "https://discord.com/api/webhooks/123/abc"
  );
  passed += 4;

  // 6. Public Launch Mode Admin Guard
  const prevMode = process.env.PUBLIC_LAUNCH_MODE;
  const prevToken = process.env.ADMIN_TOKEN;
  try {
    process.env.PUBLIC_LAUNCH_MODE = "true";
    process.env.ADMIN_TOKEN = "super-secret-token-123";

    const unauthReq = new Request("http://localhost:8080/api/stores");
    const denied = requireAdminOrLocal(unauthReq);
    assert.ok(denied && denied.status === 403, "Expected 403 without admin token");

    const badReq = new Request("http://localhost:8080/api/stores", {
      headers: { Authorization: "Bearer wrong-token" },
    });
    const deniedBad = requireAdminOrLocal(badReq);
    assert.ok(deniedBad && deniedBad.status === 403, "Expected 403 with wrong token");

    const goodReq = new Request("http://localhost:8080/api/stores", {
      headers: { Authorization: "Bearer super-secret-token-123" },
    });
    assert.equal(requireAdminOrLocal(goodReq), null, "Expected valid Bearer token to pass");

    const cookieReq = new Request("http://localhost:8080/api/stores", {
      headers: { Cookie: "sv_admin=super-secret-token-123" },
    });
    assert.equal(requireAdminOrLocal(cookieReq), null, "Expected valid sv_admin cookie to pass");
    passed += 4;
  } finally {
    if (prevMode === undefined) delete process.env.PUBLIC_LAUNCH_MODE;
    else process.env.PUBLIC_LAUNCH_MODE = prevMode;
    if (prevToken === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = prevToken;
  }

  console.log(`PASS: All ${passed} security checks succeeded.`);
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
