import {
  ChecklistItem,
  HabitHistoryMap,
  PostureComparisonData,
  RoutinePlannerState,
  ShavingSession,
  UserNote,
  WaterLog
} from '../types';
import { DEFAULT_ROUTINE_START_ISO, getTodayLocalIso } from './habitTracker';
import { DEFAULT_FREE_TIME_ACTIVITIES } from '../data/weeklyRoutineData';
import { notifyAppDataUpdated } from './fullAppBackup';

export type SyncStatusKind =
  | 'local_only'
  | 'syncing'
  | 'synced'
  | 'offline_queued'
  | 'offline_ready'
  | 'error';

export interface SyncStatusSnapshot {
  status: SyncStatusKind;
  isAuthReady: boolean;
  isOnline: boolean;
  hasPendingWrites: boolean;
  pendingChangesCount: number;
  userEmail: string | null;
  userUid: string | null;
  lastSyncedAtIso: string | null;
  errorMessage: string | null;
}

export interface ShavingLocalBridge {
  getAllSessions: () => Promise<ShavingSession[]>;
  importSessions: (sessions: ShavingSession[]) => Promise<unknown>;
  deleteSession: (id: string) => Promise<void>;
}

interface PendingSyncOps {
  dirtySections: Record<string, number>;
  habitOps: Record<string, Record<string, { val: boolean; ts: number }>>;
  habitDayResets: Record<string, number>;
  medOps: Record<string, Record<string, { val: boolean | string; ts: number }>>;
  medDayResets: Record<string, number>;
  earlyUnlockOps: Record<string, { val: string | null; ts: number }>;
  deletedChecklistIds: Record<string, number>;
  deletedActivityIds: Record<string, number>;
  deletedNoteIds: Record<string, number>;
  pendingShavingUpsertIds: Record<string, number>;
  pendingShavingDeleteIds: Record<string, number>;
}

const SYNC_META_KEYS = {
  DEVICE_ID: 'glowup_sync_device_id_v1',
  LAST_REMOTE_APPLIED_MS: 'glowup_sync_last_remote_applied_ms_v1',
  LAST_REMOTE_VERSION: 'glowup_sync_last_remote_version_v1',
  LAST_REMOTE_DEVICE_ID: 'glowup_sync_last_remote_device_id_v1',
  LAST_POSTURE_VERSION: 'glowup_sync_last_posture_version_v1',
  LAST_SHAVING_VERSION: 'glowup_sync_last_shaving_version_v1',
  PENDING_OPS: 'glowup_sync_pending_ops_v1'
};

const APP_DATA_STORAGE_KEYS = {
  WATER: 'glowup_water_log_v1',
  CHECKLIST: 'glowup_checklist_v2',
  CHECKLIST_DATE: 'glowup_checklist_date_v2',
  HABIT_HISTORY: 'glowup_habit_history_v1',
  CHECKLIST_ROUTINE_START: 'glowup_checklist_routine_start_v1',
  MEDS_HISTORY: 'glowup_meds_history_v1',
  RYAB_START_DATE: 'glowup_ryab_start_date_v1',
  PROGRESS_PHOTOS: 'glowup_photos_v1',
  MEDIA_LINKS: 'glowup_links_v1',
  STORE_PRODUCTS: 'glowup_store_v1',
  STREAK: 'glowup_streak_v1',
  ORDINE_START_DATE: 'glowup_ordine_start_date_v1',
  USER_NOTES: 'glowup_user_notes_v1',
  POSTURE_COMPARISON: 'glowup_posture_comparison_v1',
  ROUTINE_PLANNER: 'glowup_routine_planner_v1'
};

const APP_STATE_SECTION_ALIASES = [
  'WATER',
  'CHECKLIST',
  'HABIT_HISTORY',
  'CHECKLIST_ROUTINE_START',
  'MEDS_HISTORY',
  'RYAB_START_DATE',
  'PROGRESS_PHOTOS',
  'MEDIA_LINKS',
  'STORE_PRODUCTS',
  'STREAK',
  'ORDINE_START_DATE',
  'USER_NOTES',
  'ROUTINE_PLANNER'
] as const;

let isInitialized = false;
let applyingRemoteDepth = 0;
let appStateDebounceTimer: number | null = null;
let postureDebounceTimer: number | null = null;
let isPushingAppState = false;
let rerunAppStatePushAfter = false;
let isReconciling = false;
let lastPullAtMs = 0;
let shavingBridge: ShavingLocalBridge | null = null;
let sseSource: EventSource | null = null;
let pollIntervalId: number | null = null;

const lastKnownHashes: Record<string, string> = {};

function createEmptyPendingOps(): PendingSyncOps {
  return {
    dirtySections: {},
    habitOps: {},
    habitDayResets: {},
    medOps: {},
    medDayResets: {},
    earlyUnlockOps: {},
    deletedChecklistIds: {},
    deletedActivityIds: {},
    deletedNoteIds: {},
    pendingShavingUpsertIds: {},
    pendingShavingDeleteIds: {}
  };
}

function loadPendingOps(): PendingSyncOps {
  if (typeof window === 'undefined') return createEmptyPendingOps();
  try {
    const raw = window.localStorage.getItem(SYNC_META_KEYS.PENDING_OPS);
    if (!raw) return createEmptyPendingOps();
    const parsed = JSON.parse(raw) as Partial<PendingSyncOps>;
    return {
      dirtySections:
        parsed.dirtySections && typeof parsed.dirtySections === 'object' ? parsed.dirtySections : {},
      habitOps: parsed.habitOps && typeof parsed.habitOps === 'object' ? parsed.habitOps : {},
      habitDayResets:
        parsed.habitDayResets && typeof parsed.habitDayResets === 'object' ? parsed.habitDayResets : {},
      medOps: parsed.medOps && typeof parsed.medOps === 'object' ? parsed.medOps : {},
      medDayResets:
        parsed.medDayResets && typeof parsed.medDayResets === 'object' ? parsed.medDayResets : {},
      earlyUnlockOps:
        parsed.earlyUnlockOps && typeof parsed.earlyUnlockOps === 'object' ? parsed.earlyUnlockOps : {},
      deletedChecklistIds:
        parsed.deletedChecklistIds && typeof parsed.deletedChecklistIds === 'object'
          ? parsed.deletedChecklistIds
          : {},
      deletedActivityIds:
        parsed.deletedActivityIds && typeof parsed.deletedActivityIds === 'object'
          ? parsed.deletedActivityIds
          : {},
      deletedNoteIds:
        parsed.deletedNoteIds && typeof parsed.deletedNoteIds === 'object' ? parsed.deletedNoteIds : {},
      pendingShavingUpsertIds:
        parsed.pendingShavingUpsertIds && typeof parsed.pendingShavingUpsertIds === 'object'
          ? parsed.pendingShavingUpsertIds
          : {},
      pendingShavingDeleteIds:
        parsed.pendingShavingDeleteIds && typeof parsed.pendingShavingDeleteIds === 'object'
          ? parsed.pendingShavingDeleteIds
          : {}
    };
  } catch {
    return createEmptyPendingOps();
  }
}

function savePendingOps(ops: PendingSyncOps): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SYNC_META_KEYS.PENDING_OPS, JSON.stringify(ops));
  } catch {
    // ignore storage quota errors
  }
}

function hasPendingAppStateOps(ops: PendingSyncOps = loadPendingOps()): boolean {
  for (const alias of APP_STATE_SECTION_ALIASES) {
    if (ops.dirtySections[alias]) return true;
  }
  if (Object.keys(ops.habitOps).length > 0) return true;
  if (Object.keys(ops.habitDayResets).length > 0) return true;
  if (Object.keys(ops.medOps).length > 0) return true;
  if (Object.keys(ops.medDayResets).length > 0) return true;
  if (Object.keys(ops.earlyUnlockOps).length > 0) return true;
  if (Object.keys(ops.deletedChecklistIds).length > 0) return true;
  if (Object.keys(ops.deletedActivityIds).length > 0) return true;
  if (Object.keys(ops.deletedNoteIds).length > 0) return true;
  return false;
}

function countPendingOps(ops: PendingSyncOps = loadPendingOps()): number {
  let count = 0;
  for (const dayMap of Object.values(ops.habitOps)) {
    count += Object.keys(dayMap).length;
  }
  count += Object.keys(ops.habitDayResets).length;
  for (const dayMap of Object.values(ops.medOps)) {
    count += Object.keys(dayMap).length;
  }
  count += Object.keys(ops.medDayResets).length;
  count += Object.keys(ops.earlyUnlockOps).length;
  count += Object.keys(ops.pendingShavingUpsertIds).length;
  count += Object.keys(ops.pendingShavingDeleteIds).length;
  if (ops.dirtySections.POSTURE_COMPARISON) count += 1;
  for (const alias of APP_STATE_SECTION_ALIASES) {
    if (
      alias !== 'HABIT_HISTORY' &&
      alias !== 'MEDS_HISTORY' &&
      alias !== 'CHECKLIST' &&
      alias !== 'STREAK' &&
      ops.dirtySections[alias]
    ) {
      count += 1;
    }
  }
  if (count === 0 && hasPendingAppStateOps(ops)) count = 1;
  return count;
}

function hasAnyPendingSyncOps(ops: PendingSyncOps = loadPendingOps()): boolean {
  return (
    hasPendingAppStateOps(ops) ||
    Boolean(ops.dirtySections.POSTURE_COMPARISON) ||
    Object.keys(ops.pendingShavingUpsertIds).length > 0 ||
    Object.keys(ops.pendingShavingDeleteIds).length > 0
  );
}

let currentSyncState: SyncStatusSnapshot = {
  status: 'synced',
  isAuthReady: true,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  hasPendingWrites: false,
  pendingChangesCount: 0,
  userEmail: null,
  userUid: null,
  lastSyncedAtIso: null,
  errorMessage: null
};

const statusListeners = new Set<(snapshot: SyncStatusSnapshot) => void>();

function emitSyncStatus(patch: Partial<SyncStatusSnapshot>) {
  const pendingCount = countPendingOps();
  currentSyncState = {
    ...currentSyncState,
    ...patch,
    pendingChangesCount:
      patch.pendingChangesCount !== undefined ? patch.pendingChangesCount : pendingCount,
    hasPendingWrites:
      patch.hasPendingWrites !== undefined ? patch.hasPendingWrites : pendingCount > 0
  };
  statusListeners.forEach((cb) => {
    try {
      cb(currentSyncState);
    } catch {
      // ignore
    }
  });
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'device_ssr';
  try {
    const existing = window.localStorage.getItem(SYNC_META_KEYS.DEVICE_ID);
    if (existing && /^[a-zA-Z0-9_-]{1,64}$/.test(existing)) return existing;
    const generated = `dev_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    window.localStorage.setItem(SYNC_META_KEYS.DEVICE_ID, generated);
    return generated;
  } catch {
    return 'dev_default';
  }
}

export function isApplyingRemoteUpdate(): boolean {
  return applyingRemoteDepth > 0;
}

export function runAsRemoteUpdate(fn: () => void): void {
  applyingRemoteDepth += 1;
  try {
    fn();
  } finally {
    applyingRemoteDepth = Math.max(0, applyingRemoteDepth - 1);
  }
}

export async function runAsRemoteUpdateAsync(fn: () => Promise<void>): Promise<void> {
  applyingRemoteDepth += 1;
  try {
    await fn();
  } finally {
    applyingRemoteDepth = Math.max(0, applyingRemoteDepth - 1);
  }
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeIsoDate(val: string | null | undefined, fallback: string): string {
  if (val && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  return fallback;
}

function sanitizeId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}_${Date.now()}`;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.filter((x) => x !== undefined).map((x) => stripUndefinedDeep(x)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

function snapshotLocalHashesFromStorage() {
  if (typeof window === 'undefined') return;
  for (const [k, storageKey] of Object.entries(APP_DATA_STORAGE_KEYS)) {
    lastKnownHashes[k] = window.localStorage.getItem(storageKey) || '';
  }
}

export function refreshLocalStorageHash(keyAlias: string, storageKey: string): void {
  if (typeof window === 'undefined') return;
  lastKnownHashes[keyAlias] = window.localStorage.getItem(storageKey) || '';
}

function normalizeChecklistPostureHabit(
  items: ChecklistItem[],
  habitHistory: HabitHistoryMap
): ChecklistItem[] {
  const syncedItems = [...items];
  const todayIso = getTodayLocalIso();
  const todayRecord = habitHistory?.[todayIso] || {};

  if (!syncedItems.some((item) => item && item.id === 'h_posture_stretch')) {
    const postureHabit: ChecklistItem = {
      id: 'h_posture_stretch',
      title: 'Postura + Stretching',
      subtitle: 'Allineamento cervicale, chin tucks & mobilità',
      category: 'posture',
      completed: Boolean(todayRecord['h_posture_stretch'])
    };
    const lymphIdx = syncedItems.findIndex((item) => item && item.id === 'h_lymph');
    if (lymphIdx !== -1) {
      syncedItems.splice(lymphIdx + 1, 0, postureHabit);
    } else {
      const stepsIdx = syncedItems.findIndex((item) => item && item.id === 'h_steps');
      if (stepsIdx !== -1) {
        syncedItems.splice(stepsIdx, 0, postureHabit);
      } else {
        syncedItems.push(postureHabit);
      }
    }
  }

  return syncedItems.map((item) => ({
    ...item,
    completed: Boolean(todayRecord[item.id])
  }));
}

function buildAppStateFieldsFromLocalStorage() {
  const waterRaw = safeJsonParse<WaterLog>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.WATER),
    { currentLiters: 0, targetLiters: 2.5, history: [] }
  );
  const waterLog = {
    currentLiters:
      typeof waterRaw.currentLiters === 'number' && !Number.isNaN(waterRaw.currentLiters)
        ? Math.min(20, Math.max(0, waterRaw.currentLiters))
        : 0,
    targetLiters:
      typeof waterRaw.targetLiters === 'number' && !Number.isNaN(waterRaw.targetLiters)
        ? Math.min(20, Math.max(0.5, waterRaw.targetLiters))
        : 2.5,
    history: Array.isArray(waterRaw.history)
      ? stripUndefinedDeep(waterRaw.history.filter((x) => x && typeof x === 'object').slice(0, 50))
      : []
  };

  const checklistRaw = safeJsonParse<ChecklistItem[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST),
    []
  );
  const checklistItems = Array.isArray(checklistRaw)
    ? stripUndefinedDeep(checklistRaw.filter((x) => x && typeof x === 'object').slice(0, 120))
    : [];

  const habitHistory = stripUndefinedDeep(
    safeJsonParse<HabitHistoryMap>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.HABIT_HISTORY),
      {}
    )
  );
  const medsHistory = stripUndefinedDeep(
    safeJsonParse<Record<string, Record<string, boolean | string>>>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDS_HISTORY),
      {}
    )
  );

  const checklistRoutineStart = sanitizeIsoDate(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST_ROUTINE_START),
    DEFAULT_ROUTINE_START_ISO
  );
  const ryabStartDate = sanitizeIsoDate(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.RYAB_START_DATE),
    getTodayLocalIso()
  );
  const rawOrdine = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE);
  const ordineStartDate =
    rawOrdine && /^\d{4}-\d{2}-\d{2}$/.test(rawOrdine.trim()) ? rawOrdine.trim() : '';

  const streakRaw = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STREAK);
  const streakNum = streakRaw ? parseInt(streakRaw, 10) : 1;
  const streak = Number.isNaN(streakNum) ? 1 : Math.min(36500, Math.max(0, streakNum));

  const userNotes = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.USER_NOTES),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 500)
  );
  const mediaLinks = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDIA_LINKS),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 200)
  );
  const storeProducts = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STORE_PRODUCTS),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 100)
  );
  const progressPhotos = stripUndefinedDeep(
    safeJsonParse<any[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.PROGRESS_PHOTOS),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 100)
  );

  const rawRoutinePlanner = safeJsonParse<RoutinePlannerState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER),
    null
  );
  const sourceActivities = (
    Array.isArray(rawRoutinePlanner?.activities)
      ? rawRoutinePlanner.activities
      : DEFAULT_FREE_TIME_ACTIVITIES
  ).filter((a): a is NonNullable<typeof a> => Boolean(a && typeof a === 'object'));

  const cleanActivities = sourceActivities.slice(0, 100).map((a) =>
    stripUndefinedDeep({
      id: String(a.id || `act_${Date.now()}`).slice(0, 100),
      title: String(a.title || 'Attività').slice(0, 140),
      durationMinutes:
        typeof a.durationMinutes === 'number'
          ? Math.max(1, Math.min(720, Math.round(a.durationMinutes)))
          : 30,
      dayFilter: a.dayFilter ?? 'all',
      targetSlot:
        a.targetSlot === 'morning_mewing' ||
        a.targetSlot === 'afternoon_posture' ||
        a.targetSlot === 'free_time'
          ? a.targetSlot
          : 'free_time',
      notes: a.notes ? String(a.notes).slice(0, 500) : '',
      autoStartWhenFreeOpens: Boolean(a.autoStartWhenFreeOpens),
      completedDates: Array.isArray(a.completedDates) ? a.completedDates.slice(-60) : []
    })
  );

  const rawEarlyEntries =
    rawRoutinePlanner?.earlyUnlocks && typeof rawRoutinePlanner.earlyUnlocks === 'object'
      ? Object.entries(rawRoutinePlanner.earlyUnlocks)
          .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string')
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-120)
      : [];

  const rawTimer = rawRoutinePlanner?.activeTimer;
  const cleanActiveTimer =
    rawTimer && typeof rawTimer === 'object' && rawTimer.id
      ? {
          id: String(rawTimer.id).slice(0, 120),
          label: String(rawTimer.label || 'Timer').slice(0, 200),
          sourceType:
            rawTimer.sourceType === 'block' ||
            rawTimer.sourceType === 'activity' ||
            rawTimer.sourceType === 'auto_free'
              ? rawTimer.sourceType
              : ('activity' as const),
          sourceId: String(rawTimer.sourceId || rawTimer.id).slice(0, 120),
          durationSec: Math.max(1, Math.min(86400, Math.round(rawTimer.durationSec || 60))),
          remainingSec: Math.max(0, Math.min(86400, Math.round(rawTimer.remainingSec || 0))),
          isRunning: Boolean(rawTimer.isRunning),
          startedAtMs: typeof rawTimer.startedAtMs === 'number' ? rawTimer.startedAtMs : null,
          endAtMs: typeof rawTimer.endAtMs === 'number' ? rawTimer.endAtMs : null
        }
      : null;

  return {
    schemaVersion: 1,
    deviceId: getOrCreateDeviceId(),
    updatedAtMs: Date.now(),
    waterLog,
    checklistItems,
    habitHistory,
    medsHistory,
    checklistRoutineStart,
    ryabStartDate,
    ordineStartDate,
    streak,
    userNotes,
    mediaLinks,
    storeProducts,
    progressPhotos,
    routinePlanner: {
      activities: cleanActivities,
      earlyUnlocks: Object.fromEntries(rawEarlyEntries),
      autoTimerEnabled:
        typeof rawRoutinePlanner?.autoTimerEnabled === 'boolean'
          ? rawRoutinePlanner.autoTimerEnabled
          : true,
      activeTimer: cleanActiveTimer
    }
  };
}

function hasMeaningfulLocalAppData(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasPendingAppStateOps()) return true;
  const habits = safeJsonParse<HabitHistoryMap>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.HABIT_HISTORY),
    {}
  );
  if (Object.keys(habits).length > 0) return true;
  const meds = safeJsonParse<Record<string, any>>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDS_HISTORY),
    {}
  );
  if (Object.keys(meds).length > 0) return true;
  const notes = safeJsonParse<unknown[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.USER_NOTES),
    []
  );
  if (notes.length > 0) return true;
  if (window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE)) return true;
  const water = safeJsonParse<WaterLog | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.WATER),
    null
  );
  if (water && (water.currentLiters > 0 || (water.history && water.history.length > 0))) return true;
  const rp = safeJsonParse<RoutinePlannerState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER),
    null
  );
  if (rp && (Object.keys(rp.earlyUnlocks || {}).length > 0 || rp.activeTimer)) return true;
  return false;
}

function applyRemoteAppStateToLocalStorage(data: Record<string, any>, version?: number) {
  runAsRemoteUpdate(() => {
    try {
      if (data.waterLog) {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.WATER, JSON.stringify(data.waterLog));
      }
      const incomingHabitHistory: HabitHistoryMap =
        data.habitHistory && typeof data.habitHistory === 'object' ? data.habitHistory : {};

      if (Array.isArray(data.checklistItems) && data.checklistItems.length > 0) {
        const syncedItems = normalizeChecklistPostureHabit(
          data.checklistItems as ChecklistItem[],
          incomingHabitHistory
        );
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.CHECKLIST,
          JSON.stringify(syncedItems)
        );
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.CHECKLIST_DATE, getTodayLocalIso());
      }
      if (data.habitHistory && typeof data.habitHistory === 'object') {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.HABIT_HISTORY,
          JSON.stringify(data.habitHistory)
        );
      }
      if (data.medsHistory && typeof data.medsHistory === 'object') {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.MEDS_HISTORY,
          JSON.stringify(data.medsHistory)
        );
      }
      if (typeof data.checklistRoutineStart === 'string' && data.checklistRoutineStart) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.CHECKLIST_ROUTINE_START,
          data.checklistRoutineStart
        );
      }
      if (typeof data.ryabStartDate === 'string' && data.ryabStartDate) {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.RYAB_START_DATE, data.ryabStartDate);
      }
      if (typeof data.ordineStartDate === 'string') {
        if (data.ordineStartDate) {
          window.localStorage.setItem(
            APP_DATA_STORAGE_KEYS.ORDINE_START_DATE,
            data.ordineStartDate
          );
        } else {
          window.localStorage.removeItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE);
        }
      }
      if (typeof data.streak === 'number') {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.STREAK, String(data.streak));
      }
      if (Array.isArray(data.userNotes)) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.USER_NOTES,
          JSON.stringify(data.userNotes)
        );
      }
      if (Array.isArray(data.mediaLinks) && data.mediaLinks.length > 0) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.MEDIA_LINKS,
          JSON.stringify(data.mediaLinks)
        );
      }
      if (Array.isArray(data.storeProducts) && data.storeProducts.length > 0) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.STORE_PRODUCTS,
          JSON.stringify(data.storeProducts)
        );
      }
      if (Array.isArray(data.progressPhotos) && data.progressPhotos.length > 0) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.PROGRESS_PHOTOS,
          JSON.stringify(data.progressPhotos)
        );
      }
      if (data.routinePlanner && typeof data.routinePlanner === 'object') {
        const rp = data.routinePlanner;
        const normalizedRp: RoutinePlannerState = {
          activities: Array.isArray(rp.activities) ? rp.activities : [],
          earlyUnlocks:
            rp.earlyUnlocks && typeof rp.earlyUnlocks === 'object' ? { ...rp.earlyUnlocks } : {},
          autoTimerEnabled:
            typeof rp.autoTimerEnabled === 'boolean' ? rp.autoTimerEnabled : true,
          activeTimer: rp.activeTimer && typeof rp.activeTimer === 'object' ? rp.activeTimer : null
        };
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER,
          JSON.stringify(normalizedRp)
        );
      }

      if (typeof data.updatedAtMs === 'number') {
        window.localStorage.setItem(
          SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS,
          String(data.updatedAtMs)
        );
      }
      if (typeof version === 'number') {
        window.localStorage.setItem(SYNC_META_KEYS.LAST_REMOTE_VERSION, String(version));
      }
      if (typeof data.deviceId === 'string') {
        window.localStorage.setItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID, data.deviceId);
      }
      snapshotLocalHashesFromStorage();
    } catch (e) {
      console.error('Failed applying remote appState locally:', e);
    }
  });

  notifyAppDataUpdated();
}

function recordDiffIntoPendingOps(
  keyAlias: string,
  prevRaw: string,
  currRaw: string,
  nowMs: number
) {
  const ops = loadPendingOps();
  ops.dirtySections[keyAlias] = nowMs;

  if (keyAlias === 'HABIT_HISTORY') {
    const prevMap = safeJsonParse<HabitHistoryMap>(prevRaw || null, {});
    const currMap = safeJsonParse<HabitHistoryMap>(currRaw || null, {});
    const allDates = new Set([...Object.keys(prevMap), ...Object.keys(currMap)]);
    for (const dateIso of allDates) {
      const prevDay = prevMap[dateIso];
      const currDay = currMap[dateIso];
      if (prevDay && !currDay) {
        ops.habitDayResets[dateIso] = nowMs;
        delete ops.habitOps[dateIso];
        continue;
      }
      if (currDay && typeof currDay === 'object') {
        const habitIds = new Set([...Object.keys(prevDay || {}), ...Object.keys(currDay)]);
        for (const habitId of habitIds) {
          const prevVal = Boolean(prevDay?.[habitId]);
          const currVal = Boolean(currDay[habitId]);
          if (prevVal !== currVal || (habitId in currDay && !(habitId in (prevDay || {})))) {
            if (!ops.habitOps[dateIso]) ops.habitOps[dateIso] = {};
            ops.habitOps[dateIso][habitId] = { val: currVal, ts: nowMs };
          }
        }
      }
    }
  } else if (keyAlias === 'MEDS_HISTORY') {
    const prevMap = safeJsonParse<Record<string, Record<string, boolean | string>>>(
      prevRaw || null,
      {}
    );
    const currMap = safeJsonParse<Record<string, Record<string, boolean | string>>>(
      currRaw || null,
      {}
    );
    const allDates = new Set([...Object.keys(prevMap), ...Object.keys(currMap)]);
    for (const dateIso of allDates) {
      const prevDay = prevMap[dateIso];
      const currDay = currMap[dateIso];
      if (prevDay && !currDay) {
        ops.medDayResets[dateIso] = nowMs;
        delete ops.medOps[dateIso];
        continue;
      }
      if (currDay && typeof currDay === 'object') {
        const keys = new Set([...Object.keys(prevDay || {}), ...Object.keys(currDay)]);
        for (const medKey of keys) {
          const prevVal = prevDay?.[medKey];
          const currVal = currDay[medKey];
          if (prevVal !== currVal && currVal !== undefined) {
            if (!ops.medOps[dateIso]) ops.medOps[dateIso] = {};
            ops.medOps[dateIso][medKey] = { val: currVal, ts: nowMs };
          }
        }
      }
    }
  } else if (keyAlias === 'ROUTINE_PLANNER') {
    const prevRp = safeJsonParse<RoutinePlannerState | null>(prevRaw || null, null);
    const currRp = safeJsonParse<RoutinePlannerState | null>(currRaw || null, null);
    const prevUnlocks = prevRp?.earlyUnlocks || {};
    const currUnlocks = currRp?.earlyUnlocks || {};
    const allUnlockDates = new Set([...Object.keys(prevUnlocks), ...Object.keys(currUnlocks)]);
    for (const dateIso of allUnlockDates) {
      if (prevUnlocks[dateIso] !== currUnlocks[dateIso]) {
        ops.earlyUnlockOps[dateIso] = {
          val: currUnlocks[dateIso] ?? null,
          ts: nowMs
        };
      }
    }
    const prevActs = Array.isArray(prevRp?.activities) ? prevRp.activities : [];
    const currActIds = new Set(
      (Array.isArray(currRp?.activities) ? currRp.activities : []).map((a) => a.id)
    );
    for (const act of prevActs) {
      if (act?.id && !currActIds.has(act.id)) {
        ops.deletedActivityIds[act.id] = nowMs;
      }
    }
    for (const id of currActIds) {
      delete ops.deletedActivityIds[id];
    }
  } else if (keyAlias === 'CHECKLIST') {
    const prevList = safeJsonParse<ChecklistItem[]>(prevRaw || null, []);
    const currList = safeJsonParse<ChecklistItem[]>(currRaw || null, []);
    const currIds = new Set(currList.map((i) => i.id));
    for (const item of prevList) {
      if (item?.id && !currIds.has(item.id)) {
        ops.deletedChecklistIds[item.id] = nowMs;
      }
    }
    for (const id of currIds) {
      delete ops.deletedChecklistIds[id];
    }
  } else if (keyAlias === 'USER_NOTES') {
    const prevList = safeJsonParse<UserNote[]>(prevRaw || null, []);
    const currList = safeJsonParse<UserNote[]>(currRaw || null, []);
    const currIds = new Set(currList.map((n) => n.id));
    for (const n of prevList) {
      if (n?.id && !currIds.has(n.id)) {
        ops.deletedNoteIds[n.id] = nowMs;
      }
    }
    for (const id of currIds) {
      delete ops.deletedNoteIds[id];
    }
  }

  savePendingOps(ops);
}

function clearPendingAppStateOpsBefore(cutoffMs: number) {
  const ops = loadPendingOps();

  for (const alias of APP_STATE_SECTION_ALIASES) {
    if (ops.dirtySections[alias] && ops.dirtySections[alias] <= cutoffMs) {
      delete ops.dirtySections[alias];
    }
  }
  for (const [dateIso, dayOps] of Object.entries(ops.habitOps)) {
    for (const [habitId, op] of Object.entries(dayOps)) {
      if (op.ts <= cutoffMs) delete dayOps[habitId];
    }
    if (Object.keys(dayOps).length === 0) delete ops.habitOps[dateIso];
  }
  for (const [dateIso, ts] of Object.entries(ops.habitDayResets)) {
    if (ts <= cutoffMs) delete ops.habitDayResets[dateIso];
  }
  for (const [dateIso, dayOps] of Object.entries(ops.medOps)) {
    for (const [medKey, op] of Object.entries(dayOps)) {
      if (op.ts <= cutoffMs) delete dayOps[medKey];
    }
    if (Object.keys(dayOps).length === 0) delete ops.medOps[dateIso];
  }
  for (const [dateIso, ts] of Object.entries(ops.medDayResets)) {
    if (ts <= cutoffMs) delete ops.medDayResets[dateIso];
  }
  for (const [dateIso, op] of Object.entries(ops.earlyUnlockOps)) {
    if (op.ts <= cutoffMs) delete ops.earlyUnlockOps[dateIso];
  }
  for (const [id, ts] of Object.entries(ops.deletedChecklistIds)) {
    if (ts <= cutoffMs) delete ops.deletedChecklistIds[id];
  }
  for (const [id, ts] of Object.entries(ops.deletedActivityIds)) {
    if (ts <= cutoffMs) delete ops.deletedActivityIds[id];
  }
  for (const [id, ts] of Object.entries(ops.deletedNoteIds)) {
    if (ts <= cutoffMs) delete ops.deletedNoteIds[id];
  }

  savePendingOps(ops);
}

async function pushAppStateToServer(keepalive = false): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  if (isPushingAppState) {
    rerunAppStatePushAfter = true;
    return;
  }

  isPushingAppState = true;
  emitSyncStatus({ status: 'syncing' });

  try {
    const pushStartMs = Date.now();
    const opsSnapshot = loadPendingOps();
    const fields = buildAppStateFieldsFromLocalStorage();

    const resp = await fetch('/api/sync/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive,
      body: JSON.stringify({
        deviceId: fields.deviceId,
        state: fields,
        ops: opsSnapshot
      })
    });

    if (!resp.ok) {
      throw new Error(`Sync HTTP ${resp.status}`);
    }

    const json = (await resp.json()) as {
      ok?: boolean;
      version?: number;
      state?: Record<string, any>;
    };

    clearPendingAppStateOpsBefore(pushStartMs);

    // If newer ops arrived while request was in flight, wait for next push; otherwise apply merged state from server
    if (json.state && !hasPendingAppStateOps()) {
      applyRemoteAppStateToLocalStorage(json.state, json.version);
    }

    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
  } catch {
    emitSyncStatus({
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
      status: 'offline_queued'
    });
  } finally {
    isPushingAppState = false;
    if (rerunAppStatePushAfter) {
      rerunAppStatePushAfter = false;
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void pushAppStateToServer();
      }
    }
  }
}

async function pullAppStateFromServer(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (isPushingAppState || appStateDebounceTimer !== null) return;

  try {
    const resp = await fetch('/api/sync/state', { cache: 'no-store' });
    if (!resp.ok) return;
    const json = (await resp.json()) as {
      exists: boolean;
      version: number;
      updatedAtMs?: number;
      deviceId?: string;
      state: Record<string, any> | null;
    };

    if (!json.exists || !json.state) {
      if (hasMeaningfulLocalAppData()) {
        await pushAppStateToServer();
      }
      return;
    }

    if (hasPendingAppStateOps()) {
      await pushAppStateToServer();
      return;
    }

    const lastVersion =
      parseInt(window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_VERSION) || '0', 10) || 0;
    const lastMs =
      parseInt(window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS) || '0', 10) || 0;
    const lastDev = window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID) || '';

    const remoteMs = typeof json.state.updatedAtMs === 'number' ? json.state.updatedAtMs : 0;
    const remoteDev = typeof json.state.deviceId === 'string' ? json.state.deviceId : '';

    if (json.version !== lastVersion || remoteMs !== lastMs || remoteDev !== lastDev) {
      applyRemoteAppStateToLocalStorage(json.state, json.version);
    }

    emitSyncStatus({
      status: 'synced',
      isOnline: true,
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
  } catch {
    // stay silent if offline/unreachable
  }
}

async function pushPostureToServer(keepalive = false): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  const pushStartMs = Date.now();
  const posture = safeJsonParse<PostureComparisonData>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON),
    { normalPhotoUrl: '', normalPhotoUrl2: '', goodPhotoUrl: '', goodPhotoUrl2: '', notes: '' }
  );

  try {
    const resp = await fetch('/api/sync/posture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive,
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
        posture
      })
    });
    if (!resp.ok) return;
    const json = (await resp.json()) as { version?: number };

    const ops = loadPendingOps();
    if (
      ops.dirtySections.POSTURE_COMPARISON &&
      ops.dirtySections.POSTURE_COMPARISON <= pushStartMs
    ) {
      delete ops.dirtySections.POSTURE_COMPARISON;
      savePendingOps(ops);
    }
    if (typeof json.version === 'number') {
      window.localStorage.setItem(SYNC_META_KEYS.LAST_POSTURE_VERSION, String(json.version));
    }
  } catch {
    // queued for next online sync
  }
}

async function pullPostureFromServer(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (postureDebounceTimer !== null) return;

  if (loadPendingOps().dirtySections.POSTURE_COMPARISON) {
    await pushPostureToServer();
    return;
  }

  try {
    const resp = await fetch('/api/sync/posture', { cache: 'no-store' });
    if (!resp.ok) return;
    const json = (await resp.json()) as {
      exists: boolean;
      version: number;
      posture: PostureComparisonData | null;
    };

    if (!json.exists || !json.posture) {
      const localPosture = safeJsonParse<PostureComparisonData | null>(
        window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON),
        null
      );
      if (
        localPosture &&
        (localPosture.normalPhotoUrl ||
          localPosture.normalPhotoUrl2 ||
          localPosture.goodPhotoUrl ||
          localPosture.goodPhotoUrl2 ||
          localPosture.notes)
      ) {
        await pushPostureToServer();
      }
      return;
    }

    const lastVersion =
      parseInt(window.localStorage.getItem(SYNC_META_KEYS.LAST_POSTURE_VERSION) || '0', 10) || 0;
    const currentLocal = safeJsonParse<PostureComparisonData>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON),
      { normalPhotoUrl: '', normalPhotoUrl2: '', goodPhotoUrl: '', goodPhotoUrl2: '', notes: '' }
    );
    const nextJson = JSON.stringify(json.posture);
    if (json.version !== lastVersion || nextJson !== JSON.stringify(currentLocal)) {
      runAsRemoteUpdate(() => {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON, nextJson);
        window.localStorage.setItem(SYNC_META_KEYS.LAST_POSTURE_VERSION, String(json.version));
        snapshotLocalHashesFromStorage();
      });
      notifyAppDataUpdated();
    }
  } catch {
    // ignore offline errors
  }
}

export async function pushShavingSessionToFirestore(session: ShavingSession): Promise<void> {
  if (isApplyingRemoteUpdate()) return;
  const safeId = sanitizeId(session.id, 'shave');
  const nowMs = Date.now();

  const ops = loadPendingOps();
  ops.pendingShavingUpsertIds[safeId] = nowMs;
  delete ops.pendingShavingDeleteIds[safeId];
  savePendingOps(ops);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  try {
    const resp = await fetch('/api/sync/shaving/upsert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
        session: { ...session, id: safeId }
      })
    });
    if (!resp.ok) return;
    const json = (await resp.json()) as { version?: number };

    const latestOps = loadPendingOps();
    if (
      latestOps.pendingShavingUpsertIds[safeId] &&
      latestOps.pendingShavingUpsertIds[safeId] <= nowMs
    ) {
      delete latestOps.pendingShavingUpsertIds[safeId];
      savePendingOps(latestOps);
    }
    if (typeof json.version === 'number') {
      window.localStorage.setItem(SYNC_META_KEYS.LAST_SHAVING_VERSION, String(json.version));
    }
    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString()
    });
  } catch {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
  }
}

export async function deleteShavingSessionFromFirestore(sessionId: string): Promise<void> {
  if (isApplyingRemoteUpdate()) return;
  const safeId = sanitizeId(sessionId, 'shave');
  const nowMs = Date.now();

  const ops = loadPendingOps();
  ops.pendingShavingDeleteIds[safeId] = nowMs;
  delete ops.pendingShavingUpsertIds[safeId];
  savePendingOps(ops);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  try {
    const resp = await fetch('/api/sync/shaving/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
        sessionId: safeId
      })
    });
    if (!resp.ok) return;
    const json = (await resp.json()) as { version?: number };

    const latestOps = loadPendingOps();
    if (
      latestOps.pendingShavingDeleteIds[safeId] &&
      latestOps.pendingShavingDeleteIds[safeId] <= nowMs
    ) {
      delete latestOps.pendingShavingDeleteIds[safeId];
      savePendingOps(latestOps);
    }
    if (typeof json.version === 'number') {
      window.localStorage.setItem(SYNC_META_KEYS.LAST_SHAVING_VERSION, String(json.version));
    }
    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString()
    });
  } catch {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
  }
}

async function syncShavingWithServer(): Promise<void> {
  if (!shavingBridge) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  try {
    const ops = loadPendingOps();
    for (const delId of Object.keys(ops.pendingShavingDeleteIds)) {
      await deleteShavingSessionFromFirestore(delId);
    }

    const localSessions = await shavingBridge.getAllSessions();
    const latestOpsAfterDel = loadPendingOps();
    for (const s of localSessions) {
      const safeId = sanitizeId(s.id, 'shave');
      if (latestOpsAfterDel.pendingShavingUpsertIds[safeId]) {
        await pushShavingSessionToFirestore(s);
      }
    }

    const resp = await fetch('/api/sync/shaving', { cache: 'no-store' });
    if (!resp.ok) return;
    const json = (await resp.json()) as {
      exists: boolean;
      version: number;
      sessions: ShavingSession[];
      deletedIds: string[];
    };

    if (!json.exists) {
      for (const ls of localSessions) {
        const safeId = sanitizeId(ls.id, 'shave');
        if (
          !loadPendingOps().pendingShavingDeleteIds[safeId] &&
          ls.id !== 'shave_prima_rasatura_2026_11_14'
        ) {
          await pushShavingSessionToFirestore(ls);
        }
      }
      return;
    }

    const latestOps = loadPendingOps();
    const remoteSessions = (json.sessions || []).filter(
      (s) => !latestOps.pendingShavingDeleteIds[s.id] && !latestOps.pendingShavingUpsertIds[s.id]
    );
    const deletedSet = new Set(json.deletedIds || []);
    const remoteIdSet = new Set(remoteSessions.map((s) => s.id));

    for (const ls of localSessions) {
      const safeId = sanitizeId(ls.id, 'shave');
      if (
        !remoteIdSet.has(safeId) &&
        !deletedSet.has(safeId) &&
        !latestOps.pendingShavingDeleteIds[safeId] &&
        ls.id !== 'shave_prima_rasatura_2026_11_14'
      ) {
        await pushShavingSessionToFirestore(ls);
      }
    }

    await runAsRemoteUpdateAsync(async () => {
      if (!shavingBridge) return;
      for (const delId of deletedSet) {
        if (!latestOps.pendingShavingUpsertIds[delId]) {
          await shavingBridge.deleteSession(delId);
        }
      }
      if (remoteSessions.length > 0) {
        await shavingBridge.importSessions(remoteSessions);
      }
    });
    window.localStorage.setItem(SYNC_META_KEYS.LAST_SHAVING_VERSION, String(json.version));
    notifyAppDataUpdated();
  } catch {
    // stay silent offline
  }
}

export function notifyLocalStorageKeyChanged(keyAlias: string, storageKey: string): void {
  if (typeof window === 'undefined' || isApplyingRemoteUpdate()) return;
  const currentRaw = window.localStorage.getItem(storageKey) || '';
  const prevRaw = lastKnownHashes[keyAlias] ?? '';
  if (prevRaw === currentRaw) return;

  const nowMs = Date.now();
  lastKnownHashes[keyAlias] = currentRaw;
  recordDiffIntoPendingOps(keyAlias, prevRaw, currentRaw, nowMs);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  if (keyAlias === 'POSTURE_COMPARISON') {
    if (postureDebounceTimer !== null) window.clearTimeout(postureDebounceTimer);
    emitSyncStatus({ status: 'syncing' });
    postureDebounceTimer = window.setTimeout(() => {
      postureDebounceTimer = null;
      void pushPostureToServer();
    }, 80);
    return;
  }

  if (appStateDebounceTimer !== null) window.clearTimeout(appStateDebounceTimer);
  emitSyncStatus({ status: 'syncing' });
  appStateDebounceTimer = window.setTimeout(() => {
    appStateDebounceTimer = null;
    void pushAppStateToServer();
  }, 15);
}

async function reconcileAll(force = false): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (isReconciling) return;

  const now = Date.now();
  const hasPending = hasAnyPendingSyncOps();
  if (!hasPending && !force && now - lastPullAtMs < 3500) return;

  isReconciling = true;
  lastPullAtMs = now;
  try {
    if (hasPendingAppStateOps()) {
      await pushAppStateToServer();
    } else {
      await pullAppStateFromServer();
    }
    await pullPostureFromServer();
    await syncShavingWithServer();
  } finally {
    isReconciling = false;
  }
}

function attachSseListener() {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  if (sseSource) {
    try {
      sseSource.close();
    } catch {
      // ignore
    }
  }
  try {
    const es = new EventSource('/api/sync/events');
    es.addEventListener('sync', (evt: MessageEvent) => {
      try {
        const payload = JSON.parse(evt.data) as {
          kind: 'state' | 'posture' | 'shaving';
          deviceId?: string;
        };
        if (payload.deviceId && payload.deviceId === getOrCreateDeviceId()) {
          return;
        }
        if (payload.kind === 'state') {
          void pullAppStateFromServer();
        } else if (payload.kind === 'posture') {
          void pullPostureFromServer();
        } else if (payload.kind === 'shaving') {
          void syncShavingWithServer();
        }
      } catch {
        // ignore malformed event
      }
    });
    sseSource = es;
  } catch {
    // SSE unsupported or blocked -> polling fallback handles it
  }
}

export function initCloudSync(bridge: ShavingLocalBridge): void {
  shavingBridge = bridge;
  if (isInitialized) return;
  isInitialized = true;

  snapshotLocalHashesFromStorage();

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      emitSyncStatus({
        isOnline: true,
        status: hasAnyPendingSyncOps() ? 'syncing' : 'synced'
      });
      attachSseListener();
      void reconcileAll(true);
    });

    window.addEventListener('offline', () => {
      emitSyncStatus({
        isOnline: false,
        status: hasAnyPendingSyncOps() ? 'offline_queued' : 'offline_ready'
      });
    });

    const flushOnExit = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (appStateDebounceTimer !== null) {
        window.clearTimeout(appStateDebounceTimer);
        appStateDebounceTimer = null;
        void pushAppStateToServer(true);
      } else if (hasPendingAppStateOps()) {
        void pushAppStateToServer(true);
      }
      if (postureDebounceTimer !== null) {
        window.clearTimeout(postureDebounceTimer);
        postureDebounceTimer = null;
        void pushPostureToServer(true);
      }
    };

    window.addEventListener('pagehide', flushOnExit);
    window.addEventListener('focus', () => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void reconcileAll(true);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushOnExit();
      } else if (document.visibilityState === 'visible') {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          void reconcileAll(true);
        }
      }
    });

    if (pollIntervalId === null) {
      pollIntervalId = window.setInterval(() => {
        if (
          document.visibilityState === 'visible' &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          void reconcileAll(false);
        }
      }, 5000);
    }
  }

  attachSseListener();
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void reconcileAll(true);
  }
}

export async function markAllLocalSectionsDirtyAndSync(): Promise<void> {
  if (typeof window === 'undefined') return;
  const nowMs = Date.now();
  const ops = loadPendingOps();
  for (const alias of APP_STATE_SECTION_ALIASES) {
    ops.dirtySections[alias] = nowMs;
  }
  if (window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON)) {
    ops.dirtySections.POSTURE_COMPARISON = nowMs;
  }
  savePendingOps(ops);
  snapshotLocalHashesFromStorage();

  if (shavingBridge) {
    try {
      const sessions = await shavingBridge.getAllSessions();
      const latestOps = loadPendingOps();
      for (const s of sessions) {
        latestOps.pendingShavingUpsertIds[sanitizeId(s.id, 'shave')] = nowMs;
      }
      savePendingOps(latestOps);
    } catch {
      // ignore
    }
  }

  if (typeof navigator === 'undefined' || navigator.onLine) {
    await reconcileAll(true);
  }
}

export function getSyncStatusSnapshot(): SyncStatusSnapshot {
  return currentSyncState;
}

export function subscribeSyncStatus(
  cb: (snapshot: SyncStatusSnapshot) => void
): () => void {
  statusListeners.add(cb);
  cb(currentSyncState);
  return () => {
    statusListeners.delete(cb);
  };
}
