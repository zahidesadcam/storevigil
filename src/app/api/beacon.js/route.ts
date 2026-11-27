export async function GET(request: Request) {
  const url = new URL(request.url);
  const storeId = (url.searchParams.get("store") || "demo").replace(/[^a-zA-Z0-9_-]/g, "");
  const ingestOrigin = url.origin;

  const script = `(function(){
  if (window.__storeVigilLoaded) return;
  window.__storeVigilLoaded = true;
  var STORE_ID = ${JSON.stringify(storeId)};
  var ENDPOINT = ${JSON.stringify(`${ingestOrigin}/api/ingest`)};
  var seen = Object.create(null);

  // ---- Noise filters: real-user telemetry is noisy by nature. Drop what is not the store's fault. ----
  var leaving = false;
  function markLeaving() { leaving = true; }
  window.addEventListener("pagehide", markLeaving);
  window.addEventListener("beforeunload", markLeaving);

  var EXT_FILE_RE = /^(chrome|moz|safari|safari-web|ms-browser)-extension:|^webkit-masked-url:/i;
  var NOISE_MSG_RE = /^Script error\\.?$|ResizeObserver loop|Extension context invalidated|Non-Error promise rejection captured/i;

  function fromExtension(file, stack) {
    if (file && EXT_FILE_RE.test(String(file))) return true;
    if (stack && String(stack).indexOf("-extension://") !== -1) return true;
    return false;
  }
  function isNoise(message, file, stack) {
    // "Script error." = opaque cross-origin error with no usable info: not actionable.
    if (NOISE_MSG_RE.test(String(message || ""))) return true;
    return fromExtension(file, stack);
  }
  function isBenignNetworkFailure(err) {
    // Aborted fetches, navigation-cancelled requests and offline shoppers are not store bugs.
    if (leaving) return true;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
    if (err && err.name === "AbortError") return true;
    return false;
  }

  function send(payload) {
    try {
      var sig = payload.kind + "|" + (payload.message || "").slice(0, 80) + "|" + (payload.endpoint || "");
      if (seen[sig]) return;
      seen[sig] = true;
      var body = JSON.stringify({
        storeId: STORE_ID,
        kind: payload.kind,
        message: String(payload.message || "Unknown error").slice(0, 320),
        pageUrl: location.href.slice(0, 300),
        endpoint: payload.endpoint ? String(payload.endpoint).slice(0, 220) : undefined,
        httpStatus: payload.httpStatus || undefined
      });
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: "application/json" });
        navigator.sendBeacon(ENDPOINT, blob);
      } else {
        fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true }).catch(function(){});
      }
    } catch (_) {}
  }

  window.addEventListener("error", function(ev) {
    if (!ev || !ev.message) return;
    if (isNoise(ev.message, ev.filename, ev.error && ev.error.stack)) return;
    send({ kind: "js_error", message: ev.message + (ev.filename ? " (" + ev.filename.split("/").pop() + ":" + ev.lineno + ")" : "") });
  });

  window.addEventListener("unhandledrejection", function(ev) {
    var r = ev && ev.reason;
    var msg = r && r.message ? r.message : String(r || "Unhandled promise rejection");
    if (r && r.name === "AbortError") return;
    if (isNoise(msg, "", r && r.stack)) return;
    send({ kind: "promise_rejection", message: msg });
  });

  var origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function(input, init) {
      var reqUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
      var isCartOrCheckout = /\\/cart\\/(add|update|change)|\\/checkout|\\/api\\//i.test(reqUrl);
      if (!isCartOrCheckout || reqUrl.indexOf(ENDPOINT) === 0) {
        return origFetch.apply(this, arguments);
      }
      return origFetch.apply(this, arguments).then(function(res) {
        // 422 on /cart/add is Shopify's normal "sold out / max quantity in cart" answer, not a bug.
        if (res && res.status >= 400 && !(res.status === 422 && /\\/cart\\/(add|update|change)/i.test(reqUrl))) {
          send({
            kind: /checkout/i.test(reqUrl) ? "checkout_error" : "cart_api_error",
            message: "HTTP " + res.status + " on " + reqUrl.slice(0, 140),
            endpoint: reqUrl,
            httpStatus: res.status
          });
        }
        return res;
      }, function(err) {
        if (!isBenignNetworkFailure(err)) send({
          kind: "cors_or_network",
          message: "Network/CORS failure on " + reqUrl.slice(0, 140) + ": " + (err && err.message ? err.message : String(err)),
          endpoint: reqUrl
        });
        throw err;
      });
    };
  }
})();`;

  return new Response(script, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
