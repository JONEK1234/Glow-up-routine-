import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";

interface HabitOp {
  val: boolean;
  ts: number;
}

interface MedOp {
  val: boolean | string;
  ts: number;
}

interface EarlyUnlockOp {
  val: string | null;
  ts: number;
}

interface PendingSyncOpsPayload {
  dirtySections?: Record<string, number>;
  habitOps?: Record<string, Record<string, HabitOp>>;
  habitDayResets?: Record<string, number>;
  medOps?: Record<string, Record<string, MedOp>>;
  medDayResets?: Record<string, number>;
  earlyUnlockOps?: Record<string, EarlyUnlockOp>;
  deletedChecklistIds?: Record<string, number>;
  deletedActivityIds?: Record<string, number>;
  deletedNoteIds?: Record<string, number>;
}

interface StoredStateEnvelope {
  version: number;
  updatedAtMs: number;
  deviceId: string;
  data: Record<string, any>;
}

interface StoredPostureEnvelope {
  version: number;
  updatedAtMs: number;
  deviceId: string;
  posture: Record<string, any>;
}

interface StoredShavingEnvelope {
  version: number;
  updatedAtMs: number;
  sessions: Record<string, any>;
  deletedIds: Record<string, number>;
}

function sanitizeSafeId(raw: unknown, prefix = "id"): string {
  const s = typeof raw === "string" ? raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120) : "";
  return s || `${prefix}_${Date.now()}`;
}

function isIsoDate(val: unknown): val is string {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function hasAnyPendingOps(ops?: PendingSyncOpsPayload | null): boolean {
  if (!ops || typeof ops !== "object") return false;
  if (ops.dirtySections && Object.keys(ops.dirtySections).length > 0) return true;
  if (ops.habitOps && Object.keys(ops.habitOps).length > 0) return true;
  if (ops.habitDayResets && Object.keys(ops.habitDayResets).length > 0) return true;
  if (ops.medOps && Object.keys(ops.medOps).length > 0) return true;
  if (ops.medDayResets && Object.keys(ops.medDayResets).length > 0) return true;
  if (ops.earlyUnlockOps && Object.keys(ops.earlyUnlockOps).length > 0) return true;
  if (ops.deletedChecklistIds && Object.keys(ops.deletedChecklistIds).length > 0) return true;
  if (ops.deletedActivityIds && Object.keys(ops.deletedActivityIds).length > 0) return true;
  if (ops.deletedNoteIds && Object.keys(ops.deletedNoteIds).length > 0) return true;
  return false;
}

function sanitizeIncomingAppState(raw: Record<string, any>): Record<string, any> {
  const waterRaw = raw.waterLog && typeof raw.waterLog === "object" ? raw.waterLog : {};
  const waterLog = {
    currentLiters:
      typeof waterRaw.currentLiters === "number" && !Number.isNaN(waterRaw.currentLiters)
        ? Math.min(20, Math.max(0, waterRaw.currentLiters))
        : 0,
    targetLiters:
      typeof waterRaw.targetLiters === "number" && !Number.isNaN(waterRaw.targetLiters)
        ? Math.min(20, Math.max(0.5, waterRaw.targetLiters))
        : 2.5,
    history: Array.isArray(waterRaw.history)
      ? waterRaw.history.filter((h: any) => h && typeof h === "object").slice(0, 50)
      : []
  };

  const checklistItems = Array.isArray(raw.checklistItems)
    ? raw.checklistItems.filter((c: any) => c && typeof c === "object" && c.id).slice(0, 120)
    : [];

  const habitHistory: Record<string, Record<string, boolean>> = {};
  if (raw.habitHistory && typeof raw.habitHistory === "object") {
    for (const [dateKey, dayMap] of Object.entries(raw.habitHistory)) {
      if (isIsoDate(dateKey) && dayMap && typeof dayMap === "object") {
        const cleanDay: Record<string, boolean> = {};
        for (const [hid, val] of Object.entries(dayMap as Record<string, unknown>)) {
          cleanDay[String(hid).slice(0, 100)] = Boolean(val);
        }
        habitHistory[dateKey] = cleanDay;
      }
    }
  }

  const medsHistory: Record<string, Record<string, boolean | string>> = {};
  if (raw.medsHistory && typeof raw.medsHistory === "object") {
    for (const [dateKey, dayMap] of Object.entries(raw.medsHistory)) {
      if (isIsoDate(dateKey) && dayMap && typeof dayMap === "object") {
        const cleanDay: Record<string, boolean | string> = {};
        for (const [mk, val] of Object.entries(dayMap as Record<string, unknown>)) {
          if (typeof val === "boolean" || typeof val === "string") {
            cleanDay[String(mk).slice(0, 100)] =
              typeof val === "string" ? val.slice(0, 300) : val;
          }
        }
        medsHistory[dateKey] = cleanDay;
      }
    }
  }

  const rpRaw = raw.routinePlanner && typeof raw.routinePlanner === "object" ? raw.routinePlanner : {};
  const activities = Array.isArray(rpRaw.activities)
    ? rpRaw.activities.filter((a: any) => a && typeof a === "object" && a.id).slice(0, 100)
    : [];
  const earlyUnlocks: Record<string, string> = {};
  if (rpRaw.earlyUnlocks && typeof rpRaw.earlyUnlocks === "object") {
    for (const [k, v] of Object.entries(rpRaw.earlyUnlocks)) {
      if (isIsoDate(k) && typeof v === "string") {
        earlyUnlocks[k] = v.slice(0, 64);
      }
    }
  }

  const streakNum = typeof raw.streak === "number" ? raw.streak : parseInt(String(raw.streak ?? "1"), 10);
  const streak = Number.isNaN(streakNum) ? 1 : Math.min(36500, Math.max(0, streakNum));

  return {
    schemaVersion: 1,
    deviceId: sanitizeSafeId(raw.deviceId, "dev"),
    updatedAtMs: typeof raw.updatedAtMs === "number" ? raw.updatedAtMs : Date.now(),
    waterLog,
    checklistItems,
    habitHistory,
    medsHistory,
    checklistRoutineStart: isIsoDate(raw.checklistRoutineStart)
      ? raw.checklistRoutineStart
      : "2026-01-01",
    ryabStartDate: isIsoDate(raw.ryabStartDate) ? raw.ryabStartDate : "",
    ordineStartDate: isIsoDate(raw.ordineStartDate) ? raw.ordineStartDate : "",
    streak,
    userNotes: Array.isArray(raw.userNotes)
      ? raw.userNotes.filter((n: any) => n && typeof n === "object").slice(0, 500)
      : [],
    mediaLinks: Array.isArray(raw.mediaLinks)
      ? raw.mediaLinks.filter((m: any) => m && typeof m === "object").slice(0, 200)
      : [],
    storeProducts: Array.isArray(raw.storeProducts)
      ? raw.storeProducts.filter((s: any) => s && typeof s === "object").slice(0, 100)
      : [],
    progressPhotos: Array.isArray(raw.progressPhotos)
      ? raw.progressPhotos.filter((p: any) => p && typeof p === "object").slice(0, 100)
      : [],
    routinePlanner: {
      activities,
      earlyUnlocks,
      autoTimerEnabled:
        typeof rpRaw.autoTimerEnabled === "boolean" ? rpRaw.autoTimerEnabled : true,
      activeTimer:
        rpRaw.activeTimer && typeof rpRaw.activeTimer === "object" ? rpRaw.activeTimer : null
    }
  };
}

function mergeServerStateWithClientOps(
  baseServerData: Record<string, any>,
  incomingClientData: Record<string, any>,
  ops?: PendingSyncOpsPayload | null
): Record<string, any> {
  if (!ops || !hasAnyPendingOps(ops)) {
    return incomingClientData;
  }

  const dirty = ops.dirtySections || {};
  const merged = JSON.parse(JSON.stringify(baseServerData)) as Record<string, any>;

  // 1. Habit History
  const nextHabitHistory: Record<string, Record<string, boolean>> =
    merged.habitHistory && typeof merged.habitHistory === "object" ? merged.habitHistory : {};
  if (dirty.HABIT_HISTORY && incomingClientData.habitHistory) {
    for (const [dateIso, dayMap] of Object.entries(incomingClientData.habitHistory)) {
      if (!nextHabitHistory[dateIso] && dayMap && typeof dayMap === "object") {
        nextHabitHistory[dateIso] = { ...(dayMap as Record<string, boolean>) };
      }
    }
  }
  if (ops.habitDayResets) {
    for (const dateIso of Object.keys(ops.habitDayResets)) {
      delete nextHabitHistory[dateIso];
    }
  }
  if (ops.habitOps) {
    for (const [dateIso, dayOps] of Object.entries(ops.habitOps)) {
      if (!isIsoDate(dateIso) || !dayOps || typeof dayOps !== "object") continue;
      const targetDay = { ...(nextHabitHistory[dateIso] || {}) };
      for (const [habitId, op] of Object.entries(dayOps)) {
        targetDay[habitId] = Boolean(op?.val);
      }
      nextHabitHistory[dateIso] = targetDay;
    }
  }
  merged.habitHistory = nextHabitHistory;

  // 2. Meds History
  const nextMedsHistory: Record<string, Record<string, boolean | string>> =
    merged.medsHistory && typeof merged.medsHistory === "object" ? merged.medsHistory : {};
  if (dirty.MEDS_HISTORY && incomingClientData.medsHistory) {
    for (const [dateIso, dayMap] of Object.entries(incomingClientData.medsHistory)) {
      if (!nextMedsHistory[dateIso] && dayMap && typeof dayMap === "object") {
        nextMedsHistory[dateIso] = { ...(dayMap as Record<string, boolean | string>) };
      }
    }
  }
  if (ops.medDayResets) {
    for (const dateIso of Object.keys(ops.medDayResets)) {
      delete nextMedsHistory[dateIso];
    }
  }
  if (ops.medOps) {
    for (const [dateIso, dayOps] of Object.entries(ops.medOps)) {
      if (!isIsoDate(dateIso) || !dayOps || typeof dayOps !== "object") continue;
      const targetDay = { ...(nextMedsHistory[dateIso] || {}) };
      for (const [medKey, op] of Object.entries(dayOps)) {
        if (op && (typeof op.val === "boolean" || typeof op.val === "string")) {
          targetDay[medKey] = op.val;
        }
      }
      nextMedsHistory[dateIso] = targetDay;
    }
  }
  merged.medsHistory = nextMedsHistory;

  // 3. Checklist Items
  const deletedChecklist = ops.deletedChecklistIds || {};
  const checklistMap = new Map<string, any>();
  const baseList = Array.isArray(merged.checklistItems) ? merged.checklistItems : [];
  for (const item of baseList) {
    if (item && item.id && !deletedChecklist[item.id]) {
      checklistMap.set(item.id, item);
    }
  }
  if (dirty.CHECKLIST && Array.isArray(incomingClientData.checklistItems)) {
    for (const item of incomingClientData.checklistItems) {
      if (item && item.id && !deletedChecklist[item.id] && !checklistMap.has(item.id)) {
        checklistMap.set(item.id, item);
      }
    }
  }
  merged.checklistItems = Array.from(checklistMap.values()).slice(0, 120);

  // 4. Routine Planner (earlyUnlocks + activities + timer)
  const baseRp =
    merged.routinePlanner && typeof merged.routinePlanner === "object"
      ? merged.routinePlanner
      : { activities: [], earlyUnlocks: {}, autoTimerEnabled: true, activeTimer: null };
  const clientRp =
    incomingClientData.routinePlanner && typeof incomingClientData.routinePlanner === "object"
      ? incomingClientData.routinePlanner
      : { activities: [], earlyUnlocks: {}, autoTimerEnabled: true, activeTimer: null };

  const mergedEarlyUnlocks: Record<string, string> = {
    ...(baseRp.earlyUnlocks && typeof baseRp.earlyUnlocks === "object" ? baseRp.earlyUnlocks : {})
  };
  if (ops.earlyUnlockOps) {
    for (const [dateIso, op] of Object.entries(ops.earlyUnlockOps)) {
      if (!isIsoDate(dateIso)) continue;
      if (!op || op.val === null) {
        delete mergedEarlyUnlocks[dateIso];
      } else {
        mergedEarlyUnlocks[dateIso] = String(op.val).slice(0, 64);
      }
    }
  }

  const deletedActs = ops.deletedActivityIds || {};
  const actMap = new Map<string, any>();
  for (const act of Array.isArray(baseRp.activities) ? baseRp.activities : []) {
    if (act && act.id && !deletedActs[act.id]) {
      actMap.set(act.id, act);
    }
  }
  if (dirty.ROUTINE_PLANNER && Array.isArray(clientRp.activities)) {
    for (const act of clientRp.activities) {
      if (act && act.id && !deletedActs[act.id]) {
        const existingAct = actMap.get(act.id);
        if (!existingAct) {
          actMap.set(act.id, act);
        } else {
          const combinedDates = Array.from(
            new Set([...(existingAct.completedDates || []), ...(act.completedDates || [])])
          )
            .sort()
            .slice(-60);
          actMap.set(act.id, { ...act, completedDates: combinedDates });
        }
      }
    }
  }
  merged.routinePlanner = {
    activities: Array.from(actMap.values()).slice(0, 100),
    earlyUnlocks: mergedEarlyUnlocks,
    autoTimerEnabled: dirty.ROUTINE_PLANNER
      ? clientRp.autoTimerEnabled ?? baseRp.autoTimerEnabled ?? true
      : baseRp.autoTimerEnabled ?? true,
    activeTimer: dirty.ROUTINE_PLANNER ? clientRp.activeTimer ?? null : baseRp.activeTimer ?? null
  };

  // 5. User Notes
  const deletedNotes = ops.deletedNoteIds || {};
  const noteMap = new Map<string, any>();
  if (dirty.USER_NOTES && Array.isArray(incomingClientData.userNotes)) {
    for (const n of incomingClientData.userNotes) {
      if (n && n.id && !deletedNotes[n.id]) noteMap.set(n.id, n);
    }
  }
  for (const n of Array.isArray(merged.userNotes) ? merged.userNotes : []) {
    if (n && n.id && !deletedNotes[n.id] && !noteMap.has(n.id)) {
      noteMap.set(n.id, n);
    }
  }
  merged.userNotes = Array.from(noteMap.values()).slice(0, 500);

  // 6. Scalar & list sections (only overwrite if dirtied by this client)
  if (dirty.WATER && incomingClientData.waterLog) {
    merged.waterLog = incomingClientData.waterLog;
  }
  if (dirty.CHECKLIST_ROUTINE_START && incomingClientData.checklistRoutineStart) {
    merged.checklistRoutineStart = incomingClientData.checklistRoutineStart;
  }
  if (dirty.RYAB_START_DATE && incomingClientData.ryabStartDate) {
    merged.ryabStartDate = incomingClientData.ryabStartDate;
  }
  if (dirty.ORDINE_START_DATE) {
    merged.ordineStartDate = incomingClientData.ordineStartDate || "";
  }
  if (dirty.STREAK && typeof incomingClientData.streak === "number") {
    merged.streak = incomingClientData.streak;
  }
  if (dirty.MEDIA_LINKS && Array.isArray(incomingClientData.mediaLinks)) {
    merged.mediaLinks = incomingClientData.mediaLinks;
  }
  if (dirty.STORE_PRODUCTS && Array.isArray(incomingClientData.storeProducts)) {
    merged.storeProducts = incomingClientData.storeProducts;
  }
  if (dirty.PROGRESS_PHOTOS && Array.isArray(incomingClientData.progressPhotos)) {
    merged.progressPhotos = incomingClientData.progressPhotos;
  }

  return merged;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Support large JSON payloads (including compressed shaving/posture photos)
  app.use(express.json({ limit: "35mb" }));
  app.use(express.urlencoded({ extended: true, limit: "35mb" }));

  // Ensure uploads & sync directories exist
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const syncDataDir = path.join(process.cwd(), ".glowup-data");
  if (!fs.existsSync(syncDataDir)) {
    fs.mkdirSync(syncDataDir, { recursive: true });
  }

  const appStateFile = path.join(syncDataDir, "app-state.json");
  const postureFile = path.join(syncDataDir, "posture.json");
  const shavingFile = path.join(syncDataDir, "shaving.json");

  // Serialize disk writes safely
  let writeChain: Promise<void> = Promise.resolve();
  const enqueueDiskOp = <T>(fn: () => T): Promise<T> => {
    const next = writeChain.then(fn, fn);
    writeChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  };

  // Real-time SSE clients for automatic multi-phone refresh
  const sseClients = new Set<express.Response>();
  const broadcastSyncEvent = (payload: {
    kind: "state" | "posture" | "shaving";
    version: number;
    deviceId?: string;
    updatedAtMs: number;
  }) => {
    const line = `event: sync\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(line);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  // API Routes
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  app.get("/api/sync/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 20000);

    req.on("close", () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get("/api/sync/state", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const envelope = readJsonSafe<StoredStateEnvelope>(appStateFile);
    if (!envelope || !envelope.data) {
      return res.json({ exists: false, version: 0, state: null });
    }
    return res.json({
      exists: true,
      version: envelope.version,
      updatedAtMs: envelope.updatedAtMs,
      deviceId: envelope.deviceId,
      state: envelope.data
    });
  });

  app.post("/api/sync/state", async (req, res) => {
    try {
      const body = req.body as {
        state?: Record<string, any>;
        ops?: PendingSyncOpsPayload;
        deviceId?: string;
      };
      if (!body || !body.state || typeof body.state !== "object") {
        return res.status(400).json({ error: "Invalid sync state payload" });
      }

      const incomingClean = sanitizeIncomingAppState(body.state);
      const deviceId = sanitizeSafeId(body.deviceId || incomingClean.deviceId, "dev");

      const saved = await enqueueDiskOp(() => {
        const existingEnv = readJsonSafe<StoredStateEnvelope>(appStateFile);
        const nowMs = Date.now();
        let nextData: Record<string, any>;
        if (existingEnv && existingEnv.data) {
          nextData = mergeServerStateWithClientOps(existingEnv.data, incomingClean, body.ops);
        } else {
          nextData = incomingClean;
        }
        nextData.deviceId = deviceId;
        nextData.updatedAtMs = nowMs;

        const nextEnv: StoredStateEnvelope = {
          version: (existingEnv?.version || 0) + 1,
          updatedAtMs: nowMs,
          deviceId,
          data: nextData
        };
        writeJsonAtomic(appStateFile, nextEnv);
        return nextEnv;
      });

      broadcastSyncEvent({
        kind: "state",
        version: saved.version,
        deviceId: saved.deviceId,
        updatedAtMs: saved.updatedAtMs
      });

      return res.json({
        ok: true,
        version: saved.version,
        updatedAtMs: saved.updatedAtMs,
        deviceId: saved.deviceId,
        state: saved.data
      });
    } catch (err: any) {
      console.error("[Sync API] POST /api/sync/state error:", err);
      return res.status(500).json({ error: err?.message || "Sync state save error" });
    }
  });

  app.get("/api/sync/posture", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const env = readJsonSafe<StoredPostureEnvelope>(postureFile);
    if (!env || !env.posture) {
      return res.json({ exists: false, version: 0, posture: null });
    }
    return res.json({
      exists: true,
      version: env.version,
      updatedAtMs: env.updatedAtMs,
      deviceId: env.deviceId,
      posture: env.posture
    });
  });

  app.post("/api/sync/posture", async (req, res) => {
    try {
      const body = req.body as { posture?: Record<string, any>; deviceId?: string };
      if (!body || !body.posture || typeof body.posture !== "object") {
        return res.status(400).json({ error: "Invalid posture payload" });
      }
      const p = body.posture;
      const cleanPosture = {
        normalPhotoUrl: typeof p.normalPhotoUrl === "string" ? p.normalPhotoUrl : "",
        normalPhotoUrl2: typeof p.normalPhotoUrl2 === "string" ? p.normalPhotoUrl2 : "",
        goodPhotoUrl: typeof p.goodPhotoUrl === "string" ? p.goodPhotoUrl : "",
        goodPhotoUrl2: typeof p.goodPhotoUrl2 === "string" ? p.goodPhotoUrl2 : "",
        notes: typeof p.notes === "string" ? p.notes.slice(0, 5000) : "",
        updatedAt: typeof p.updatedAt === "string" ? p.updatedAt.slice(0, 64) : ""
      };
      const deviceId = sanitizeSafeId(body.deviceId, "dev");

      const saved = await enqueueDiskOp(() => {
        const prev = readJsonSafe<StoredPostureEnvelope>(postureFile);
        const nowMs = Date.now();
        const nextEnv: StoredPostureEnvelope = {
          version: (prev?.version || 0) + 1,
          updatedAtMs: nowMs,
          deviceId,
          posture: cleanPosture
        };
        writeJsonAtomic(postureFile, nextEnv);
        return nextEnv;
      });

      broadcastSyncEvent({
        kind: "posture",
        version: saved.version,
        deviceId: saved.deviceId,
        updatedAtMs: saved.updatedAtMs
      });

      return res.json({
        ok: true,
        version: saved.version,
        posture: saved.posture
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Posture save error" });
    }
  });

  app.get("/api/sync/shaving", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const env = readJsonSafe<StoredShavingEnvelope>(shavingFile);
    if (!env) {
      return res.json({ exists: false, version: 0, sessions: [], deletedIds: [] });
    }
    return res.json({
      exists: true,
      version: env.version,
      updatedAtMs: env.updatedAtMs,
      sessions: Object.values(env.sessions || {}),
      deletedIds: Object.keys(env.deletedIds || {})
    });
  });

  app.post("/api/sync/shaving/upsert", async (req, res) => {
    try {
      const body = req.body as { session?: Record<string, any>; deviceId?: string };
      if (!body || !body.session || typeof body.session !== "object" || !body.session.id) {
        return res.status(400).json({ error: "Invalid shaving session payload" });
      }
      const safeId = sanitizeSafeId(body.session.id, "shave");
      const deviceId = sanitizeSafeId(body.deviceId, "dev");

      const saved = await enqueueDiskOp(() => {
        const prev = readJsonSafe<StoredShavingEnvelope>(shavingFile) || {
          version: 0,
          updatedAtMs: 0,
          sessions: {},
          deletedIds: {}
        };
        const nowMs = Date.now();
        const nextSessions = { ...(prev.sessions || {}), [safeId]: { ...body.session, id: safeId } };
        const nextDeleted = { ...(prev.deletedIds || {}) };
        delete nextDeleted[safeId];

        const nextEnv: StoredShavingEnvelope = {
          version: (prev.version || 0) + 1,
          updatedAtMs: nowMs,
          sessions: nextSessions,
          deletedIds: nextDeleted
        };
        writeJsonAtomic(shavingFile, nextEnv);
        return nextEnv;
      });

      broadcastSyncEvent({
        kind: "shaving",
        version: saved.version,
        deviceId,
        updatedAtMs: saved.updatedAtMs
      });

      return res.json({ ok: true, version: saved.version });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Shaving upsert error" });
    }
  });

  app.post("/api/sync/shaving/delete", async (req, res) => {
    try {
      const body = req.body as { sessionId?: string; deviceId?: string };
      if (!body || !body.sessionId) {
        return res.status(400).json({ error: "Missing sessionId" });
      }
      const safeId = sanitizeSafeId(body.sessionId, "shave");
      const deviceId = sanitizeSafeId(body.deviceId, "dev");

      const saved = await enqueueDiskOp(() => {
        const prev = readJsonSafe<StoredShavingEnvelope>(shavingFile) || {
          version: 0,
          updatedAtMs: 0,
          sessions: {},
          deletedIds: {}
        };
        const nowMs = Date.now();
        const nextSessions = { ...(prev.sessions || {}) };
        delete nextSessions[safeId];
        const nextDeleted = { ...(prev.deletedIds || {}), [safeId]: nowMs };

        const nextEnv: StoredShavingEnvelope = {
          version: (prev.version || 0) + 1,
          updatedAtMs: nowMs,
          sessions: nextSessions,
          deletedIds: nextDeleted
        };
        writeJsonAtomic(shavingFile, nextEnv);
        return nextEnv;
      });

      broadcastSyncEvent({
        kind: "shaving",
        version: saved.version,
        deviceId,
        updatedAtMs: saved.updatedAtMs
      });

      return res.json({ ok: true, version: saved.version });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Shaving delete error" });
    }
  });

  // Local Express Upload Backup Endpoint
  app.post("/api/upload", (req, res) => {
    try {
      const { image } = req.body;
      if (!image) {
        return res.status(400).json({ error: "No image data provided" });
      }

      // Extract base64
      const matches = image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      let buffer: Buffer;
      let extension = "png";

      if (matches && matches.length === 3) {
        const mime = matches[1];
        if (mime.includes("jpeg") || mime.includes("jpg")) extension = "jpg";
        else if (mime.includes("webp")) extension = "webp";
        else if (mime.includes("gif")) extension = "gif";
        buffer = Buffer.from(matches[2], "base64");
      } else {
        buffer = Buffer.from(image, "base64");
      }

      const filename = `img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${extension}`;
      const filePath = path.join(uploadsDir, filename);

      fs.writeFileSync(filePath, buffer);

      const fileUrl = `/uploads/${filename}`;
      console.log(`[Express Upload Server] File saved successfully: ${fileUrl}`);

      return res.json({
        success: true,
        url: fileUrl,
        filename,
        provider: "express-local",
        message: "File uploaded successfully via Express local backup"
      });
    } catch (err: any) {
      console.error("[Express Upload Server] Upload error:", err);
      return res.status(500).json({ error: err.message || "Failed to process upload" });
    }
  });

  // Serve static uploads folder
  app.use("/uploads", express.static(uploadsDir));

  // Vite middleware in dev mode
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Glow-Up Routine App running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
