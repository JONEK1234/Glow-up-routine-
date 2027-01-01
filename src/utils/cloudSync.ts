import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ChecklistItem,
  HabitHistoryMap,
  PostureComparisonData,
  RoutinePlannerState,
  ShavingAngle,
  ShavingAnglePhotos,
  ShavingExtraShot,
  ShavingPhotoSlot,
  ShavingSession,
  SleepLogState,
  StepLapsState,
  UserNote,
  WaterLog
} from '../types';
import {
  DEFAULT_ROUTINE_START_ISO,
  getTodayLocalIso,
  normalizeChecklistBuiltInHabits
} from './habitTracker';
import { sanitizeSleepLogState } from './sleepTracker';
import { DEFAULT_FREE_TIME_ACTIVITIES } from '../data/weeklyRoutineData';
import { notifyAppDataUpdated } from './fullAppBackup';

const SHARED_WORKSPACE_ID = 'glowup_vault_9f4k2m8p5q7w3x6z1c9v4b7n2m5r8t3y';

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
  LAST_REMOTE_DEVICE_ID: 'glowup_sync_last_remote_device_id_v1',
  LAST_SYNCED_AT_ISO: 'glowup_sync_last_synced_at_v1',
  SYNCED_SHAVING_IDS: 'glowup_sync_known_shaving_ids_v1',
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
  ROUTINE_PLANNER: 'glowup_routine_planner_v1',
  STEP_LAPS: 'glowup_step_laps_v1',
  SLEEP_LOG: 'glowup_sleep_log_v1'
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
  'ROUTINE_PLANNER',
  'STEP_LAPS',
  'SLEEP_LOG'
] as const;

const POSTURE_SLOT_KEYS = [
  'normalPhotoUrl',
  'normalPhotoUrl2',
  'goodPhotoUrl',
  'goodPhotoUrl2'
] as const;

const PHOTO_REF_PREFIX = 'firestore_photo://';

let isInitialized = false;
let applyingRemoteDepth = 0;
let appStateDebounceTimer: number | null = null;
let postureDebounceTimer: number | null = null;
let isPushingAppState = false;
let rerunAppStatePushAfter = false;
let isReconciling = false;
let lastPullAtMs = 0;
let shavingBridge: ShavingLocalBridge | null = null;
let workspaceRootEnsured = false;
let unsubAppState: (() => void) | null = null;
let unsubPosture: (() => void) | null = null;
let unsubShaving: (() => void) | null = null;

const lastKnownHashes: Record<string, string> = {};

function readInitialLastSyncedIso(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(SYNC_META_KEYS.LAST_SYNCED_AT_ISO);
  } catch {
    return null;
  }
}

function saveLastSyncedIso(iso: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SYNC_META_KEYS.LAST_SYNCED_AT_ISO, iso);
  } catch {
    // ignore storage errors
  }
}

function loadKnownSyncedShavingIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SYNC_META_KEYS.SYNCED_SHAVING_IDS);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveKnownSyncedShavingIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SYNC_META_KEYS.SYNCED_SHAVING_IDS, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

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
  status:
    typeof navigator !== 'undefined' && !navigator.onLine
      ? hasAnyPendingSyncOps()
        ? 'offline_queued'
        : 'offline_ready'
      : hasAnyPendingSyncOps()
      ? 'syncing'
      : 'synced',
  isAuthReady: true,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  hasPendingWrites: hasAnyPendingSyncOps(),
  pendingChangesCount: countPendingOps(),
  userEmail: null,
  userUid: null,
  lastSyncedAtIso: readInitialLastSyncedIso(),
  errorMessage: null
};

const statusListeners = new Set<(snapshot: SyncStatusSnapshot) => void>();

function emitSyncStatus(patch: Partial<SyncStatusSnapshot>) {
  const pendingCount = countPendingOps();
  if (patch.lastSyncedAtIso) {
    saveLastSyncedIso(patch.lastSyncedAtIso);
  }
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

function isIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function sanitizeIsoDate(val: string | null | undefined, fallback: string): string {
  if (val && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  return fallback;
}

function sanitizeId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}_${Date.now()}`;
}

function sanitizeShortId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'dev_default';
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

function isNetworkOrOfflineError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('failed to get document from server') ||
    msg.includes('deadline-exceeded')
  );
}

function isPermissionOrRuleError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('invalid-argument')
  );
}

async function withTimeout<T>(promise: Promise<T>, ms = 12000): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('Sync timeout')), ms);
      })
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

async function shrinkDataUrlIfNeeded(dataUrl: string, maxChars = 820000): Promise<string> {
  if (!dataUrl || dataUrl.length <= maxChars || !dataUrl.startsWith('data:image')) {
    return dataUrl.slice(0, maxChars);
  }
  if (typeof document === 'undefined') return dataUrl.slice(0, maxChars);
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl.slice(0, maxChars));
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl.slice(0, maxChars));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let quality = 0.78;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > maxChars && quality > 0.35) {
          quality -= 0.12;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(out.length <= maxChars ? out : out.slice(0, maxChars));
      } catch {
        resolve(dataUrl.slice(0, maxChars));
      }
    };
    img.src = dataUrl;
  });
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
  const todayIso = getTodayLocalIso();
  return normalizeChecklistBuiltInHabits(items, habitHistory, todayIso, {
    preserveTodayFromSaved: true,
    savedDate: todayIso
  });
}

function isPlainObject(val: unknown): val is Record<string, any> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeAppStatePayload(raw: Record<string, any>) {
  const waterRaw = isPlainObject(raw.waterLog) ? raw.waterLog : {};
  const waterLog = {
    currentLiters:
      typeof waterRaw.currentLiters === 'number' && Number.isFinite(waterRaw.currentLiters)
        ? Math.min(20, Math.max(0, waterRaw.currentLiters))
        : 0,
    targetLiters:
      typeof waterRaw.targetLiters === 'number' && Number.isFinite(waterRaw.targetLiters)
        ? Math.min(20, Math.max(0.5, waterRaw.targetLiters))
        : 2.5,
    history: Array.isArray(waterRaw.history)
      ? stripUndefinedDeep(waterRaw.history.filter((x: any) => isPlainObject(x)).slice(0, 50))
      : []
  };

  const habitHistory: HabitHistoryMap = {};
  if (isPlainObject(raw.habitHistory)) {
    const entries = Object.entries(raw.habitHistory)
      .filter(([k, v]) => isIsoDate(k) && isPlainObject(v))
      .slice(-3650);
    for (const [dateKey, dayMap] of entries) {
      const cleanDay: Record<string, boolean> = {};
      for (const [hid, val] of Object.entries(dayMap as Record<string, unknown>)) {
        cleanDay[String(hid).slice(0, 100)] = Boolean(val);
      }
      habitHistory[dateKey] = cleanDay;
    }
  }

  const rawChecklistItems = Array.isArray(raw.checklistItems)
    ? stripUndefinedDeep(
        raw.checklistItems.filter((x: any) => isPlainObject(x) && x.id).slice(0, 120)
      )
    : [];
  const todayIso = getTodayLocalIso();
  const checklistItems = stripUndefinedDeep(
    normalizeChecklistBuiltInHabits(rawChecklistItems as ChecklistItem[], habitHistory, todayIso, {
      preserveTodayFromSaved: true,
      savedDate: todayIso
    })
  );

  const medsHistory: Record<string, Record<string, boolean | string>> = {};
  if (isPlainObject(raw.medsHistory)) {
    const entries = Object.entries(raw.medsHistory)
      .filter(([k, v]) => isIsoDate(k) && isPlainObject(v))
      .slice(-3650);
    for (const [dateKey, dayMap] of entries) {
      const cleanDay: Record<string, boolean | string> = {};
      for (const [mk, val] of Object.entries(dayMap as Record<string, unknown>)) {
        if (typeof val === 'boolean' || typeof val === 'string') {
          cleanDay[String(mk).slice(0, 100)] =
            typeof val === 'string' ? val.slice(0, 300) : val;
        }
      }
      medsHistory[dateKey] = cleanDay;
    }
  }

  const checklistRoutineStart = sanitizeIsoDate(raw.checklistRoutineStart, DEFAULT_ROUTINE_START_ISO);
  const ryabStartDate = sanitizeIsoDate(raw.ryabStartDate, getTodayLocalIso());
  const ordineStartDate =
    typeof raw.ordineStartDate === 'string' && isIsoDate(raw.ordineStartDate)
      ? raw.ordineStartDate.trim()
      : '';

  const streakNum =
    typeof raw.streak === 'number' ? raw.streak : parseInt(String(raw.streak ?? '1'), 10);
  const streak = !Number.isFinite(streakNum) ? 1 : Math.min(36500, Math.max(0, Math.round(streakNum)));

  const userNotes = Array.isArray(raw.userNotes)
    ? stripUndefinedDeep(raw.userNotes.filter((x: any) => isPlainObject(x)).slice(0, 500))
    : [];
  const mediaLinks = Array.isArray(raw.mediaLinks)
    ? stripUndefinedDeep(raw.mediaLinks.filter((x: any) => isPlainObject(x)).slice(0, 200))
    : [];
  const storeProducts = Array.isArray(raw.storeProducts)
    ? stripUndefinedDeep(raw.storeProducts.filter((x: any) => isPlainObject(x)).slice(0, 100))
    : [];
  const progressPhotos = Array.isArray(raw.progressPhotos)
    ? stripUndefinedDeep(
        raw.progressPhotos.filter((x: any) => isPlainObject(x)).slice(0, 100)
      )
    : [];

  const rawRp = isPlainObject(raw.routinePlanner) ? raw.routinePlanner : {};
  const sourceActivities = (
    Array.isArray(rawRp.activities) ? rawRp.activities : DEFAULT_FREE_TIME_ACTIVITIES
  ).filter((a: any) => isPlainObject(a));

  const cleanActivities = sourceActivities.slice(0, 100).map((a: any) =>
    stripUndefinedDeep({
      id: String(a.id || `act_${Date.now()}`).slice(0, 100),
      title: String(a.title || 'Attività').slice(0, 140),
      durationMinutes:
        typeof a.durationMinutes === 'number' && Number.isFinite(a.durationMinutes)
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
    isPlainObject(rawRp.earlyUnlocks)
      ? Object.entries(rawRp.earlyUnlocks)
          .filter(([k, v]) => isIsoDate(k) && typeof v === 'string')
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-120)
      : [];

  const rawTimer = rawRp.activeTimer;
  const cleanActiveTimer =
    isPlainObject(rawTimer) && rawTimer.id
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
          durationSec: Math.max(
            1,
            Math.min(
              86400,
              Math.round(
                typeof rawTimer.durationSec === 'number' && Number.isFinite(rawTimer.durationSec)
                  ? rawTimer.durationSec
                  : 60
              )
            )
          ),
          remainingSec: Math.max(
            0,
            Math.min(
              86400,
              Math.round(
                typeof rawTimer.remainingSec === 'number' && Number.isFinite(rawTimer.remainingSec)
                  ? rawTimer.remainingSec
                  : 0
              )
            )
          ),
          isRunning: Boolean(rawTimer.isRunning),
          startedAtMs:
            typeof rawTimer.startedAtMs === 'number' && Number.isFinite(rawTimer.startedAtMs)
              ? rawTimer.startedAtMs
              : null,
          endAtMs:
            typeof rawTimer.endAtMs === 'number' && Number.isFinite(rawTimer.endAtMs)
              ? rawTimer.endAtMs
              : null
        }
      : null;

  const rawSl = isPlainObject(raw.stepLaps) ? raw.stepLaps : {};
  const defaultSlPresets = [
    { id: 'preset_casa', name: 'Giro casa', steps: 50 },
    { id: 'preset_villa', name: 'Giro villa', steps: 300, secondsPerLap: 360 }
  ];
  const rawSlPresets = Array.isArray(rawSl.presets) ? rawSl.presets : defaultSlPresets;
  const cleanSlPresets = rawSlPresets
    .filter((p: any) => isPlainObject(p) && p.name)
    .slice(0, 500)
    .map((p: any, idx: number) =>
      stripUndefinedDeep({
        id: String(p.id || `preset_${idx}_${Date.now()}`).slice(0, 100),
        name: String(p.name).slice(0, 80),
        steps:
          typeof p.steps === 'number' && Number.isFinite(p.steps)
            ? Math.max(1, Math.min(50000, Math.round(p.steps)))
            : 50,
        secondsPerLap:
          typeof p.secondsPerLap === 'number' && Number.isFinite(p.secondsPerLap) && p.secondsPerLap > 0
            ? Math.max(0, Math.min(86400, Math.round(p.secondsPerLap)))
            : undefined,
        createdAtIso: typeof p.createdAtIso === 'string' ? p.createdAtIso.slice(0, 64) : undefined
      })
    );

  const stepLaps: StepLapsState = {
    targetSteps:
      typeof rawSl.targetSteps === 'number' && Number.isFinite(rawSl.targetSteps)
        ? Math.max(100, Math.min(200000, Math.round(rawSl.targetSteps)))
        : 10000,
    stepsPerLap:
      typeof rawSl.stepsPerLap === 'number' && Number.isFinite(rawSl.stepsPerLap)
        ? Math.max(1, Math.min(50000, Math.round(rawSl.stepsPerLap)))
        : 50,
    lapsDone:
      typeof rawSl.lapsDone === 'number' && Number.isFinite(rawSl.lapsDone)
        ? Math.max(0, Math.min(50000, Math.round(rawSl.lapsDone)))
        : 0,
    extraSteps:
      typeof rawSl.extraSteps === 'number' && Number.isFinite(rawSl.extraSteps)
        ? Math.max(0, Math.min(200000, Math.round(rawSl.extraSteps)))
        : 0,
    blockSteps:
      typeof rawSl.blockSteps === 'number' && Number.isFinite(rawSl.blockSteps)
        ? Math.max(1, Math.min(50000, Math.round(rawSl.blockSteps)))
        : 20,
    secondsPerLap:
      typeof rawSl.secondsPerLap === 'number' && Number.isFinite(rawSl.secondsPerLap)
        ? Math.max(0, Math.min(86400, Math.round(rawSl.secondsPerLap)))
        : 0,
    activePresetId:
      typeof rawSl.activePresetId === 'string' && rawSl.activePresetId
        ? rawSl.activePresetId.slice(0, 120)
        : '',
    presets: cleanSlPresets
  };

  return {
    workspaceId: SHARED_WORKSPACE_ID,
    schemaVersion: 1,
    deviceId: sanitizeShortId(String(raw.deviceId || getOrCreateDeviceId())),
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs) && raw.updatedAtMs >= 0
        ? raw.updatedAtMs
        : Date.now(),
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
        typeof rawRp.autoTimerEnabled === 'boolean' ? rawRp.autoTimerEnabled : true,
      activeTimer: cleanActiveTimer
    },
    stepLaps,
    sleepLog: sanitizeSleepLogState(raw.sleepLog)
  };
}

function buildAppStateFieldsFromLocalStorage() {
  const waterLog = safeJsonParse<WaterLog>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.WATER),
    { currentLiters: 0, targetLiters: 2.5, history: [] }
  );
  const checklistItems = safeJsonParse<ChecklistItem[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST),
    []
  );
  const habitHistory = safeJsonParse<HabitHistoryMap>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.HABIT_HISTORY),
    {}
  );
  const medsHistory = safeJsonParse<Record<string, Record<string, boolean | string>>>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDS_HISTORY),
    {}
  );
  const checklistRoutineStart =
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST_ROUTINE_START) ||
    DEFAULT_ROUTINE_START_ISO;
  const ryabStartDate =
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.RYAB_START_DATE) || getTodayLocalIso();
  const ordineStartDate =
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE) || '';
  const streakRaw = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STREAK);
  const streak = streakRaw ? parseInt(streakRaw, 10) || 1 : 1;
  const userNotes = safeJsonParse<unknown[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.USER_NOTES),
    []
  );
  const mediaLinks = safeJsonParse<unknown[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDIA_LINKS),
    []
  );
  const storeProducts = safeJsonParse<unknown[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STORE_PRODUCTS),
    []
  );
  const progressPhotos = safeJsonParse<any[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.PROGRESS_PHOTOS),
    []
  );
  const routinePlanner = safeJsonParse<RoutinePlannerState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER),
    null
  );
  const stepLaps = safeJsonParse<StepLapsState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STEP_LAPS),
    null
  );
  const sleepLog = safeJsonParse<SleepLogState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.SLEEP_LOG),
    null
  );

  return sanitizeAppStatePayload({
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
    routinePlanner,
    stepLaps,
    sleepLog
  });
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
  const sl = safeJsonParse<StepLapsState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STEP_LAPS),
    null
  );
  if (sl && (sl.lapsDone > 0 || (sl.extraSteps ?? 0) > 0 || (sl.secondsPerLap ?? 0) > 0 || (Array.isArray(sl.presets) && sl.presets.length > 2))) return true;
  return false;
}

function applyRemoteAppStateToLocalStorage(data: Record<string, any>) {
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
      if (data.stepLaps && typeof data.stepLaps === 'object') {
        const sl = data.stepLaps;
        const normalizedSl: StepLapsState = {
          targetSteps: typeof sl.targetSteps === 'number' ? sl.targetSteps : 10000,
          stepsPerLap: typeof sl.stepsPerLap === 'number' ? sl.stepsPerLap : 50,
          lapsDone: typeof sl.lapsDone === 'number' ? sl.lapsDone : 0,
          extraSteps: typeof sl.extraSteps === 'number' ? sl.extraSteps : 0,
          blockSteps: typeof sl.blockSteps === 'number' ? sl.blockSteps : 20,
          secondsPerLap: typeof sl.secondsPerLap === 'number' ? sl.secondsPerLap : 0,
          activePresetId:
            typeof sl.activePresetId === 'string' && sl.activePresetId ? sl.activePresetId : null,
          presets: Array.isArray(sl.presets) ? sl.presets : []
        };
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.STEP_LAPS,
          JSON.stringify(normalizedSl)
        );
      }
      if (data.sleepLog && typeof data.sleepLog === 'object') {
        const normalizedSleep = sanitizeSleepLogState(data.sleepLog);
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.SLEEP_LOG,
          JSON.stringify(normalizedSleep)
        );
      }

      if (typeof data.updatedAtMs === 'number') {
        window.localStorage.setItem(
          SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS,
          String(data.updatedAtMs)
        );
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

function mergeServerStateWithClientOps(
  baseServerData: Record<string, any>,
  incomingClientData: Record<string, any>,
  ops?: PendingSyncOps | null
): Record<string, any> {
  if (!ops || !hasPendingAppStateOps(ops)) {
    return sanitizeAppStatePayload(incomingClientData);
  }

  const dirty = ops.dirtySections || {};
  const merged = JSON.parse(JSON.stringify(baseServerData)) as Record<string, any>;

  // 1. Habit History
  const nextHabitHistory: Record<string, Record<string, boolean>> =
    merged.habitHistory && typeof merged.habitHistory === 'object' ? merged.habitHistory : {};
  if (dirty.HABIT_HISTORY && incomingClientData.habitHistory) {
    for (const [dateIso, dayMap] of Object.entries(incomingClientData.habitHistory)) {
      if (!nextHabitHistory[dateIso] && dayMap && typeof dayMap === 'object') {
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
      if (!isIsoDate(dateIso) || !dayOps || typeof dayOps !== 'object') continue;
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
    merged.medsHistory && typeof merged.medsHistory === 'object' ? merged.medsHistory : {};
  if (dirty.MEDS_HISTORY && incomingClientData.medsHistory) {
    for (const [dateIso, dayMap] of Object.entries(incomingClientData.medsHistory)) {
      if (!nextMedsHistory[dateIso] && dayMap && typeof dayMap === 'object') {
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
      if (!isIsoDate(dateIso) || !dayOps || typeof dayOps !== 'object') continue;
      const targetDay = { ...(nextMedsHistory[dateIso] || {}) };
      for (const [medKey, op] of Object.entries(dayOps)) {
        if (op && (typeof op.val === 'boolean' || typeof op.val === 'string')) {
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
      if (item && item.id && !deletedChecklist[item.id]) {
        const existing = checklistMap.get(item.id);
        if (!existing) {
          checklistMap.set(item.id, item);
        } else if (item.timeCompleted) {
          checklistMap.set(item.id, { ...existing, timeCompleted: item.timeCompleted });
        }
      }
    }
  }
  const mergeTodayIso = getTodayLocalIso();
  merged.checklistItems = stripUndefinedDeep(
    normalizeChecklistBuiltInHabits(
      Array.from(checklistMap.values()),
      merged.habitHistory && typeof merged.habitHistory === 'object' ? merged.habitHistory : {},
      mergeTodayIso,
      { preserveTodayFromSaved: true, savedDate: mergeTodayIso }
    ).slice(0, 120)
  );

  // 4. Routine Planner
  const baseRp =
    merged.routinePlanner && typeof merged.routinePlanner === 'object'
      ? merged.routinePlanner
      : { activities: [], earlyUnlocks: {}, autoTimerEnabled: true, activeTimer: null };
  const clientRp =
    incomingClientData.routinePlanner && typeof incomingClientData.routinePlanner === 'object'
      ? incomingClientData.routinePlanner
      : { activities: [], earlyUnlocks: {}, autoTimerEnabled: true, activeTimer: null };

  const mergedEarlyUnlocks: Record<string, string> = {
    ...(baseRp.earlyUnlocks && typeof baseRp.earlyUnlocks === 'object' ? baseRp.earlyUnlocks : {})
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

  // 6. Scalar & list sections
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
    merged.ordineStartDate = incomingClientData.ordineStartDate || '';
  }
  if (dirty.STREAK && typeof incomingClientData.streak === 'number') {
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
  if (dirty.STEP_LAPS && incomingClientData.stepLaps) {
    merged.stepLaps = incomingClientData.stepLaps;
  }
  if (dirty.SLEEP_LOG && incomingClientData.sleepLog) {
    const serverSleep = sanitizeSleepLogState(merged.sleepLog);
    const clientSleep = sanitizeSleepLogState(incomingClientData.sleepLog);
    const mergedEntries = { ...serverSleep.entries };
    for (const [dateIso, entry] of Object.entries(clientSleep.entries)) {
      const existing = mergedEntries[dateIso];
      if (!existing || entry.updatedAtMs >= existing.updatedAtMs) {
        mergedEntries[dateIso] = entry;
      }
    }
    merged.sleepLog = sanitizeSleepLogState({
      targetMinutes: clientSleep.targetMinutes || serverSleep.targetMinutes,
      entries: mergedEntries
    });
  }

  merged.deviceId = incomingClientData.deviceId;
  merged.updatedAtMs = Date.now();

  return sanitizeAppStatePayload(merged);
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

async function ensureWorkspaceRoot(): Promise<void> {
  if (workspaceRootEnsured) return;
  const wsPath = `workspaces/${SHARED_WORKSPACE_ID}`;
  const wsRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID);
  const deviceId = getOrCreateDeviceId();

  try {
    let snap = await withTimeout(getDoc(wsRef), 10000);
    if (!snap.exists()) {
      snap = await withTimeout(getDocFromServer(wsRef), 10000);
    }
    if (!snap.exists()) {
      await withTimeout(
        setDoc(wsRef, {
          workspaceId: SHARED_WORKSPACE_ID,
          schemaVersion: 1,
          lastSyncDeviceId: deviceId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }),
        10000
      );
    }
    workspaceRootEnsured = true;
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      throw err;
    }
    if (isPermissionOrRuleError(err)) {
      handleFirestoreError(err, OperationType.WRITE, wsPath);
    }
    throw err;
  }
}

async function pushAppStateToFirestore(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return false;
  }

  if (isPushingAppState) {
    rerunAppStatePushAfter = true;
    return true;
  }

  isPushingAppState = true;
  emitSyncStatus({ status: 'syncing', errorMessage: null });

  const appStatePath = `workspaces/${SHARED_WORKSPACE_ID}/appState/main`;
  const appStateRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'appState', 'main');

  try {
    await ensureWorkspaceRoot();

    const pushStartMs = Date.now();
    const opsSnapshot = loadPendingOps();
    const fields = buildAppStateFieldsFromLocalStorage();

    const mergedResult = await withTimeout(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(appStateRef);
        if (!snap.exists()) {
          const createPayload = {
            ...fields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          };
          tx.set(appStateRef, createPayload);
          return fields;
        }

        const existingData = snap.data() as Record<string, any>;
        const merged = mergeServerStateWithClientOps(existingData, fields, opsSnapshot);
        tx.set(appStateRef, {
          ...merged,
          workspaceId: existingData.workspaceId || SHARED_WORKSPACE_ID,
          schemaVersion: 1,
          createdAt: existingData.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        return merged;
      }),
      15000
    );

    clearPendingAppStateOpsBefore(pushStartMs);

    if (mergedResult && !hasPendingAppStateOps()) {
      applyRemoteAppStateToLocalStorage(mergedResult);
    }

    emitSyncStatus({
      isOnline: true,
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
    return true;
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      emitSyncStatus({
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
        status: 'offline_queued'
      });
      return false;
    }
    workspaceRootEnsured = false;
    const msg = err instanceof Error ? err.message : String(err);
    emitSyncStatus({
      status: 'error',
      errorMessage: msg
    });
    if (isPermissionOrRuleError(err)) {
      try {
        handleFirestoreError(err, OperationType.WRITE, appStatePath);
      } catch {
        // already logged rich FirestoreErrorInfo via handleFirestoreError
      }
    }
    return false;
  } finally {
    isPushingAppState = false;
    if (rerunAppStatePushAfter) {
      rerunAppStatePushAfter = false;
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void pushAppStateToFirestore();
      }
    }
  }
}

async function pullAppStateFromFirestore(forceServer = false): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (isPushingAppState || appStateDebounceTimer !== null) return false;

  const appStatePath = `workspaces/${SHARED_WORKSPACE_ID}/appState/main`;
  const appStateRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'appState', 'main');

  try {
    const snap = await withTimeout(
      forceServer ? getDocFromServer(appStateRef) : getDoc(appStateRef),
      12000
    );

    if (!snap.exists()) {
      if (hasMeaningfulLocalAppData()) {
        return await markAppSectionsDirtyAndPush();
      }
      return true;
    }

    if (hasPendingAppStateOps()) {
      return await pushAppStateToFirestore();
    }

    const remote = snap.data() as Record<string, any>;
    const lastMs =
      parseInt(window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS) || '0', 10) || 0;
    const lastDev = window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID) || '';

    const remoteMs = typeof remote.updatedAtMs === 'number' ? remote.updatedAtMs : 0;
    const remoteDev = typeof remote.deviceId === 'string' ? remote.deviceId : '';

    if (remoteMs !== lastMs || remoteDev !== lastDev) {
      applyRemoteAppStateToLocalStorage(remote);
    }

    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      isOnline: true,
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
    return true;
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      emitSyncStatus({
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
        status: hasAnyPendingSyncOps() ? 'offline_queued' : 'offline_ready'
      });
      return false;
    }
    if (isPermissionOrRuleError(err)) {
      try {
        handleFirestoreError(err, OperationType.GET, appStatePath);
      } catch {
        // logged structured diagnostics
      }
      emitSyncStatus({ status: 'error', errorMessage: 'Permessi Firestore non validi' });
    }
    return false;
  }
}

async function markAppSectionsDirtyAndPush(): Promise<boolean> {
  const nowMs = Date.now();
  const ops = loadPendingOps();
  for (const alias of APP_STATE_SECTION_ALIASES) {
    ops.dirtySections[alias] = nowMs;
  }
  savePendingOps(ops);
  snapshotLocalHashesFromStorage();
  return await pushAppStateToFirestore();
}

async function pushPostureToFirestore(): Promise<void> {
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
    await ensureWorkspaceRoot();

    const slotsCol = collection(db, 'workspaces', SHARED_WORKSPACE_ID, 'postureSlots');
    const updatedAtStr = String(posture.updatedAt || '').slice(0, 64);
    const notesStr = String(posture.notes || '').slice(0, 5000);

    // 1. Meta slot (notes + updatedAt)
    const metaRef = doc(slotsCol, 'meta');
    const metaSnap = await withTimeout(getDoc(metaRef), 10000);
    await withTimeout(
      setDoc(metaRef, {
        workspaceId: SHARED_WORKSPACE_ID,
        slotId: 'meta',
        value: '',
        notes: notesStr,
        updatedAtStr,
        createdAt: metaSnap.exists() ? metaSnap.data().createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp()
      }),
      12000
    );

    // 2. Photo slots
    for (const slotKey of POSTURE_SLOT_KEYS) {
      const slotRef = doc(slotsCol, slotKey);
      const rawVal = posture[slotKey] || '';
      if (!rawVal) {
        const existingSnap = await withTimeout(getDoc(slotRef), 10000);
        if (existingSnap.exists()) {
          await withTimeout(deleteDoc(slotRef), 10000);
        }
        continue;
      }
      const safeVal = await shrinkDataUrlIfNeeded(String(rawVal), 820000);
      const slotSnap = await withTimeout(getDoc(slotRef), 10000);
      await withTimeout(
        setDoc(slotRef, {
          workspaceId: SHARED_WORKSPACE_ID,
          slotId: slotKey,
          value: safeVal,
          notes: '',
          updatedAtStr,
          createdAt: slotSnap.exists()
            ? slotSnap.data().createdAt || serverTimestamp()
            : serverTimestamp(),
          updatedAt: serverTimestamp()
        }),
        15000
      );
    }

    const ops = loadPendingOps();
    if (
      ops.dirtySections.POSTURE_COMPARISON &&
      ops.dirtySections.POSTURE_COMPARISON <= pushStartMs
    ) {
      delete ops.dirtySections.POSTURE_COMPARISON;
      savePendingOps(ops);
    }

    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      emitSyncStatus({
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
        status: 'offline_queued'
      });
      return;
    }
    if (isPermissionOrRuleError(err)) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `workspaces/${SHARED_WORKSPACE_ID}/postureSlots`);
      } catch {
        // logged
      }
    }
  }
}

function applyPostureSlotDocsToLocalStorage(docsData: Array<Record<string, any>>) {
  if (loadPendingOps().dirtySections.POSTURE_COMPARISON) return;
  if (docsData.length === 0) return;

  const nextPosture: PostureComparisonData = {
    normalPhotoUrl: '',
    normalPhotoUrl2: '',
    goodPhotoUrl: '',
    goodPhotoUrl2: '',
    notes: '',
    updatedAt: ''
  };

  for (const d of docsData) {
    if (d.slotId === 'meta') {
      nextPosture.notes = typeof d.notes === 'string' ? d.notes : '';
      nextPosture.updatedAt = typeof d.updatedAtStr === 'string' ? d.updatedAtStr : '';
    } else if (
      d.slotId === 'normalPhotoUrl' ||
      d.slotId === 'normalPhotoUrl2' ||
      d.slotId === 'goodPhotoUrl' ||
      d.slotId === 'goodPhotoUrl2'
    ) {
      nextPosture[d.slotId] = typeof d.value === 'string' ? d.value : '';
      if (!nextPosture.updatedAt && typeof d.updatedAtStr === 'string') {
        nextPosture.updatedAt = d.updatedAtStr;
      }
    }
  }

  const currentLocal = safeJsonParse<PostureComparisonData>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON),
    { normalPhotoUrl: '', normalPhotoUrl2: '', goodPhotoUrl: '', goodPhotoUrl2: '', notes: '' }
  );
  const nextJson = JSON.stringify(nextPosture);
  if (nextJson !== JSON.stringify(currentLocal)) {
    runAsRemoteUpdate(() => {
      window.localStorage.setItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON, nextJson);
      snapshotLocalHashesFromStorage();
    });
    notifyAppDataUpdated();
  }
}

async function pullPostureFromFirestore(forceServer = false): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (postureDebounceTimer !== null) return;

  if (loadPendingOps().dirtySections.POSTURE_COMPARISON) {
    await pushPostureToFirestore();
    return;
  }

  const colPath = `workspaces/${SHARED_WORKSPACE_ID}/postureSlots`;
  try {
    const q = query(
      collection(db, 'workspaces', SHARED_WORKSPACE_ID, 'postureSlots'),
      where('workspaceId', '==', SHARED_WORKSPACE_ID)
    );
    const snap = await withTimeout(forceServer ? getDocsFromServer(q) : getDocs(q), 12000);

    if (snap.empty) {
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
        await pushPostureToFirestore();
      }
      return;
    }

    applyPostureSlotDocsToLocalStorage(snap.docs.map((d) => d.data()));
  } catch (err) {
    if (isPermissionOrRuleError(err)) {
      try {
        handleFirestoreError(err, OperationType.LIST, colPath);
      } catch {
        // logged
      }
    }
  }
}

async function externalizeAndUploadShavingSlot(
  slot: ShavingPhotoSlot | undefined,
  sessionId: string,
  photoKey: string
): Promise<ShavingPhotoSlot | undefined> {
  if (!slot || !slot.dataUrl) return slot;
  if (!slot.dataUrl.startsWith('data:')) {
    return stripUndefinedDeep(slot);
  }
  const photoId = sanitizeId(`${sessionId}_${photoKey}`, 'photo');
  const safeDataUrl = await shrinkDataUrlIfNeeded(slot.dataUrl, 820000);
  const photoRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'shavingPhotos', photoId);
  const existing = await withTimeout(getDoc(photoRef), 10000);
  await withTimeout(
    setDoc(photoRef, {
      workspaceId: SHARED_WORKSPACE_ID,
      photoId,
      sessionId,
      dataUrl: safeDataUrl,
      createdAt: existing.exists() ? existing.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp()
    }),
    15000
  );

  return stripUndefinedDeep({
    ...slot,
    id: slot.id || photoId,
    dataUrl: `${PHOTO_REF_PREFIX}${photoId}`
  });
}

async function resolveShavingSlotDataUrl(
  slot: ShavingPhotoSlot | undefined
): Promise<ShavingPhotoSlot | undefined> {
  if (!slot || !slot.dataUrl) return slot;
  if (!slot.dataUrl.startsWith(PHOTO_REF_PREFIX)) return slot;
  const photoId = sanitizeId(slot.dataUrl.slice(PHOTO_REF_PREFIX.length), 'photo');
  const photoRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'shavingPhotos', photoId);
  try {
    const snap = await withTimeout(getDoc(photoRef), 12000);
    if (snap.exists() && typeof snap.data().dataUrl === 'string') {
      return {
        ...slot,
        dataUrl: snap.data().dataUrl
      };
    }
  } catch {
    // keep ref if temporarily offline
  }
  return slot;
}

async function serializeShavingSessionForFirestore(
  session: ShavingSession,
  safeSessionId: string
): Promise<Record<string, any>> {
  const serializeAngle = async (
    angleObj: ShavingAnglePhotos | undefined,
    angleName: ShavingAngle
  ): Promise<ShavingAnglePhotos> => {
    const base = angleObj || {};
    const beforeList = Array.isArray(base.beforeList) ? base.beforeList : [];
    const afterList = Array.isArray(base.afterList) ? base.afterList : [];

    const outBeforeList: ShavingPhotoSlot[] = [];
    for (let i = 0; i < beforeList.length; i++) {
      const uploaded = await externalizeAndUploadShavingSlot(
        beforeList[i],
        safeSessionId,
        `${angleName}_b_${i}_${beforeList[i].id || i}`
      );
      if (uploaded) outBeforeList.push(uploaded);
    }

    const outAfterList: ShavingPhotoSlot[] = [];
    for (let i = 0; i < afterList.length; i++) {
      const uploaded = await externalizeAndUploadShavingSlot(
        afterList[i],
        safeSessionId,
        `${angleName}_a_${i}_${afterList[i].id || i}`
      );
      if (uploaded) outAfterList.push(uploaded);
    }

    const outBefore =
      outBeforeList[0] ||
      (await externalizeAndUploadShavingSlot(base.before, safeSessionId, `${angleName}_b_main`));
    const outAfter =
      outAfterList[0] ||
      (await externalizeAndUploadShavingSlot(base.after, safeSessionId, `${angleName}_a_main`));

    return stripUndefinedDeep({
      before: outBefore,
      after: outAfter,
      beforeList: outBeforeList,
      afterList: outAfterList
    });
  };

  const outExtras: ShavingExtraShot[] = [];
  const rawExtras = Array.isArray(session.extraShots) ? session.extraShots.slice(0, 30) : [];
  for (let idx = 0; idx < rawExtras.length; idx++) {
    const ex = rawExtras[idx];
    const bList: ShavingPhotoSlot[] = [];
    for (let i = 0; i < (ex.beforeList || []).length; i++) {
      const u = await externalizeAndUploadShavingSlot(
        ex.beforeList[i],
        safeSessionId,
        `ex_${idx}_b_${i}`
      );
      if (u) bList.push(u);
    }
    const aList: ShavingPhotoSlot[] = [];
    for (let i = 0; i < (ex.afterList || []).length; i++) {
      const u = await externalizeAndUploadShavingSlot(
        ex.afterList[i],
        safeSessionId,
        `ex_${idx}_a_${i}`
      );
      if (u) aList.push(u);
    }
    outExtras.push({
      id: String(ex.id || `extra_${idx}`).slice(0, 120),
      label: String(ex.label || 'Foto Extra').slice(0, 120),
      beforeList: bList,
      afterList: aList
    });
  }

  return {
    workspaceId: SHARED_WORKSPACE_ID,
    id: safeSessionId,
    createdAtIso: String(session.createdAtIso || new Date().toISOString()).slice(0, 64),
    updatedAtIso: String(session.updatedAtIso || session.createdAtIso || new Date().toISOString()).slice(
      0,
      64
    ),
    dayLabel: String(session.dayLabel || '').slice(0, 32),
    dateStr: String(session.dateStr || '').slice(0, 32),
    timeStr: String(session.timeStr || '').slice(0, 32),
    title: String(session.title || 'Sessione Rasatura').trim().slice(0, 200) || 'Sessione Rasatura',
    notes: String(session.notes || '').slice(0, 10000),
    photos: {
      left: await serializeAngle(session.photos?.left, 'left'),
      front: await serializeAngle(session.photos?.front, 'front'),
      right: await serializeAngle(session.photos?.right, 'right')
    },
    extraShots: outExtras
  };
}

async function hydrateShavingSessionFromFirestore(
  raw: Record<string, any>
): Promise<ShavingSession> {
  const hydrateAngle = async (
    angleObj: ShavingAnglePhotos | undefined
  ): Promise<ShavingAnglePhotos> => {
    const base = angleObj || {};
    const beforeList = await Promise.all(
      (Array.isArray(base.beforeList) ? base.beforeList : []).map((s) =>
        resolveShavingSlotDataUrl(s)
      )
    );
    const afterList = await Promise.all(
      (Array.isArray(base.afterList) ? base.afterList : []).map((s) =>
        resolveShavingSlotDataUrl(s)
      )
    );
    const cleanBeforeList = beforeList.filter((x): x is ShavingPhotoSlot => Boolean(x));
    const cleanAfterList = afterList.filter((x): x is ShavingPhotoSlot => Boolean(x));

    const before =
      cleanBeforeList[0] || (await resolveShavingSlotDataUrl(base.before)) || undefined;
    const after =
      cleanAfterList[0] || (await resolveShavingSlotDataUrl(base.after)) || undefined;

    return {
      before,
      after,
      beforeList: cleanBeforeList,
      afterList: cleanAfterList
    };
  };

  const rawExtras = Array.isArray(raw.extraShots) ? raw.extraShots : [];
  const extraShots: ShavingExtraShot[] = await Promise.all(
    rawExtras.map(async (ex: ShavingExtraShot) => ({
      id: ex.id,
      label: ex.label,
      beforeList: (
        await Promise.all((ex.beforeList || []).map((s) => resolveShavingSlotDataUrl(s)))
      ).filter((x): x is ShavingPhotoSlot => Boolean(x)),
      afterList: (
        await Promise.all((ex.afterList || []).map((s) => resolveShavingSlotDataUrl(s)))
      ).filter((x): x is ShavingPhotoSlot => Boolean(x))
    }))
  );

  return {
    id: String(raw.id),
    createdAtIso: String(raw.createdAtIso),
    updatedAtIso: String(raw.updatedAtIso || raw.createdAtIso),
    dayLabel: String(raw.dayLabel || ''),
    dateStr: String(raw.dateStr || ''),
    timeStr: String(raw.timeStr || ''),
    title: String(raw.title || 'Sessione Rasatura'),
    notes: String(raw.notes || ''),
    photos: {
      left: await hydrateAngle(raw.photos?.left),
      front: await hydrateAngle(raw.photos?.front),
      right: await hydrateAngle(raw.photos?.right)
    },
    extraShots
  };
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

  const sessionPath = `workspaces/${SHARED_WORKSPACE_ID}/shavingSessions/${safeId}`;
  try {
    await ensureWorkspaceRoot();
    const payload = await serializeShavingSessionForFirestore(session, safeId);
    const sessionRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'shavingSessions', safeId);
    const existing = await withTimeout(getDoc(sessionRef), 10000);
    await withTimeout(
      setDoc(sessionRef, {
        ...payload,
        createdAt: existing.exists()
          ? existing.data().createdAt || serverTimestamp()
          : serverTimestamp(),
        updatedAt: serverTimestamp()
      }),
      15000
    );

    const latestOps = loadPendingOps();
    if (
      latestOps.pendingShavingUpsertIds[safeId] &&
      latestOps.pendingShavingUpsertIds[safeId] <= nowMs
    ) {
      delete latestOps.pendingShavingUpsertIds[safeId];
      savePendingOps(latestOps);
    }

    const known = loadKnownSyncedShavingIds();
    known.add(safeId);
    saveKnownSyncedShavingIds(known);

    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      emitSyncStatus({
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
        status: 'offline_queued'
      });
      return;
    }
    if (isPermissionOrRuleError(err)) {
      try {
        handleFirestoreError(err, OperationType.WRITE, sessionPath);
      } catch {
        // logged
      }
    }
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

  const sessionPath = `workspaces/${SHARED_WORKSPACE_ID}/shavingSessions/${safeId}`;
  try {
    const sessionRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'shavingSessions', safeId);
    await withTimeout(deleteDoc(sessionRef), 12000);

    // Clean up associated photo docs
    try {
      const photosQ = query(
        collection(db, 'workspaces', SHARED_WORKSPACE_ID, 'shavingPhotos'),
        where('workspaceId', '==', SHARED_WORKSPACE_ID)
      );
      const photoSnaps = await withTimeout(getDocs(photosQ), 10000);
      for (const pSnap of photoSnaps.docs) {
        if (pSnap.data().sessionId === safeId) {
          await deleteDoc(pSnap.ref);
        }
      }
    } catch {
      // non-fatal cleanup
    }

    const latestOps = loadPendingOps();
    if (
      latestOps.pendingShavingDeleteIds[safeId] &&
      latestOps.pendingShavingDeleteIds[safeId] <= nowMs
    ) {
      delete latestOps.pendingShavingDeleteIds[safeId];
      savePendingOps(latestOps);
    }

    const known = loadKnownSyncedShavingIds();
    known.delete(safeId);
    saveKnownSyncedShavingIds(known);

    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      emitSyncStatus({
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
        status: 'offline_queued'
      });
      return;
    }
    if (isPermissionOrRuleError(err)) {
      try {
        handleFirestoreError(err, OperationType.DELETE, sessionPath);
      } catch {
        // logged
      }
    }
  }
}

async function applyRemoteShavingDocs(remoteDocs: Array<Record<string, any>>): Promise<void> {
  if (!shavingBridge) return;
  const localSessions = await shavingBridge.getAllSessions();
  const latestOps = loadPendingOps();
  const knownSynced = loadKnownSyncedShavingIds();

  const remoteIdSet = new Set(remoteDocs.map((d) => String(d.id)));
  const remoteMap = new Map(remoteDocs.map((d) => [String(d.id), d]));

  if (remoteDocs.length === 0) {
    for (const ls of localSessions) {
      const safeId = sanitizeId(ls.id, 'shave');
      if (
        !latestOps.pendingShavingDeleteIds[safeId] &&
        ls.id !== 'shave_prima_rasatura_2026_11_14'
      ) {
        await pushShavingSessionToFirestore(ls);
      }
    }
    return;
  }

  for (const ls of localSessions) {
    const safeId = sanitizeId(ls.id, 'shave');
    if (
      !remoteIdSet.has(safeId) &&
      !knownSynced.has(safeId) &&
      !latestOps.pendingShavingDeleteIds[safeId] &&
      ls.id !== 'shave_prima_rasatura_2026_11_14'
    ) {
      await pushShavingSessionToFirestore(ls);
    }
  }

  const sessionsToImport: ShavingSession[] = [];
  const localMap = new Map(localSessions.map((ls) => [sanitizeId(ls.id, 'shave'), ls]));

  for (const rDoc of remoteDocs) {
    const sid = String(rDoc.id);
    if (latestOps.pendingShavingDeleteIds[sid] || latestOps.pendingShavingUpsertIds[sid]) {
      continue;
    }
    const localMatch = localMap.get(sid);
    if (!localMatch || localMatch.updatedAtIso !== rDoc.updatedAtIso) {
      const hydrated = await hydrateShavingSessionFromFirestore(rDoc);
      sessionsToImport.push(hydrated);
    }
  }

  await runAsRemoteUpdateAsync(async () => {
    if (!shavingBridge) return;
    for (const knownId of Array.from(knownSynced)) {
      if (
        !remoteMap.has(knownId) &&
        !latestOps.pendingShavingUpsertIds[knownId] &&
        knownId !== 'shave_prima_rasatura_2026_11_14'
      ) {
        await shavingBridge.deleteSession(knownId);
        knownSynced.delete(knownId);
      }
    }
    if (sessionsToImport.length > 0) {
      await shavingBridge.importSessions(sessionsToImport);
    }
  });

  for (const id of remoteIdSet) {
    knownSynced.add(id);
  }
  saveKnownSyncedShavingIds(knownSynced);

  if (sessionsToImport.length > 0) {
    notifyAppDataUpdated();
  }
}

async function syncShavingWithFirestore(forceServer = false): Promise<void> {
  if (!shavingBridge) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const colPath = `workspaces/${SHARED_WORKSPACE_ID}/shavingSessions`;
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

    const q = query(
      collection(db, 'workspaces', SHARED_WORKSPACE_ID, 'shavingSessions'),
      where('workspaceId', '==', SHARED_WORKSPACE_ID)
    );
    const snap = await withTimeout(forceServer ? getDocsFromServer(q) : getDocs(q), 12000);
    await applyRemoteShavingDocs(snap.docs.map((d) => d.data()));
  } catch (err) {
    if (isPermissionOrRuleError(err)) {
      try {
        handleFirestoreError(err, OperationType.LIST, colPath);
      } catch {
        // logged
      }
    }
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
      void pushPostureToFirestore();
    }, 100);
    return;
  }

  if (appStateDebounceTimer !== null) window.clearTimeout(appStateDebounceTimer);
  emitSyncStatus({ status: 'syncing' });
  appStateDebounceTimer = window.setTimeout(() => {
    appStateDebounceTimer = null;
    void pushAppStateToFirestore();
  }, 40);
}

async function reconcileAll(forceServer = false): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({
      isOnline: false,
      status: hasAnyPendingSyncOps() ? 'offline_queued' : 'offline_ready'
    });
    return false;
  }
  if (isReconciling) return false;

  const now = Date.now();
  const hasPending = hasAnyPendingSyncOps();
  if (!hasPending && !forceServer && now - lastPullAtMs < 4000) return true;

  isReconciling = true;
  lastPullAtMs = now;
  let appOk = true;
  try {
    if (hasPendingAppStateOps()) {
      appOk = await pushAppStateToFirestore();
    } else {
      appOk = await pullAppStateFromFirestore(forceServer);
    }
    await pullPostureFromFirestore(forceServer);
    await syncShavingWithFirestore(forceServer);
    return appOk;
  } finally {
    isReconciling = false;
  }
}

export async function uploadAllNow(): Promise<{
  ok: boolean;
  status: SyncStatusSnapshot;
  message: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({
      isOnline: false,
      status: hasAnyPendingSyncOps() ? 'offline_queued' : 'offline_ready'
    });
    return {
      ok: false,
      status: currentSyncState,
      message: 'Sei offline: i dati sono salvati sul telefono e si caricheranno appena torna internet.'
    };
  }

  if (appStateDebounceTimer !== null) {
    window.clearTimeout(appStateDebounceTimer);
    appStateDebounceTimer = null;
  }
  if (postureDebounceTimer !== null) {
    window.clearTimeout(postureDebounceTimer);
    postureDebounceTimer = null;
  }

  emitSyncStatus({ status: 'syncing', errorMessage: null });

  let pushedOk = true;
  if (hasPendingAppStateOps()) {
    pushedOk = await pushAppStateToFirestore();
  } else {
    const appStateRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'appState', 'main');
    try {
      const serverSnap = await withTimeout(getDocFromServer(appStateRef), 10000);
      if (!serverSnap.exists() && hasMeaningfulLocalAppData()) {
        pushedOk = await markAppSectionsDirtyAndPush();
      } else {
        pushedOk = await pullAppStateFromFirestore(true);
      }
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        emitSyncStatus({
          isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
          status: hasAnyPendingSyncOps() ? 'offline_queued' : 'offline_ready'
        });
        return {
          ok: false,
          status: currentSyncState,
          message: 'Connessione instabile: modifiche salvate sul telefono, riprova tra poco.'
        };
      }
      pushedOk = false;
    }
  }

  if (loadPendingOps().dirtySections.POSTURE_COMPARISON) {
    await pushPostureToFirestore();
  } else {
    await pullPostureFromFirestore(true);
  }

  await syncShavingWithFirestore(true);

  if (pushedOk && !hasAnyPendingSyncOps()) {
    const syncedIso = new Date().toISOString();
    emitSyncStatus({
      status: 'synced',
      isOnline: true,
      lastSyncedAtIso: syncedIso,
      errorMessage: null
    });
    return {
      ok: true,
      status: currentSyncState,
      message: 'Tutti i dati sono caricati e aggiornati!'
    };
  }

  return {
    ok: false,
    status: currentSyncState,
    message:
      currentSyncState.errorMessage ||
      'Alcuni dati sono ancora in coda locale. Riprova quando la rete è stabile.'
  };
}

function attachFirestoreListeners() {
  if (typeof window === 'undefined') return;

  if (!unsubAppState) {
    const appStatePath = `workspaces/${SHARED_WORKSPACE_ID}/appState/main`;
    const appStateRef = doc(db, 'workspaces', SHARED_WORKSPACE_ID, 'appState', 'main');
    unsubAppState = onSnapshot(
      appStateRef,
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
        if (!snapshot.exists()) return;
        if (isPushingAppState || appStateDebounceTimer !== null || hasPendingAppStateOps()) return;

        const remote = snapshot.data() as Record<string, any>;
        const lastMs =
          parseInt(window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS) || '0', 10) ||
          0;
        const lastDev =
          window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID) || '';
        const remoteMs = typeof remote.updatedAtMs === 'number' ? remote.updatedAtMs : 0;
        const remoteDev = typeof remote.deviceId === 'string' ? remote.deviceId : '';

        if (remoteMs !== lastMs || remoteDev !== lastDev) {
          applyRemoteAppStateToLocalStorage(remote);
        }

        emitSyncStatus({
          status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
          isOnline: true,
          lastSyncedAtIso: new Date().toISOString(),
          errorMessage: null
        });
      },
      (error) => {
        if (isPermissionOrRuleError(error)) {
          try {
            handleFirestoreError(error, OperationType.GET, appStatePath);
          } catch {
            // logged
          }
          emitSyncStatus({ status: 'error', errorMessage: 'Errore permessi Firestore' });
        }
      }
    );
  }

  if (!unsubPosture) {
    const posturePath = `workspaces/${SHARED_WORKSPACE_ID}/postureSlots`;
    const postureQ = query(
      collection(db, 'workspaces', SHARED_WORKSPACE_ID, 'postureSlots'),
      where('workspaceId', '==', SHARED_WORKSPACE_ID)
    );
    unsubPosture = onSnapshot(
      postureQ,
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
        if (postureDebounceTimer !== null || loadPendingOps().dirtySections.POSTURE_COMPARISON) {
          return;
        }
        applyPostureSlotDocsToLocalStorage(snapshot.docs.map((d) => d.data()));
      },
      (error) => {
        if (isPermissionOrRuleError(error)) {
          try {
            handleFirestoreError(error, OperationType.LIST, posturePath);
          } catch {
            // logged
          }
        }
      }
    );
  }

  if (!unsubShaving) {
    const shavingPath = `workspaces/${SHARED_WORKSPACE_ID}/shavingSessions`;
    const shavingQ = query(
      collection(db, 'workspaces', SHARED_WORKSPACE_ID, 'shavingSessions'),
      where('workspaceId', '==', SHARED_WORKSPACE_ID)
    );
    unsubShaving = onSnapshot(
      shavingQ,
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
        void applyRemoteShavingDocs(snapshot.docs.map((d) => d.data()));
      },
      (error) => {
        if (isPermissionOrRuleError(error)) {
          try {
            handleFirestoreError(error, OperationType.LIST, shavingPath);
          } catch {
            // logged
          }
        }
      }
    );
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
      void reconcileAll(true);
    });

    window.addEventListener('offline', () => {
      emitSyncStatus({
        isOnline: false,
        status: hasAnyPendingSyncOps() ? 'offline_queued' : 'offline_ready'
      });
    });

    const flushPending = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (appStateDebounceTimer !== null) {
        window.clearTimeout(appStateDebounceTimer);
        appStateDebounceTimer = null;
        void pushAppStateToFirestore();
      } else if (hasPendingAppStateOps()) {
        void pushAppStateToFirestore();
      }
      if (postureDebounceTimer !== null) {
        window.clearTimeout(postureDebounceTimer);
        postureDebounceTimer = null;
        void pushPostureToFirestore();
      }
    };

    window.addEventListener('pagehide', flushPending);
    window.addEventListener('focus', () => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void reconcileAll(false);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPending();
      } else if (document.visibilityState === 'visible') {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          void reconcileAll(false);
        }
      }
    });
  }

  attachFirestoreListeners();
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void reconcileAll(false);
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
