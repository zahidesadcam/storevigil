export type DeviceProfile = "mobile" | "desktop";

export type CheckStatus = "healthy" | "warning" | "critical";

export type StepOutcome = "passed" | "warning" | "failed" | "skipped";

export type StorePlatform = "shopify" | "woocommerce" | "custom";

export type AlertChannel = "slack" | "discord" | "email";

export type RumEventKind =
  | "js_error"
  | "promise_rejection"
  | "cart_api_error"
  | "checkout_error"
  | "cors_or_network";

export interface MonitoredStore {
  id: string;
  name: string;
  url: string;
  productUrl?: string;
  couponCode?: string;
  device: DeviceProfile;
  platform: StorePlatform;
  enabled: boolean;
  checkIntervalMinutes: number;
  alertChannel?: AlertChannel;
  alertWebhookUrl?: string;
  alertEmail?: string;
  alertCooldownMinutes?: number;
  createdAt: string;
  lastRunId?: string;
  lastStatus?: CheckStatus;
  lastScore?: number;
  lastCheckedAt?: string;
  lastAlertAt?: string;
  lastAlertStatus?: CheckStatus;
}

export interface StepResult {
  key:
    | "storefront_load"
    | "product_discovery"
    | "variant_selection"
    | "add_to_cart"
    | "checkout_reach"
    | "coupon_test"
    | "pixels_and_health";
  label: string;
  status: StepOutcome;
  durationMs: number;
  details: string;
  screenshotUrl?: string;
}

export interface PixelReport {
  metaPixel: {
    detected: boolean;
    events: string[];
  };
  googleAnalytics: {
    detected: boolean;
    events: string[];
  };
  tiktokPixel: {
    detected: boolean;
  };
  klaviyo: {
    detected: boolean;
  };
}

export interface NetworkFailure {
  url: string;
  status: number;
  resourceType: string;
  isFirstParty: boolean;
}

export interface CheckRun {
  id: string;
  storeId?: string;
  storeName: string;
  storeUrl: string;
  testedProductUrl?: string;
  device: DeviceProfile;
  platform: StorePlatform;
  status: CheckStatus;
  score: number;
  totalDurationMs: number;
  startedAt: string;
  finishedAt: string;
  retryCount: number;
  verifiedFailure: boolean;
  alertSent?: boolean;
  alertDeliveryNote?: string;
  steps: StepResult[];
  pixels: PixelReport;
  consoleErrors: string[];
  pageErrors: string[];
  networkFailures: NetworkFailure[];
  brokenImageCount: number;
  /** Outbound analytics/pixel requests intercepted locally (never reached Meta/GA4/etc). */
  analyticsDispatchBlocked?: number;
  videoUrl?: string;
  summary: string;
  outreachNote: string;
}

export interface RumEvent {
  id: string;
  storeId: string;
  storeName?: string;
  kind: RumEventKind;
  message: string;
  pageUrl: string;
  endpoint?: string;
  httpStatus?: number;
  userAgent: string;
  device: DeviceProfile;
  receivedAt: string;
}

export type WaitlistPlan = "starter" | "growth" | "agency";

export interface WaitlistEntry {
  id: string;
  email: string;
  storeUrl?: string;
  plan: WaitlistPlan;
  billing?: "monthly" | "annual";
  /** Optional free-text: how they find out today when checkout breaks. */
  note?: string;
  source?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface StoreVigilDB {
  stores: MonitoredStore[];
  runs: CheckRun[];
  rumEvents: RumEvent[];
  waitlist: WaitlistEntry[];
}
