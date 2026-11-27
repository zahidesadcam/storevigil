import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  CheckRun,
  CheckStatus,
  MonitoredStore,
  RumEvent,
  StoreVigilDB,
  WaitlistEntry,
} from "./types";

export function getDataDir(): string {
  return process.env.STOREVIGIL_DATA_DIR
    ? path.resolve(process.env.STOREVIGIL_DATA_DIR)
    : path.join(process.cwd(), "data");
}

function getDbFile(): string {
  return path.join(getDataDir(), "storevigil.json");
}

function ensureDb(): void {
  const dataDir = getDataDir();
  const dbFile = getDbFile();
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(dbFile)) {
    const initial: StoreVigilDB = { stores: [], runs: [], rumEvents: [], waitlist: [] };
    fs.writeFileSync(dbFile, JSON.stringify(initial, null, 2), "utf8");
  }
}

function hydrateStore(raw: MonitoredStore): MonitoredStore {
  return {
    ...raw,
    enabled: raw.enabled ?? true,
    checkIntervalMinutes: raw.checkIntervalMinutes || 30,
    alertCooldownMinutes: raw.alertCooldownMinutes || 60,
  };
}

function hydrateRun(raw: CheckRun): CheckRun {
  return {
    ...raw,
    retryCount: raw.retryCount ?? 0,
    verifiedFailure: raw.verifiedFailure ?? raw.status === "critical",
  };
}

function readDb(): StoreVigilDB {
  ensureDb();
  try {
    const raw = fs.readFileSync(getDbFile(), "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreVigilDB>;
    return {
      stores: Array.isArray(parsed.stores) ? parsed.stores.map(hydrateStore) : [],
      runs: Array.isArray(parsed.runs) ? parsed.runs.map(hydrateRun) : [],
      rumEvents: Array.isArray(parsed.rumEvents) ? parsed.rumEvents : [],
      // Older data files (pre-waitlist) have no `waitlist` key: default to empty.
      waitlist: Array.isArray(parsed.waitlist) ? parsed.waitlist : [],
    };
  } catch {
    return { stores: [], runs: [], rumEvents: [], waitlist: [] };
  }
}

function writeDb(db: StoreVigilDB): void {
  ensureDb();
  const dbFile = getDbFile();
  const tempFile = `${dbFile}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tempFile, dbFile);
}

export function listStores(): MonitoredStore[] {
  return readDb().stores.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getStoreById(id: string): MonitoredStore | undefined {
  return readDb().stores.find((s) => s.id === id);
}

export function createStore(
  input: Omit<MonitoredStore, "id" | "createdAt">
): MonitoredStore {
  const db = readDb();
  const store: MonitoredStore = hydrateStore({
    ...input,
    id: `str_${crypto.randomBytes(6).toString("hex")}`,
    createdAt: new Date().toISOString(),
  });
  db.stores.unshift(store);
  writeDb(db);
  return store;
}

export function updateStore(
  id: string,
  patch: Partial<Omit<MonitoredStore, "id" | "createdAt">>
): MonitoredStore | undefined {
  const db = readDb();
  const idx = db.stores.findIndex((s) => s.id === id);
  if (idx === -1) return undefined;
  db.stores[idx] = hydrateStore({
    ...db.stores[idx],
    ...patch,
  });
  writeDb(db);
  return db.stores[idx];
}

export function recordStoreAlert(
  id: string,
  status: CheckStatus
): MonitoredStore | undefined {
  return updateStore(id, {
    lastAlertAt: new Date().toISOString(),
    lastAlertStatus: status,
  });
}

export function deleteStore(id: string): boolean {
  const db = readDb();
  const prevLen = db.stores.length;
  db.stores = db.stores.filter((s) => s.id !== id);
  if (db.stores.length === prevLen) return false;
  writeDb(db);
  return true;
}

export function listRuns(storeId?: string, limit = 50): CheckRun[] {
  const runs = readDb().runs;
  const filtered = storeId ? runs.filter((r) => r.storeId === storeId) : runs;
  return filtered
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, limit);
}

export function getRunById(id: string): CheckRun | undefined {
  return readDb().runs.find((r) => r.id === id);
}

export function saveRun(run: CheckRun): CheckRun {
  const db = readDb();
  const existingIdx = db.runs.findIndex((r) => r.id === run.id);
  if (existingIdx !== -1) {
    db.runs[existingIdx] = hydrateRun(run);
  } else {
    db.runs.unshift(hydrateRun(run));
  }
  if (db.runs.length > 250) {
    db.runs = db.runs.slice(0, 250);
  }
  if (run.storeId) {
    const idx = db.stores.findIndex((s) => s.id === run.storeId);
    if (idx !== -1) {
      db.stores[idx] = {
        ...db.stores[idx],
        platform: run.platform,
        lastRunId: run.id,
        lastStatus: run.status,
        lastScore: run.score,
        lastCheckedAt: run.finishedAt,
      };
    }
  }
  writeDb(db);
  return run;
}

export function listRumEvents(storeId?: string, limit = 60): RumEvent[] {
  const events = readDb().rumEvents;
  const filtered = storeId ? events.filter((e) => e.storeId === storeId) : events;
  return filtered
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .slice(0, limit);
}

export function saveRumEvent(
  input: Omit<RumEvent, "id" | "receivedAt">
): RumEvent {
  const db = readDb();
  const store = db.stores.find((s) => s.id === input.storeId);
  const event: RumEvent = {
    ...input,
    storeName: input.storeName || store?.name || input.storeId,
    id: `rum_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    receivedAt: new Date().toISOString(),
  };
  db.rumEvents.unshift(event);
  if (db.rumEvents.length > 500) {
    db.rumEvents = db.rumEvents.slice(0, 500);
  }
  writeDb(db);
  return event;
}

export function listWaitlist(): WaitlistEntry[] {
  return readDb().waitlist.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Saves an early-access request. The same email + plan only ever produces one row:
 * a repeat submission updates the existing entry instead of creating a duplicate.
 */
export function saveWaitlistEntry(
  input: Omit<WaitlistEntry, "id" | "createdAt" | "updatedAt">
): { entry: WaitlistEntry; created: boolean } {
  const db = readDb();
  const email = input.email.toLowerCase();
  const existingIdx = db.waitlist.findIndex(
    (w) => w.email.toLowerCase() === email && w.plan === input.plan
  );
  const now = new Date().toISOString();

  if (existingIdx !== -1) {
    const prev = db.waitlist[existingIdx];
    const updated: WaitlistEntry = {
      ...prev,
      storeUrl: input.storeUrl || prev.storeUrl,
      billing: input.billing ?? prev.billing,
      note: input.note || prev.note,
      updatedAt: now,
    };
    db.waitlist[existingIdx] = updated;
    writeDb(db);
    return { entry: updated, created: false };
  }

  const entry: WaitlistEntry = {
    ...input,
    email,
    id: `wl_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    createdAt: now,
  };
  db.waitlist.unshift(entry);
  if (db.waitlist.length > 5000) {
    db.waitlist = db.waitlist.slice(0, 5000);
  }
  writeDb(db);
  return { entry, created: true };
}
